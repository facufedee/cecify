// Notificaciones de la app: me gusta, comentarios y respuestas (se calculan en la base, no hay tabla propia)
import { callFn, iso } from '@/lib/db/core'

export type NotificationKind = 'photo_like' | 'comment' | 'reply' | 'comment_like' | 'story_reply' | 'photo_tag' | 'photo_mention' | 'story_mention'

export type AppNotification = {
  key: string
  kind: NotificationKind
  actorId: string
  actorName: string
  actorPhoto: string
  actorsCount: number // en los me gusta: cuantas personas en total
  photoId: string | null // null en las respuestas a historias
  imageUrl: string
  body: string | null
  createdAt: string
  isNew: boolean
}

export const listNotifications = async (userId: string): Promise<AppNotification[]> => {
  const rows = await callFn<{
    notification_key: string
    kind: NotificationKind
    actor_id: string
    actor_name: string
    actor_photo: string | null
    actors_count: number
    photo_id: string | null
    image_url: string
    body: string | null
    created_at: string | Date
    is_new: boolean
  }>('list_notifications', { p_user: userId, p_limit: 50 })
  return rows.map((r) => ({
    key: r.notification_key,
    kind: r.kind,
    actorId: r.actor_id,
    actorName: r.actor_name,
    actorPhoto: r.actor_photo ?? '',
    actorsCount: r.actors_count,
    photoId: r.photo_id,
    imageUrl: r.image_url,
    body: r.body,
    createdAt: iso(r.created_at),
    isNew: r.is_new,
  }))
}

export const countNewNotifications = async (userId: string) => {
  const [r] = await callFn<{ total: number }>('count_new_notifications', { p_user: userId })
  return r?.total ?? 0
}

// `until` = fecha de la mas nueva que se mostro
export const markNotificationsSeen = async (userId: string, until: string) => {
  await callFn('mark_notifications_seen', { p_user: userId, p_until: until })
}
