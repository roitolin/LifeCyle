import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import type { User } from '@supabase/supabase-js'
import ProfileLayout from './ProfileLayout'
import { useAlertDialog } from '@/hooks/useAlertDialog'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import { getProfileAvatar } from '@/utils/profileAvatar'
import { ensureOwnUserProfile } from '@/lib/userProfile'

export default function UserProfilePage() {
  const [viewer, setViewer] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()
  const { openAlert, alertDialog } = useAlertDialog()
  const { refreshProfile } = useAccountProfile()

  /* form mirrors DB exactly */
  const [fullName, setFullName] = useState('')
  const [gender, setGender] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [photoURL, setPhotoURL] = useState<string | null>(null)
  const profileSetupIncomplete = !gender || !dateOfBirth

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) {
          navigate('/login')
          return
        }
        if (!active) return
        setViewer(session.user)

        const data = await ensureOwnUserProfile(session.user)
        if (!active) return
        const metadata = session.user.user_metadata || {}
        setFullName(String(data.fullName || metadata.fullName || metadata.full_name || metadata.name || ''))
        setGender(String(data.gender || metadata.gender || '').trim().toLowerCase())
        const savedDate = data.dateOfBirth || metadata.dateOfBirth
        setDateOfBirth(savedDate ? String(savedDate).substring(0, 10) : '')
        const savedPhoto = data.photoURL || metadata.photoURL || metadata.avatar_url
        setPhotoURL(typeof savedPhoto === 'string' ? savedPhoto : null)
      } catch (error) {
        console.error('Unable to load profile settings:', error)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [navigate])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!viewer) return
    setSaving(true)
    try {
      const { data, error } = await supabase.from('users').update({
        fullName: fullName.trim(),
        gender: gender || null,
        dateOfBirth: dateOfBirth || null,
        updatedAt: new Date().toISOString(),
      }).eq('id', viewer.id).select('id, fullName, gender, dateOfBirth, photoURL').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Your profile was not saved. Refresh the page and try again.')

      setFullName(String(data.fullName || ''))
      setGender(String(data.gender || '').trim().toLowerCase())
      setDateOfBirth(data.dateOfBirth ? String(data.dateOfBirth).substring(0, 10) : '')
      setPhotoURL(typeof data.photoURL === 'string' ? data.photoURL : null)
      void refreshProfile()
      openAlert({
        title: 'Profile Updated',
        message: 'Profile updated successfully.',
        tone: 'info',
        okLabel: 'Done',
      })
    } catch (error) {
      openAlert({
        title: 'Update Failed',
        message: error instanceof Error ? error.message : 'Error updating profile.',
        tone: 'danger',
        okLabel: 'Dismiss',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !viewer) return

    if (file.size > 10 * 1024 * 1024) {
      openAlert({
        title: 'File Too Large',
        message: 'File too large. Maximum 10 MB.',
        tone: 'warning',
        okLabel: 'Got It',
      })
      return
    }
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      openAlert({
        title: 'Unsupported File Type',
        message: 'Only JPEG and PNG files are allowed.',
        tone: 'warning',
        okLabel: 'Got It',
      })
      return
    }

    /* Upload to Supabase Storage (avatars bucket) */
    const ext = file.name.split('.').pop()
    const path = `avatars/${viewer.id}.${ext}`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
    if (uploadError) {
      openAlert({
        title: 'Upload Failed',
        message: 'Upload failed: ' + uploadError.message,
        tone: 'danger',
        okLabel: 'Dismiss',
      })
      return
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
    const newURL = urlData.publicUrl + '?t=' + Date.now()

    const { error: updateError } = await supabase.from('users').update({
      photoURL: newURL,
      updatedAt: new Date().toISOString(),
    }).eq('id', viewer.id)

    if (!updateError) {
      setPhotoURL(newURL)
      void refreshProfile()
      openAlert({
        title: 'Photo Updated',
        message: 'Profile picture updated.',
        tone: 'info',
        okLabel: 'Done',
      })
    } else {
      openAlert({
        title: 'Update Failed',
        message: 'Failed to update profile picture.',
        tone: 'danger',
        okLabel: 'Dismiss',
      })
    }
  }

  if (loading) return <div className="profile-loading">Loading…</div>

  return (
    <ProfileLayout title="My Profile" subtitle="Manage your personal details for funeral service coordination.">
      {/* Hero Identity Card */}
      <div className="profile-identity-card">
        <div className="profile-identity-avatar-wrapper">
          <img src={getProfileAvatar(photoURL, gender)} alt="Avatar" />
        </div>
        <div className="profile-identity-info">
          <h2 className="profile-identity-name">{fullName || viewer?.email || 'LifeCycle User'}</h2>
          <p className="profile-identity-email">{viewer?.email}</p>
          {profileSetupIncomplete ? (
            <p className="profile-setup-status"><span aria-hidden="true" /> Profile setup incomplete — add your gender and date of birth below.</p>
          ) : null}
        </div>
        <div className="profile-identity-actions">
          <label className="btn-outline profile-photo-button">
            Change photo
            <input type="file" accept="image/jpeg,image/png" onChange={handleImageUpload} className="profile-file-input" />
          </label>
        </div>
      </div>
      <p className="profile-photo-hint">Maximum 10 MB. JPEG or PNG.</p>

      {/* Form Settings Card */}
      <div className="profile-settings-card">
        <div className="profile-settings-header">
          <h2>Personal information</h2>
        </div>
        
        <form onSubmit={handleSave}>
          <div className="profile-settings-body">
            <div className="profile-input-stack">
              <label>Full Name</label>
              <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} />
            </div>

            <div className="profile-input-stack">
              <label>Gender</label>
              <div className="profile-radio-group" role="radiogroup" aria-label="Gender">
                <label>
                  <input type="radio" name="gender" value="male" checked={gender?.toLowerCase() === 'male'} onChange={e => setGender(e.target.value)} /> Male
                </label>
                <label>
                  <input type="radio" name="gender" value="female" checked={gender?.toLowerCase() === 'female'} onChange={e => setGender(e.target.value)} /> Female
                </label>
                <label>
                  <input type="radio" name="gender" value="other" checked={gender?.toLowerCase() === 'other'} onChange={e => setGender(e.target.value)} /> Other
                </label>
              </div>
              <p className="profile-gender-selection" aria-live="polite">
                {gender ? `Selected: ${gender.charAt(0).toUpperCase()}${gender.slice(1)}` : 'Choose an option'}
              </p>
            </div>

            <div className="profile-input-stack">
              <label>Date of Birth</label>
              <input type="date" value={dateOfBirth} onChange={e => setDateOfBirth(e.target.value)} max={new Date().toISOString().split('T')[0]} />
            </div>

            <div className="profile-input-stack">
              <label>Email Address</label>
              <div className="profile-readonly-text">{viewer?.email}</div>
            </div>

            <div className="profile-input-stack">
              <label>Account UID</label>
              <div className="uid-pill">{viewer?.id}</div>
            </div>
          </div>

          <div className="profile-settings-footer">
            <button type="submit" disabled={saving} className="btn-save">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
      
      {alertDialog}
    </ProfileLayout>
  )
}



