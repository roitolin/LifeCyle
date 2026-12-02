export const announcementsPath = '/user/announcements'

export function announcementPath(id?: string) {
  return id ? `${announcementsPath}/${encodeURIComponent(id)}` : announcementsPath
}
