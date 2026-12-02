import type { SupabaseClient } from '@supabase/supabase-js'

export const reportEvidenceBucket = 'abuse-report-evidence'
export const maxReportPhotoBytes = 10 * 1024 * 1024
export const reportReasons = ['Spam', 'Harassment', 'Fake Information', 'No-show', 'Scam Attempt', 'Other']

const photoExtensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const
type ReportPhotoMime = keyof typeof photoExtensions

export function isReportPhotoMime(value: string): value is ReportPhotoMime {
  return Object.prototype.hasOwnProperty.call(photoExtensions, value)
}

export type ReportPhoto = { body: File | ArrayBuffer; contentType: ReportPhotoMime }

type Report = {
  id: string
  reporterId: string
  reporterName?: string | null
  targetUserId: string
  targetName?: string | null
  conversationId?: string | null
  requestId?: string | null
  source: string
  reason: string
  details?: string | null
}

export async function submitAbuseReport(client: SupabaseClient, report: Report, photo?: ReportPhoto) {
  const storage = client.storage.from(reportEvidenceBucket)
  const evidencePath = photo ? `${report.reporterId}/${report.id}.${photoExtensions[photo.contentType]}` : null

  if (photo && evidencePath) {
    const { error } = await storage.upload(evidencePath, photo.body, { contentType: photo.contentType, upsert: false })
    if (error) {
      await storage.remove([evidencePath])
      throw error
    }
  }

  const { error } = await client.from('abuse_reports').insert({ ...report, evidencePath, status: 'open' })
  if (error) {
    // The request may have committed even if its response was lost.
    const saved = await client.from('abuse_reports').select('id').eq('id', report.id).maybeSingle()
    if (saved.data) return report.id
    if (evidencePath && !saved.error) await storage.remove([evidencePath])
    throw error
  }

  return report.id
}

export async function openReportEvidence(client: SupabaseClient, evidencePath?: string | null, legacyUrl?: string | null) {
  if (evidencePath) {
    const { data, error } = await client.storage.from(reportEvidenceBucket).createSignedUrl(evidencePath, 300)
    if (error) throw error
    return data.signedUrl
  }

  if (legacyUrl && /^https?:\/\//i.test(legacyUrl)) return legacyUrl
  throw new Error('The evidence photo is unavailable.')
}
