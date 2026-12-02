import { getDefaultProfileAvatar, getProfileAvatar } from '@/utils/profileAvatar'
import './AdminUserAvatar.css'

type Props = {
  photoURL?: string | null
  gender?: string | null
  large?: boolean
}

export default function AdminUserAvatar({ photoURL, gender, large = false }: Props) {
  const fallback = getDefaultProfileAvatar(gender)

  return (
    <img
      className={large ? 'admin-user-avatar admin-user-avatar-large' : 'admin-user-avatar'}
      src={getProfileAvatar(photoURL, gender)}
      alt=""
      width={large ? 76 : 34}
      height={large ? 76 : 34}
      loading={large ? 'eager' : 'lazy'}
      decoding="async"
      onError={event => {
        const image = event.currentTarget
        if (image.getAttribute('src') !== fallback) image.src = fallback
      }}
    />
  )
}
