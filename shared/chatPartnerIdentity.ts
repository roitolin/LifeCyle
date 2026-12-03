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

export function showsChatPartnerAsShop(
  viewerId?: string | null,
  partnerId?: string | null,
  shopId?: string | null,
  sentAsShop?: boolean | null,
) {
  return !isReceivingShop(viewerId, shopId) && showsShopIdentity(sentAsShop, partnerId, shopId)
}

const systemLogoPath = /^\/?(?:logo|icontraparent)\.png(?:[?#]|$)|\/assets\/icon\/icontraparent\.png(?:[?#]|$)/i

export function resolveChatPartnerIdentity(
  profile: ChatPartnerProfile | null | undefined,
  showShop: boolean,
  fallbackName?: string | null,
) {
  const savedName = profile?.fullName?.trim()
  const fallback = fallbackName?.trim()
  const usableSavedName = savedName && !/^(user|customer)$/i.test(savedName) ? savedName : null
  const name = showShop
    ? profile?.shopName?.trim() || fallback || 'Funeral shop'
    : usableSavedName || fallback
      || 'Profile unavailable'
  const photoUrl = (showShop ? profile?.shopImageUrl : profile?.photoURL)?.trim()
  return { name, photoUrl: photoUrl && (showShop || !systemLogoPath.test(photoUrl)) ? photoUrl : null }
}

function usableProfileName(value?: string | null) {
  const name = value?.trim()
  return name && !/^(user|customer)$/i.test(name) ? name : null
}

async function loadChatPartnerProfiles(
  client: Pick<SupabaseClient, 'rpc' | 'from'>,
  partnerIds: string[],
  receivingShopIds: string[],
): Promise<ChatPartnerProfiles> {
  if (partnerIds.length === 0) return {}

  const { data, error } = await client.rpc('get_chat_partner_identities', { target_ids: partnerIds })
  const identityProfiles: ChatPartnerProfiles = !error && Array.isArray(data)
    ? Object.fromEntries((data as ChatPartnerProfile[]).map(profile => [profile.id, profile]))
    : {}
  const missingNames = partnerIds.filter(partnerId => {
    return !usableProfileName(identityProfiles[partnerId]?.fullName)
  })
  if (missingNames.length === 0) return identityProfiles

  const [people, shops] = await Promise.all([
    client.rpc('get_chat_partner_profiles', { target_ids: missingNames }),
    receivingShopIds.some(id => missingNames.includes(id))
      ? client.from('funeral_shops').select('id, shopName, shopImageUrl').in('id', receivingShopIds.filter(id => missingNames.includes(id)))
      : Promise.resolve({ data: null }),
  ])
  const fallbackProfiles: ChatPartnerProfiles = Object.fromEntries(
    (Array.isArray(people.data) ? people.data as ChatPartnerProfile[] : []).map(profile => [profile.id, profile]),
  )
  for (const shop of shops.data ?? []) {
    fallbackProfiles[shop.id] = { ...fallbackProfiles[shop.id], ...shop }
  }
  const profiles: ChatPartnerProfiles = { ...fallbackProfiles, ...identityProfiles }
  for (const partnerId of missingNames) {
    const current = identityProfiles[partnerId]
    const fallback = fallbackProfiles[partnerId]
    if (current || fallback) {
      profiles[partnerId] = {
        ...fallback,
        ...current,
        fullName: usableProfileName(current?.fullName) || usableProfileName(fallback?.fullName) || null,
        photoURL: current?.photoURL || fallback?.photoURL || null,
        gender: current?.gender || fallback?.gender || null,
        shopName: current?.shopName || fallback?.shopName || null,
        shopImageUrl: current?.shopImageUrl || fallback?.shopImageUrl || null,
      }
    }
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
    const identities: ChatConversationIdentities = Object.fromEntries(
      (data as ChatConversationIdentity[]).map(identity => [identity.conversationId, identity]),
    )
    const incompleteConversations = conversations.filter(conversation => {
      const identity = identities[conversation.id]
      return !usableProfileName(identity?.fullName) || !identity?.gender
    })
    if (incompleteConversations.length === 0) return identities

    const fallbackPartners = incompleteConversations.flatMap(conversation => {
      const id = conversation.participants.find(participant => participant !== viewerId)
      return id ? [{ conversation, id }] : []
    })
    const profiles = await loadChatPartnerProfiles(
      client,
      [...new Set(fallbackPartners.map(partner => partner.id))],
      [...new Set(fallbackPartners.filter(partner => isReceivingShop(partner.id, partner.conversation.shopId)).map(partner => partner.id))],
    )

    const resolved: ChatConversationIdentities = {}
    for (const conversation of conversations) {
      const partnerId = conversation.participants.find(participant => participant !== viewerId)
      if (!partnerId) continue
      const identity = identities[conversation.id]
      const fallback = profiles[partnerId]
      resolved[conversation.id] = {
        ...fallback,
        ...identity,
        conversationId: conversation.id,
        id: partnerId,
        fullName: usableProfileName(identity?.fullName) || usableProfileName(fallback?.fullName) || null,
        photoURL: identity?.photoURL || fallback?.photoURL || null,
        gender: identity?.gender || fallback?.gender || null,
        shopName: identity?.shopName || fallback?.shopName || null,
        shopImageUrl: identity?.shopImageUrl || fallback?.shopImageUrl || null,
        showShop: identity?.showShop ?? isReceivingShop(partnerId, conversation.shopId),
      }
    }
    return resolved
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
