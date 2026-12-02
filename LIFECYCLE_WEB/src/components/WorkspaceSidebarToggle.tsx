import type { ComponentPropsWithRef } from 'react'

export default function WorkspaceSidebarToggle(props: ComponentPropsWithRef<'button'>) {
  return (
    <button {...props} type="button" className="sc-shell-toggle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="M9 5v14" />
      </svg>
    </button>
  )
}
