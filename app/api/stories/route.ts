import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { createStory, listStories, listStoryRings } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { isOwnPhotoUrl } from '@/lib/storage'
import { notifyMentioned } from '@/lib/tag-notify'
import { MAX_MENTIONS, parseTags } from '@/lib/tags'
import { UUID_RE } from '@/lib/validators'

const CAPTION_MAX = 150

// Sin parametros: los anillos (un autor por renglon). Con ?author=<id>: sus historias vigentes.
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const author = new URL(req.url).searchParams.get('author')
  if (author && !UUID_RE.test(author)) {
    return Response.json({ error: 'Autor inválido' }, { status: 400 })
  }

  try {
    if (author) return Response.json({ stories: await listStories(auth.userId, author) })
    return Response.json({ rings: await listStoryRings(auth.userId) })
  } catch (error) {
    console.error('stories/list error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Publica una foto ya subida con /api/profiles/photo como historia (dura 24 h)
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const limit = rateLimit(`story-post:${auth.userId}`, 20, 10 * 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Estás publicando muy seguido, esperá unos minutos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }

  const { photoUrl, caption, mentions: rawMentions } = (body ?? {}) as Record<string, unknown>
  if (typeof photoUrl !== 'string' || !isOwnPhotoUrl(photoUrl, auth.userId)) {
    return Response.json({ error: 'Foto inválida' }, { status: 400 })
  }
  const mentions = parseTags(rawMentions, MAX_MENTIONS)
  if (!mentions) return Response.json({ error: 'Menciones inválidas' }, { status: 400 })
  const text = typeof caption === 'string' ? caption.trim() : ''
  if (text.length > CAPTION_MAX) {
    return Response.json({ error: `El texto admite hasta ${CAPTION_MAX} caracteres` }, { status: 400 })
  }

  try {
    const story = await createStory(auth.userId, photoUrl, text, mentions)
    after(() => notifyMentioned(auth.userId, story.id, story.mentions))
    return Response.json({ story })
  } catch (error) {
    console.error('stories/create error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
