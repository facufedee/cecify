// Muro de fotos y comentarios
import { callFn, iso } from '@/lib/db/core'
import { listPhotoMedia, NO_MEDIA, type PhotoMedia } from '@/lib/db/media'
import { getAuthor } from '@/lib/db/profiles'
import type { MediaInput } from '@/lib/media'
import type { Mention } from '@/lib/mentions'
import type { Tag, TagInput } from '@/lib/tags'

export type WallPhoto = {
  id: string
  authorId: string
  authorName: string
  authorPhoto: string
  photoUrl: string // si es un reel, su portada
  caption: string | null
  likesCount: number
  commentsCount: number
  likedByMe: boolean
  createdAt: string
  prompt: { id: string; text: string } | null // la consigna a la que responde
  tags: Tag[] // personas etiquetadas
  mentions: Mention[] // con @ en el texto
} & PhotoMedia

type WallPhotoRow = {
  photo_id: string
  author_id: string
  author_name: string
  author_photo: string | null
  photo_url: string
  caption: string | null
  likes_count: number
  comments_count: number
  liked_by_me: boolean
  created_at: string | Date
  prompt_id: string | null
  prompt_body: string | null
}

const toWallPhoto = (r: WallPhotoRow, tags: Tag[], mentions: Mention[], media: PhotoMedia): WallPhoto => ({
  id: r.photo_id,
  authorId: r.author_id,
  authorName: r.author_name,
  authorPhoto: r.author_photo ?? '',
  photoUrl: r.photo_url,
  caption: r.caption,
  likesCount: r.likes_count,
  commentsCount: r.comments_count,
  likedByMe: r.liked_by_me,
  createdAt: iso(r.created_at),
  prompt: r.prompt_id ? { id: r.prompt_id, text: r.prompt_body ?? '' } : null,
  tags,
  mentions,
  ...media,
})

export type TagRow = { tag_user: string; tag_name: string; tag_x: number; tag_y: number }
export const toTag = (r: TagRow): Tag => ({ userId: r.tag_user, name: r.tag_name, x: r.tag_x, y: r.tag_y })

// Completa las publicaciones con sus etiquetas, menciones, video y musica (una consulta de cada una para toda la pagina)
const complete = async (userId: string, rows: WallPhotoRow[]): Promise<WallPhoto[]> => {
  if (rows.length === 0) return []
  const args = { p_user: userId, p_photos: rows.map((r) => r.photo_id) }
  const [tags, mentions, media] = await Promise.all([
    callFn<TagRow & { photo_id: string }>('list_photo_tags', args),
    callFn<{ photo_id: string; mention_user: string; mention_label: string }>('list_photo_mentions', args),
    listPhotoMedia(userId, args.p_photos),
  ])
  return rows.map((r) =>
    toWallPhoto(
      r,
      tags.filter((t) => t.photo_id === r.photo_id).map(toTag),
      mentions.filter((m) => m.photo_id === r.photo_id).map((m) => ({ userId: m.mention_user, name: m.mention_label })),
      media.get(r.photo_id) ?? NO_MEDIA
    )
  )
}

export const listPhotos = async (
  userId: string,
  opts: { before?: string; author?: string; photo?: string; prompt?: string; limit?: number } = {}
): Promise<WallPhoto[]> => {
  const rows = await callFn<WallPhotoRow>('list_photos', {
    p_user: userId,
    p_before: opts.before ?? null,
    p_author: opts.author ?? null,
    p_limit: opts.limit ?? 12,
    p_photo: opts.photo ?? null,
    p_prompt: opts.prompt ?? null,
  })
  return complete(userId, rows)
}

// Reels, los mas nuevos primero. `song` = los que usan esa cancion.
export const listReels = async (userId: string, opts: { before?: string; song?: string; limit?: number } = {}) =>
  complete(
    userId,
    await callFn<WallPhotoRow>('list_reels', { p_user: userId, p_before: opts.before ?? null, p_song: opts.song ?? null, p_limit: opts.limit ?? 8 })
  )

// Publicaciones donde etiquetaron a `target`
export const listTaggedPhotos = async (userId: string, target: string, limit = 60) =>
  complete(userId, await callFn<WallPhotoRow>('list_tagged_photos', { p_user: userId, p_target: target, p_limit: limit }))

// El muro mezclado: cada `seed` da un orden distinto y estable. `next` = desde donde pedir la pagina siguiente.
export const listShuffledPhotos = async (userId: string, seed: string, opts: { after?: string; limit?: number } = {}) => {
  const rows = await callFn<WallPhotoRow & { sort_key: string }>('list_photos_shuffled', {
    p_user: userId,
    p_seed: seed,
    p_after: opts.after ?? null,
    p_limit: opts.limit ?? 12,
  })
  return { photos: await complete(userId, rows), next: rows.at(-1)?.sort_key ?? null }
}

export const createPhoto = async (
  userId: string,
  url: string,
  caption: string,
  promptId?: string,
  tags: TagInput[] = [],
  mentions: string[] = [],
  { video, song }: MediaInput = { video: null, song: null }
) => {
  const post = { p_user: userId, p_url: url, p_caption: caption, p_prompt: promptId ?? null, p_tags: tags, p_mentions: mentions }
  const { url: videoUrl = null, ...clip } = video ?? {}
  const [r] = await (video || song
    ? callFn<{ new_photo_id: string }>('create_media_photo', {
        ...post,
        p_video: videoUrl,
        p_clip: video ? clip : null,
        p_song: song?.id ?? null,
        p_song_start: song?.start ?? 0,
      })
    : callFn<{ new_photo_id: string }>('create_photo', post))
  return (await listPhotos(userId, { photo: r.new_photo_id }))[0]
}

// Cambia el texto y las etiquetas. null = no existe o no es del usuario. `tagged` y `mentioned` = los que se sumaron.
export const updatePhoto = async (userId: string, photoId: string, caption: string, tags: TagInput[], mentions: string[]) => {
  const [r] = await callFn<{ out_tagged: string[]; out_mentioned: string[] }>('update_photo', {
    p_user: userId,
    p_photo: photoId,
    p_caption: caption,
    p_tags: tags,
    p_mentions: mentions,
  })
  if (!r) return null
  const [photo] = await listPhotos(userId, { photo: photoId, limit: 1 })
  return photo ? { photo, tagged: r.out_tagged, mentioned: r.out_mentioned } : null
}

// Me quita de una publicacion donde me etiquetaron
export const removePhotoTag = async (userId: string, photoId: string) => {
  await callFn('remove_photo_tag', { p_user: userId, p_photo: photoId })
}

// Devuelve la url borrada (para limpiar el archivo) o null si no existe / no es del usuario
export const deletePhoto = async (userId: string, photoId: string) => {
  const [r] = await callFn<{ deleted_id: string; deleted_url: string }>('delete_photo', {
    p_user: userId,
    p_photo: photoId,
  })
  return r ? r.deleted_url : null
}

export const togglePhotoLike = async (userId: string, photoId: string) => {
  const [r] = await callFn<{ liked: boolean; total: number; photo_owner: string }>('toggle_photo_like', {
    p_user: userId,
    p_photo: photoId,
  })
  return r ? { liked: r.liked, likesCount: r.total, ownerId: r.photo_owner } : null
}

export type WallComment = {
  id: string
  authorId: string
  authorName: string
  authorPhoto: string
  body: string
  createdAt: string
  parentId: string | null // comentario principal del hilo (null = es el principal)
  replyToName: string | null // solo al responder a alguien que no es el autor del principal
  likesCount: number
  likedByMe: boolean
}

type CommentRow = {
  comment_id: string
  author_id: string
  author_name: string
  author_photo: string | null
  body: string
  created_at: string | Date
  parent_id: string | null
  reply_to_name: string | null
  likes_count: number
  liked_by_me: boolean
}

export const listComments = async (viewerId: string, photoId: string): Promise<WallComment[]> => {
  const rows = await callFn<CommentRow>('list_comments', { p_viewer: viewerId, p_photo: photoId, p_limit: 200 })
  return rows.map((r) => ({
    id: r.comment_id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorPhoto: r.author_photo ?? '',
    body: r.body,
    createdAt: iso(r.created_at),
    parentId: r.parent_id,
    replyToName: r.reply_to_name,
    likesCount: r.likes_count,
    likedByMe: r.liked_by_me,
  }))
}

// `replyTo` = comentario que se responde. null = la foto o ese comentario no existen, o hay un bloqueo.
// Hay que avisarle a `photoOwnerId` y, si es una respuesta, a `replyToUserId`.
export const addComment = async (
  userId: string,
  photoId: string,
  content: string,
  replyTo?: string
): Promise<(WallComment & { photoOwnerId: string; replyToUserId: string | null }) | null> => {
  const [r] = await callFn<{
    comment_id: string
    created_at: string | Date
    photo_owner: string
    out_parent: string | null
    out_reply_to: string | null
    out_reply_to_name: string | null
  }>('add_comment', {
    p_user: userId,
    p_photo: photoId,
    p_content: content,
    ...(replyTo ? { p_reply_to: replyTo } : {}),
  })
  if (!r) return null
  const author = await getAuthor(userId, userId)
  return {
    id: r.comment_id,
    authorId: userId,
    authorName: author?.name ?? 'Invitado',
    authorPhoto: author?.photo ?? '',
    body: content.trim(),
    createdAt: iso(r.created_at),
    parentId: r.out_parent,
    replyToName: r.out_reply_to_name,
    likesCount: 0,
    likedByMe: false,
    photoOwnerId: r.photo_owner,
    replyToUserId: r.out_reply_to,
  }
}

export const toggleCommentLike = async (userId: string, commentId: string) => {
  const [r] = await callFn<{ liked: boolean; total: number; comment_author: string; comment_photo: string }>(
    'toggle_comment_like',
    { p_user: userId, p_comment: commentId }
  )
  return r ? { liked: r.liked, likesCount: r.total, authorId: r.comment_author, photoId: r.comment_photo } : null
}
