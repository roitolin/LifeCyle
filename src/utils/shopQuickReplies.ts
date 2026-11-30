import { supabase } from '@/services/supabaseClient'

export const replyTypes = [
  { value: 'text', label: 'Text' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Video' },
] as const

type ReplyType = (typeof replyTypes)[number]['value']

export type ShopQuickReplyDraft = {
  question: string
  response_type: ReplyType
  response_body: string
}

export type ShopQuickReply = ShopQuickReplyDraft & { id: string }
export type ShopReplyButton = Pick<ShopQuickReply, 'id' | 'question'>

export const emptyQuickReply: ShopQuickReplyDraft = { question: '', response_type: 'text', response_body: '' }

export function validateQuickReply(draft: ShopQuickReplyDraft) {
  const question = draft.question.trim()
  const response_body = draft.response_body.trim()
  if (!question || Array.from(question).length > 100) {
    throw new Error('Enter a button question of up to 100 characters.')
  }
  if (draft.response_type === 'text') {
    if (!response_body || Array.from(response_body).length > 1200) {
      throw new Error('Enter a reply of up to 1,200 characters.')
    }
  } else {
    try {
      const url = new URL(response_body)
      if (!response_body.startsWith('https://') || url.protocol !== 'https:' ||
        !url.hostname || url.username || url.password || /[\s\p{Cc}\\]/u.test(response_body) ||
        response_body.length > 2048) {
        throw new Error()
      }
    } catch {
      throw new Error('Enter a valid HTTPS address.')
    }
  }
  return { question, response_type: draft.response_type, response_body }
}

export async function loadShopQuickReplies(shopId: string) {
  const { data, error } = await supabase
    .from('shop_chat_quick_replies')
    .select('id, question, response_type, response_body')
    .eq('shop_id', shopId)
    .order('created_at')
    .order('id')
  if (error) throw error
  return (data ?? []) as ShopQuickReply[]
}

export async function loadShopReplyButtons(shopId: string) {
  const { data, error } = await supabase
    .from('shop_chat_quick_replies')
    .select('id, question')
    .eq('shop_id', shopId)
    .order('created_at')
    .order('id')
  if (error) throw error
  return (data ?? []) as ShopReplyButton[]
}

export async function saveShopQuickReply(shopId: string, draft: ShopQuickReplyDraft, replyId?: string) {
  const payload = validateQuickReply(draft)
  const table = supabase.from('shop_chat_quick_replies')
  const update = replyId
    ? table.update(payload).eq('id', replyId).eq('shop_id', shopId)
    : table.insert({ ...payload, shop_id: shopId })
  const { data, error } = await update.select('id, question, response_type, response_body').single()
  if (error) throw error
  return data as ShopQuickReply
}

export async function deleteShopQuickReply(shopId: string, replyId: string) {
  const { error } = await supabase
    .from('shop_chat_quick_replies')
    .delete()
    .eq('shop_id', shopId)
    .eq('id', replyId)
    .select('id')
    .single()
  if (error) throw error
}

export async function sendShopQuickReply(conversationId: string, replyId: string, clickId: string) {
  const { error } = await supabase.rpc('send_shop_quick_reply', {
    p_conversation_id: conversationId,
    p_reply_id: replyId,
    p_click_id: clickId,
  })
  if (error) throw error
}
