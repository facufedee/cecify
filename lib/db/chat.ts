// Matches y chat (con o sin match)
import type { Reaction, ReplyPreview } from '@/lib/chat'
import { callFn, iso } from '@/lib/db/core'
import type { IcebreakerInfo } from '@/lib/icebreakers'
import { toShared, type SharedPost, type SharedRow } from '@/lib/share'

export type Conversation = {
  id: string
  matchId: string | null // null = chat sin match: `other.contact` viene vacio
  matchedAt: string // sin match, cuando se abrio el chat
  other: {
    userId: string
    profileId: string
    name: string
    age: number
    photo: string
    contact: { instagram?: string; whatsapp?: string }
    online: boolean
    lastSeenAt: string | null // ultima vez que tuvo la app a la vista
  }
  // isRead: si es mio, que la otra persona ya lo leyo
  lastMessage: { content: string; imageUrl: string | null; fromMe: boolean; isRead: boolean; at: string } | null
  unread: number
}

type ConversationRow = {
  conversation_id: string
  match_id: string | null
  matched_at: string | Date
  other_user_id: string
  other_profile_id: string
  other_name: string
  other_age: number | null
  other_photo: string | null
  other_contact: Conversation['other']['contact'] | null
  last_content: string | null
  last_from: string | null
  last_at: string | Date | null
  unread_count: number
  last_image: string | null
  last_is_read: boolean | null
  other_online: boolean
  other_last_seen: string | Date | null
}

export const listConversations = async (userId: string): Promise<Conversation[]> => {
  const rows = await callFn<ConversationRow>('list_conversations', { p_user: userId })
  return rows.map((r) => ({
    id: r.conversation_id,
    matchId: r.match_id,
    matchedAt: iso(r.matched_at),
    other: {
      userId: r.other_user_id,
      profileId: r.other_profile_id,
      name: r.other_name,
      age: r.other_age ?? 0,
      photo: r.other_photo ?? '',
      contact: r.other_contact ?? {},
      online: r.other_online,
      lastSeenAt: r.other_last_seen ? iso(r.other_last_seen) : null,
    },
    lastMessage:
      r.last_content !== null && r.last_at
        ? {
            content: r.last_content,
            imageUrl: r.last_image,
            fromMe: r.last_from === userId,
            isRead: r.last_is_read === true,
            at: iso(r.last_at),
          }
        : null,
    unread: r.unread_count,
  }))
}

// Abre (o recupera) el chat con otro invitado, sin necesidad de match.
// null = no se puede: es uno mismo, no existe, es de otro casamiento o hay un bloqueo.
export const startConversation = async (userId: string, otherId: string): Promise<string | null> => {
  const [r] = await callFn<{ out_id: string }>('start_conversation', { p_user: userId, p_other: otherId })
  return r?.out_id ?? null
}

export type ChatMessage = {
  id: string
  conversationId: string
  fromUserId: string
  content: string // vacio si es solo una foto
  imageUrl: string | null
  createdAt: string
  isRead?: boolean
  replyTo: ReplyPreview | null // el mensaje al que responde
  shared: SharedPost | null // publicacion compartida (null tambien si la borraron)
}

type ReplyRow = {
  reply_id: string | null
  reply_from: string | null
  reply_content: string | null
  reply_image: string | null
}

const toReply = (r: ReplyRow): ReplyPreview | null =>
  r.reply_id ? { id: r.reply_id, fromUserId: r.reply_from!, content: r.reply_content ?? '', imageUrl: r.reply_image } : null

type MessageRow = ReplyRow & SharedRow & {
  msg_id: string
  msg_from: string
  msg_content: string
  msg_is_read: boolean
  msg_created_at: string | Date
  msg_image: string | null
}

export const getMessages = async (
  userId: string,
  conversationId: string,
  opts: { before?: string; after?: string; limit?: number } = {}
): Promise<ChatMessage[]> => {
  const rows = await callFn<MessageRow>('get_messages', {
    p_user: userId,
    p_conversation: conversationId,
    p_before: opts.before ?? null,
    p_after: opts.after ?? null,
    p_limit: opts.limit ?? 50,
  })
  return rows.map((r) => ({
    id: r.msg_id,
    conversationId,
    fromUserId: r.msg_from,
    content: r.msg_content,
    imageUrl: r.msg_image,
    createdAt: iso(r.msg_created_at),
    isRead: r.msg_is_read,
    replyTo: toReply(r),
    shared: toShared(r),
  }))
}

type SentRow = ReplyRow & SharedRow & {
  msg_id: string
  msg_conversation_id: string
  msg_from: string
  msg_to: string
  msg_content: string
  msg_created_at: string | Date
  msg_image: string | null
}

// `imageUrl` = foto ya subida (el texto puede ir vacio); `replyTo` = id del mensaje al que responde. null = el usuario no participa de esa conversacion
export const sendMessage = async (
  userId: string,
  conversationId: string,
  content: string,
  opts: { imageUrl?: string; replyTo?: string; sharedPhoto?: string } = {}
): Promise<(ChatMessage & { toUserId: string }) | null> => {
  const [r] = await callFn<SentRow>('send_message', {
    p_from: userId,
    p_conversation: conversationId,
    p_content: content,
    ...(opts.imageUrl ? { p_image: opts.imageUrl } : {}),
    ...(opts.replyTo ? { p_reply: opts.replyTo } : {}),
    ...(opts.sharedPhoto ? { p_shared: opts.sharedPhoto } : {}),
  })
  if (!r) return null
  return {
    id: r.msg_id,
    conversationId: r.msg_conversation_id,
    fromUserId: r.msg_from,
    toUserId: r.msg_to,
    content: r.msg_content,
    imageUrl: r.msg_image,
    createdAt: iso(r.msg_created_at),
    replyTo: toReply(r),
    shared: toShared(r),
  }
}

// emoji null = sacarla. Devuelve null si el mensaje no existe o no es de un chat suyo.
export const reactToMessage = async (userId: string, messageId: string, emoji: string | null) => {
  const [r] = await callFn<{ out_conversation: string; out_other: string; out_author: string }>('react_message', {
    p_user: userId,
    p_message: messageId,
    p_emoji: emoji,
  })
  return r ? { conversationId: r.out_conversation, otherId: r.out_other, authorId: r.out_author } : null
}

export const listReactions = async (userId: string, conversationId: string): Promise<Reaction[]> => {
  const rows = await callFn<{ out_message: string; out_user: string; out_emoji: string }>('list_message_reactions', {
    p_user: userId,
    p_conversation: conversationId,
  })
  return rows.map((r) => ({ messageId: r.out_message, userId: r.out_user, emoji: r.out_emoji }))
}

// Lo que tienen en comun, para sugerir con que arrancar la charla
export const getIcebreakerInfo = async (userId: string, conversationId: string): Promise<IcebreakerInfo | null> => {
  const [r] = await callFn<{
    out_common: string[] | null
    out_my_side: string | null
    out_other_side: string | null
    out_couple: 'me' | 'other' | null
    out_partner_a: string
    out_partner_b: string
    out_event_at: string | Date | null
  }>('icebreaker_info', { p_user: userId, p_conversation: conversationId })
  if (!r) return null
  return {
    common: r.out_common ?? [],
    mySide: r.out_my_side,
    otherSide: r.out_other_side,
    couple: r.out_couple,
    partnerA: r.out_partner_a,
    partnerB: r.out_partner_b,
    eventAt: r.out_event_at ? iso(r.out_event_at) : null,
  }
}

// Marca como leido lo que le llego al usuario. `readUpTo` = fecha del ultimo mensaje marcado (null si no habia nada nuevo).
export const markRead = async (userId: string, conversationId: string) => {
  const [r] = await callFn<{ marked: number; read_up_to: string | Date | null }>('mark_read', {
    p_user: userId,
    p_conversation: conversationId,
  })
  return { marked: r?.marked ?? 0, readUpTo: r?.read_up_to ? iso(r.read_up_to) : null }
}

// Hasta cuando leyo la otra persona lo que el usuario le envio (null = nada leido todavia)
export const getReadState = async (userId: string, conversationId: string): Promise<string | null> => {
  const [r] = await callFn<{ out_read_up_to: string | Date | null }>('chat_read_state', {
    p_user: userId,
    p_conversation: conversationId,
  })
  return r?.out_read_up_to ? iso(r.out_read_up_to) : null
}

// La persona tiene la app a la vista: los demas la ven "en linea" por un rato
export const touchPresence = async (userId: string) => {
  await callFn('touch_presence', { p_user: userId })
}

export const unreadTotal = async (userId: string) => {
  const [r] = await callFn<{ out_count: number }>('unread_total', { p_user: userId })
  return r?.out_count ?? 0
}
