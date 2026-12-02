import type { User } from '@supabase/supabase-js'
import { Link, useOutletContext } from 'react-router-dom'
import { useAnnouncements } from '@/hooks/useAnnouncements'
import { announcementsPath } from '@/utils/announcementPaths'

export default function AnnouncementLink() {
  const viewer = useOutletContext<User | null>()
  const { announcements } = useAnnouncements(viewer?.id, { limit: 1 })

  return (
    <Link
      to={announcementsPath}
      className='relative inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-transparent !px-2 py-0 text-inherit no-underline transition-colors duration-150 hover:bg-[rgba(255,255,255,0.12)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-[720px]:w-[34px] max-[720px]:justify-center max-[720px]:!px-0'
      title='Announcements'
    >
      <svg className='size-[18px] shrink-0 fill-none stroke-current stroke-[1.9] [stroke-linecap:round] [stroke-linejoin:round]' viewBox='0 0 24 24' aria-hidden='true'>
        <path d='m3 11 18-5v12L3 14v-3Z' />
        <path d='m6 14 1 6h4l-1-5' />
      </svg>
      <span className='text-[13px] leading-none max-[720px]:sr-only'>Announcements</span>
      {announcements[0]?.isPinned && <i className='absolute left-[22px] top-1 size-[7px] rounded-full border-[1.5px] border-[#172033] bg-[#f2b84b] max-[720px]:left-[21px]' aria-label='Pinned announcement available' />}
    </Link>
  )
}
