import { after as afterResponse } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { createPhoto, getAuthor, isBlockedBetween, listPhotos, listReels, listShuffledPhotos, listTaggedPhotos } from '@/lib/db'
import { CAPTION_MAX } from '@/lib/photo-caption'
import { rateLimit } from '@/lib/rate-limit'
import { parseMedia } from '@/lib/media'
import { isOwnMediaUrl, isOwnPhotoUrl } from '@/lib/storage'
import { notifyPhotoPeople } from '@/lib/tag-notify'
import { parseMentions } from '@/lib/mentions'
import { MAX_TAGS, parseTags } from '@/lib/tags'
import { isUuid, UUID_RE } from '@/lib/validators'


// Feed (mas nuevas primero). ?before=<iso> pagina; ?author=<userId> arma la grilla de un invitado;
// ?tagged=<userId> trae aquellas donde lo etiquetaron; ?prompt=<id> trae las que responden a una consigna.
// ?reels=1 trae solo los videos (con ?song=<id>, los que usan esa cancion).
// ?seed=<texto> lo mezcla: la misma semilla mantiene el orden, y se pagina con ?after=<next de la respuesta>.
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const params = new URL(req.url).searchParams
  const beforeRaw = params.get('before')
  const before = beforeRaw && !Number.isNaN(new Date(beforeRaw).getTime()) ? new Date(beforeRaw).toISOString() : undefined
  const authorRaw = params.get('author')
  if (authorRaw && !UUID_RE.test(authorRaw)) {
    return Response.json({ error: 'Autor inválido' }, { status: 400 })
  }
  const prompt = params.get('prompt')
  if (prompt !== null && !UUID_RE.test(prompt)) return Response.json({ error: 'Consigna inválida' }, { status: 400 })
  const tagged = params.get('tagged')
  if (tagged !== null && !UUID_RE.test(tagged)) return Response.json({ error: 'Invitado inválido' }, { status: 400 })
  const song = params.get('song')
  if (song !== null && !UUID_RE.test(song)) return Response.json({ error: 'Canción inválida' }, { status: 400 })
  const limit = Math.min(Math.max(Number(params.get('limit')) || 12, 1), 60)

  const seed = params.get('seed')
  const after = params.get('after')
  if (seed !== null && !/^[\w-]{1,40}$/.test(seed)) return Response.json({ error: 'Semilla inválida' }, { status: 400 })
  if (after !== null && !/^[01][0-9a-f]{32}$/.test(after)) return Response.json({ error: 'Página inválida' }, { status: 400 })

  try {
    if (seed) {
      // now: para que el muro sepa despues que fotos son nuevas, sin depender del reloj del celular
      const now = new Date().toISOString()
      return Response.json({ ...(await listShuffledPhotos(auth.userId, seed, { after: after ?? undefined, limit })), now })
    }
    if (params.get('reels') === '1') return Response.json({ photos: await listReels(auth.userId, { before, song: song ?? undefined, limit }) })
    if (tagged) return Response.json({ photos: await listTaggedPhotos(auth.userId, tagged, limit) })
    if (authorRaw && (await isBlockedBetween(auth.userId, authorRaw))) {
      return Response.json({ error: 'Invitado no encontrado' }, { status: 404 })
    }
    const photos = await listPhotos(auth.userId, { before, author: authorRaw ?? undefined, prompt: prompt ?? undefined, limit })
    const author = authorRaw ? await getAuthor(authorRaw, auth.userId) : undefined
    if (authorRaw && !author) return Response.json({ error: 'Invitado no encontrado' }, { status: 404 })
    return Response.json({ photos, author })
  } catch (error) {
    console.error('photos/list error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Publica una foto ya subida con /api/profiles/photo. Con `video` es un reel (la foto es su portada; el archivo se subio
// con /api/media/upload) y con `song` lleva musica.
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const limit = rateLimit(`photo-post:${auth.userId}`, 20, 10 * 60_000)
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

  const { photoUrl, caption, promptId, tags: rawTags, mentions: rawMentions, video, song } = (body ?? {}) as Record<string, unknown>
  if (typeof photoUrl !== 'string' || !isOwnPhotoUrl(photoUrl, auth.userId)) {
    return Response.json({ error: 'Foto inválida' }, { status: 400 })
  }
  if (promptId !== undefined && !isUuid(promptId)) return Response.json({ error: 'Consigna inválida' }, { status: 400 })
  const tags = parseTags(rawTags, MAX_TAGS)
  if (!tags) return Response.json({ error: 'Etiquetas inválidas' }, { status: 400 })
  const mentions = parseMentions(rawMentions)
  if (!mentions) return Response.json({ error: 'Menciones inválidas' }, { status: 400 })
  const media = parseMedia(video, song)
  if (!media || (media.video && !isOwnMediaUrl(media.video.url, auth.userId, 'video'))) {
    return Response.json({ error: 'Video o música inválidos' }, { status: 400 })
  }
  const text = typeof caption === 'string' ? caption.trim() : ''
  if (text.length > CAPTION_MAX) {
    return Response.json({ error: `El epígrafe admite hasta ${CAPTION_MAX} caracteres` }, { status: 400 })
  }

  try {
    const photo = await createPhoto(auth.userId, photoUrl, text, promptId, tags, mentions, media)
    const ids = (list: { userId: string }[]) => list.map((p) => p.userId)
    afterResponse(() => notifyPhotoPeople(auth.userId, photo, ids(photo.tags), ids(photo.mentions)))
    return Response.json({ photo })
  } catch (error) {
    console.error('photos/create error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
