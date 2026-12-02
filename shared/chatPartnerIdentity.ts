import type { SupabaseClient } from '@supabase/supabase-js'

export type ChatPartnerProfile = {
  id: string
  fullName?: string | null
  email?: string | null
  photoURL?: string | null
  gender?: string | null
  shopName?: string | null
  shopImageUrl?: string | null
}

export type ChatPartnerProfiles = Record<string, ChatPartnerProfile>

type ChatConversation = {
  id: string
  participants: string[]
  shopId?: string | null
}

type ChatConversationIdentity = ChatPartnerProfile & {
  conversationId: string
  showShop: boolean
}

export type ChatConversationIdentities = Partial<Record<string, ChatConversationIdentity>>

export function isReceivingShop(partnerId?: string | null, shopId?: string | null) {
  return Boolean(partnerId && partnerId === shopId)
}

export function showsShopIdentity(sentAsShop?: boolean | null, senderId?: string | null, shopId?: string | null) {
  return sentAsShop ?? isReceivingShop(senderId, shopId)
}

export function resolveChatPartnerIdentity(
  profile: ChatPartnerProfile | null | undefined,
  showShop: boolean,
  fallbackName?: string | null,
) {
  const savedName = profile?.fullName?.trim()
  const fallback = fallbackName?.trim()
  const name = showShop
    ? profile?.shopName?.trim() || fallback || 'Funeral shop'
    : (savedName && !/^(user|customer)$/i.test(savedName) ? savedName : null)
      || profile?.email?.trim() || (fallback && !/^(user|customer)$/i.test(fallback) ? fallback : null)
      || 'Profile unavailable'
  return {
    name,
    photoUrl: (showShop ? profile?.shopImageUrl : profile?.photoURL) || null,
  }
}

async function loadChatPartnerProfiles(
  client: Pick<SupabaseClient, 'rpc' | 'from'>,
  partnerIds: string[],
  receivingShopIds: string[],
): Promise<ChatPartnerProfiles> {
  if (partnerIds.length === 0) return {}

  const { data, error } = await client.rpc('get_chat_partner_identities', { target_ids: partnerIds })
  if (!error && Array.isArray(data)) {
    return Object.fromEntries((data as ChatPartnerProfile[]).map(profile => [profile.id, profile]))
  }

  const [people, shops] = await Promise.all([
    client.rpc('get_chat_partner_profiles', { target_ids: partnerIds }),
    receivingShopIds.length > 0
      ? client.from('funeral_shops').select('id, shopName, shopImageUrl').in('id', receivingShopIds)
      : Promise.resolve({ data: null }),
  ])
  const profiles: ChatPartnerProfiles = Object.fromEntries(
    (Array.isArray(people.data) ? people.data as ChatPartnerProfile[] : []).map(profile => [profile.id, profile]),
  )
  for (const shop of shops.data ?? []) {
    profiles[shop.id] = { ...profiles[shop.id], ...shop }
  }
  return profiles
}

export async function loadChatConversationIdentities(
  client: Pick<SupabaseClient, 'rpc' | 'from'>,
  conversations: ChatConversation[],
  viewerId: string,
): Promise<ChatConversationIdentities> {
  if (conversations.length === 0) return {}

  const { data, error } = await client.rpc('get_chat_conversation_identities', {
    target_conversation_ids: conversations.map(conversation => conversation.id),
  })
  if (!error && Array.isArray(data)) {
    return Object.fromEntries((data as ChatConversationIdentity[]).map(identity => [identity.conversationId, identity]))
  }

  // Older databases can still resolve the partner's profile from the existing RPC.
  const partners = conversations.flatMap(({ id, participants, shopId }) => {
    const partnerId = participants.find(participant => participant !== viewerId)
    return partnerId ? [{ conversationId: id, id: partnerId, showShop: isReceivingShop(partnerId, shopId) }] : []
  })
  const profiles = await loadChatPartnerProfiles(
    client,
    [...new Set(partners.map(partner => partner.id))],
    [...new Set(partners.filter(partner => partner.showShop).map(partner => partner.id))],
  )
  return Object.fromEntries(partners.map(partner => [partner.conversationId, { ...profiles[partner.id], ...partner }]))
}
