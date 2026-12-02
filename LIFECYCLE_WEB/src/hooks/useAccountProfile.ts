import { createContext, useContext } from 'react'
import type { User } from '@supabase/supabase-js'

export type AccountProfile = {
  fullName: string | null
  photoURL: string | null
  gender: string | null
}

export const AccountProfileContext = createContext<{
  user: User | null
  profile: AccountProfile | null
  avatarSrc: string | undefined
  refreshProfile: () => Promise<void>
} | null>(null)

export function useAccountProfile() {
  const account = useContext(AccountProfileContext)
  if (!account) throw new Error('AccountProfileProvider is missing')
  return account
}
