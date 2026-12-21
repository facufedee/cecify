// Datos de la fiesta y el bot que publica en el muro (la logica de que publicar esta en lib/bot.ts)
import { callFn, iso } from '@/lib/db/core'

export type Party = {
  eventAt: string | null
  venue: string
  address: string
  botEnabled: boolean
  lastPostAt: string | null
}

// null = sin permiso
export const adminGetParty = async (actorId: string): Promise<Party | null> => {
  const [r] = await callFn<{
    out_event_at: string | Date | null
    out_venue: string | null
    out_address: string | null
    out_bot_enabled: boolean
    out_last_post: string | Date | null
  }>('admin_get_party', { p_actor: actorId })
  return r
    ? {
        eventAt: r.out_event_at ? iso(r.out_event_at) : null,
        venue: r.out_venue ?? '',
        address: r.out_address ?? '',
        botEnabled: r.out_bot_enabled,
        lastPostAt: r.out_last_post ? iso(r.out_last_post) : null,
      }
    : null
}

export const adminSetParty = async (actorId: string, p: Omit<Party, 'lastPostAt'>) => {
  const [r] = await callFn<{ out_ok: boolean }>('admin_set_party', {
    p_actor: actorId,
    p_event_at: p.eventAt,
    p_venue: p.venue,
    p_address: p.address,
    p_bot: p.botEnabled,
  })
  return r?.out_ok === true
}

export type BotPhoto = { id: string; url: string }

export const adminListBotPhotos = async (actorId: string): Promise<BotPhoto[]> =>
  (await callFn<{ out_id: string; out_url: string }>('admin_list_bot_photos', { p_actor: actorId })).map((r) => ({
    id: r.out_id,
    url: r.out_url,
  }))

// null = sin permiso o ya hay demasiadas
export const adminAddBotPhoto = async (actorId: string, url: string): Promise<BotPhoto | null> => {
  const [r] = await callFn<{ out_id: string }>('admin_add_bot_photo', { p_actor: actorId, p_url: url })
  return r ? { id: r.out_id, url } : null
}

export const adminDeleteBotPhoto = async (actorId: string, photoId: string) =>
  (await callFn('admin_delete_bot_photo', { p_actor: actorId, p_photo: photoId })).length > 0

export type BotWedding = {
  id: string
  partnerA: string
  partnerB: string
  eventAt: string
  venue: string | null
  address: string | null
  posts: number // cuantas publico
  lastPostAt: string | null
  photos: number // fotos de los novios cargadas
}

// Sin `weddingId`, todos los que tienen el bot prendido; con el, ese aunque este apagado
export const listBotWeddings = async (weddingId?: string): Promise<BotWedding[]> => {
  const rows = await callFn<{
    out_wedding: string
    out_partner_a: string
    out_partner_b: string
    out_event_at: string | Date
    out_venue: string | null
    out_address: string | null
    out_posts: number
    out_last_post: string | Date | null
    out_photos: number
  }>('bot_weddings', { p_wedding: weddingId ?? null })
  return rows.map((r) => ({
    id: r.out_wedding,
    partnerA: r.out_partner_a,
    partnerB: r.out_partner_b,
    eventAt: iso(r.out_event_at),
    venue: r.out_venue,
    address: r.out_address,
    posts: r.out_posts,
    lastPostAt: r.out_last_post ? iso(r.out_last_post) : null,
    photos: r.out_photos,
  }))
}

// null = otra corrida ya reservo esta publicacion
export const startBotPost = async (w: BotWedding, kind: string, bot: { name: string; avatar: string }) => {
  const [r] = await callFn<{ out_post: string; out_user: string; out_photo: string | null }>('bot_start_post', {
    p_wedding: w.id,
    p_kind: kind,
    p_expected: w.posts,
    p_name: bot.name,
    p_avatar: bot.avatar,
  })
  return r ? { postId: r.out_post, userId: r.out_user, couplePhoto: r.out_photo } : null
}

export const finishBotPost = async (postId: string, url: string, caption: string, prompt?: string) =>
  (await callFn('bot_finish_post', { p_post: postId, p_url: url, p_caption: caption, p_prompt: prompt ?? null })).length > 0

export const cancelBotPost = async (postId: string) => {
  await callFn('bot_cancel_post', { p_post: postId })
}
