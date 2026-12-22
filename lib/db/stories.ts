// Historias (24 h) y respuestas privadas
import { callFn, iso } from '@/lib/db/core'
import { toTag, type TagRow } from '@/lib/db/wall'
import { toShared, type SharedPost, type SharedRow } from '@/lib/share'
import type { Tag, TagInput } from '@/lib/tags'

export type StoryAuthor = {
  authorId: string
  name: string
  photo: string
  count: number
  latestAt: string
  hasUnseen: boolean
}

export type Story = {
  id: string
  photoUrl: string
  caption: string | null
  createdAt: string
  expiresAt: string
  seenByMe: boolean
  viewsCount: number | null // solo lo ve el autor
  shared: SharedPost | null // comparte una publicacion del muro
  origin: { authorId: string; name: string; photo: string; caption: string | null } | null // suma la historia de otra persona
  mentions: Tag[]
  resharedByMe: boolean // ya la sume a la mia
}

export type StoryViewerInfo = { id: string; name: string; photo: string; viewedAt: string }

export const listStoryRings = async (userId: string): Promise<StoryAuthor[]> => {
  const rows = await callFn<{
    author_id: string
    author_name: string
    author_photo: string | null
    stories_count: number
    latest_at: string | Date
    has_unseen: boolean
  }>('list_story_rings', { p_user: userId })
  return rows.map((r) => ({
    authorId: r.author_id,
    name: r.author_name,
    photo: r.author_photo ?? '',
    count: r.stories_count,
    latestAt: iso(r.latest_at),
    hasUnseen: r.has_unseen,
  }))
}

export const listStories = async (userId: string, authorId: string): Promise<Story[]> => {
  const rows = await callFn<SharedRow & {
    story_id: string
    photo_url: string
    caption: string | null
    created_at: string | Date
    expires_at: string | Date
    seen_by_me: boolean
    views_count: number | null
    origin_author: string | null
    origin_name: string | null
    origin_avatar: string | null
    origin_caption: string | null
    reshared_by_me: boolean
  }>('list_stories', { p_user: userId, p_author: authorId })
  if (rows.length === 0) return []
  const mentions = await callFn<TagRow & { story_id: string }>('list_story_mentions', { p_user: userId, p_author: authorId })
  return rows.map((r) => ({
    id: r.story_id,
    photoUrl: r.photo_url,
    caption: r.caption,
    createdAt: iso(r.created_at),
    expiresAt: iso(r.expires_at),
    seenByMe: r.seen_by_me,
    viewsCount: r.views_count,
    shared: toShared(r),
    origin: r.origin_author
      ? { authorId: r.origin_author, name: r.origin_name ?? 'Invitado', photo: r.origin_avatar ?? '', caption: r.origin_caption }
      : null,
    mentions: mentions.filter((m) => m.story_id === r.story_id).map(toTag),
    resharedByMe: r.reshared_by_me,
  }))
}

export const createStory = async (userId: string, url: string, caption: string, mentions: TagInput[] = []) => {
  const [r] = await callFn<{ new_story_id: string }>('create_story', {
    p_user: userId,
    p_url: url,
    p_caption: caption,
    p_mentions: mentions,
  })
  return (await listStories(userId, userId)).find((s) => s.id === r.new_story_id)!
}

// false = la publicacion no existe o no la puede ver
export const sharePhotoToStory = async (userId: string, photoId: string, caption: string) =>
  (await callFn('share_photo_to_story', { p_user: userId, p_photo: photoId, p_caption: caption })).length > 0

// Suma a mi historia una donde me mencionaron. false = no me mencionaron o ya no esta.
export const reshareStory = async (userId: string, storyId: string) =>
  (await callFn('reshare_story', { p_user: userId, p_story: storyId })).length > 0

// true si existia y era del usuario
export const deleteStory = async (userId: string, storyId: string) => {
  const rows = await callFn<{ deleted_id: string }>('delete_story', { p_user: userId, p_story: storyId })
  return rows.length > 0
}

export const markStoryViewed = async (userId: string, storyId: string) => {
  const [r] = await callFn<{ marked: boolean }>('mark_story_viewed', { p_user: userId, p_story: storyId })
  return r?.marked ?? false
}

export const listStoryViewers = async (userId: string, storyId: string): Promise<StoryViewerInfo[]> => {
  const rows = await callFn<{
    viewer_id: string
    viewer_name: string
    viewer_photo: string | null
    viewed_at: string | Date
  }>('list_story_viewers', { p_user: userId, p_story: storyId })
  return rows.map((r) => ({
    id: r.viewer_id,
    name: r.viewer_name,
    photo: r.viewer_photo ?? '',
    viewedAt: iso(r.viewed_at),
  }))
}

// ---- Respuestas a historias (privadas: solo las ve quien publico la historia) ----

export type StoryReply = { id: string; fromId: string; fromName: string; fromPhoto: string; content: string; createdAt: string }

// null = la historia no existe / ya vencio, es propia, o hay un bloqueo. `ownerId` es a quien hay que avisar.
export const addStoryReply = async (userId: string, storyId: string, content: string) => {
  const [r] = await callFn<{ out_id: string; out_owner: string }>('add_story_reply', {
    p_user: userId,
    p_story: storyId,
    p_content: content,
  })
  return r ? { id: r.out_id, ownerId: r.out_owner } : null
}

// Vacio si `userId` no es el autor de la historia
export const listStoryReplies = async (userId: string, storyId: string): Promise<StoryReply[]> => {
  const rows = await callFn<{
    reply_id: string
    from_id: string
    from_name: string
    from_photo: string | null
    content: string
    created_at: string | Date
  }>('list_story_replies', { p_user: userId, p_story: storyId })
  return rows.map((r) => ({
    id: r.reply_id,
    fromId: r.from_id,
    fromName: r.from_name,
    fromPhoto: r.from_photo ?? '',
    content: r.content,
    createdAt: iso(r.created_at),
  }))
}
