// Avisa a quienes etiquetaron en una publicacion o mencionaron en una historia. Solo servidor.
import { getAuthor } from '@/lib/db'
import { storyHref } from '@/lib/notification-text'
import { sendPush } from '@/lib/push-server'
import { emitTo } from '@/lib/realtime'
import type { Tag } from '@/lib/tags'

const authorName = async (id: string) => (await getAuthor(id, id))?.name ?? 'Alguien'

// Los eventos son los de comentarios y respuestas con otro `kind`: el servidor de sockets solo entrega los que conoce
export const notifyTagged = async (authorId: string, photoId: string, tags: Tag[]) => {
  if (tags.length === 0) return
  const name = await authorName(authorId)
  await Promise.allSettled(
    tags.map(async ({ userId }) => {
      await emitTo(userId, 'photo:commented', { photoId, name, preview: 'Ver', kind: 'tag' })
      await sendPush(userId, { title: name, body: 'Te etiquetó en una publicación', url: `/photos/p/${photoId}`, tag: `tag-${photoId}` })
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
