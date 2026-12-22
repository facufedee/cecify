// Avisa a quienes etiquetaron en una publicacion o mencionaron en una historia. Solo servidor.
import { getAuthor, type WallPhoto } from '@/lib/db'
import { storyHref } from '@/lib/notification-text'
import { sendPush } from '@/lib/push-server'
import { emitTo } from '@/lib/realtime'
import type { Tag } from '@/lib/tags'

const authorName = async (id: string) => (await getAuthor(id, id))?.name ?? 'Alguien'

// Los eventos son los de comentarios y respuestas con otro `kind`: el servidor de sockets solo entrega los que conoce
// A quien etiquetaron y ademas mencionaron en el texto le llega un solo aviso, el de la etiqueta
export const notifyPhotoPeople = async (authorId: string, photo: Pick<WallPhoto, 'id' | 'tags'>, tagged: string[], mentioned: string[]) => {
  const people = [
    ...tagged.map((userId) => ({ userId, kind: 'tag', body: 'Te etiquetó en una publicación' })),
    ...mentioned
      .filter((userId) => !photo.tags.some((t) => t.userId === userId))
      .map((userId) => ({ userId, kind: 'mention', body: 'Te mencionó en una publicación' })),
  ]
  if (people.length === 0) return
  const photoId = photo.id
  const name = await authorName(authorId)
  await Promise.allSettled(
    people.map(async ({ userId, kind, body }) => {
      await emitTo(userId, 'photo:commented', { photoId, name, preview: 'Ver', kind })
      await sendPush(userId, { title: name, body, url: `/photos/p/${photoId}`, tag: `tag-${photoId}` })
    })
  )
}

export const notifyMentioned = async (authorId: string, storyId: string, mentions: Tag[]) => {
  if (mentions.length === 0) return
  const name = await authorName(authorId)
  const url = storyHref(authorId, storyId)
  await Promise.allSettled(
    mentions.map(async ({ userId }) => {
      await emitTo(userId, 'story:replied', { storyId, authorId, name, preview: 'Ver', kind: 'mention' })
      await sendPush(userId, { title: name, body: 'Te mencionó en su historia. Sumala a la tuya', url, tag: `mention-${storyId}` })
    })
  )
}
