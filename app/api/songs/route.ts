import { getAuth, unauthorized } from '@/lib/api-auth'
import { createSong, listSongs } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { isOwnMediaUrl } from '@/lib/storage'

const NAME_MAX = 80
const MAX_SECONDS = 20 * 60

// La biblioteca de musica del casamiento
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()
  try {
    return Response.json({ songs: await listSongs(auth.userId) })
  } catch (error) {
    console.error('songs/list error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Suma una cancion ya subida con /api/media/upload
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()
  if (!rateLimit(`song-post:${auth.userId}`, 10, 10 * 60_000).ok) {
    return Response.json({ error: 'Estás subiendo muchas canciones, esperá unos minutos' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }
  const { url, title: rawTitle, artist: rawArtist, duration } = (body ?? {}) as Record<string, unknown>
  const title = typeof rawTitle === 'string' ? rawTitle.trim() : ''
  const artist = typeof rawArtist === 'string' ? rawArtist.trim() : ''
  if (typeof url !== 'string' || !isOwnMediaUrl(url, auth.userId, 'audio')) return Response.json({ error: 'Archivo inválido' }, { status: 400 })
  if (!title) return Response.json({ error: 'Poné el nombre de la canción' }, { status: 400 })
  if (title.length > NAME_MAX || artist.length > NAME_MAX) return Response.json({ error: `Hasta ${NAME_MAX} caracteres` }, { status: 400 })
  if (typeof duration !== 'number' || !(duration > 0 && duration <= MAX_SECONDS)) {
    return Response.json({ error: 'La canción es demasiado larga' }, { status: 400 })
  }

  try {
    return Response.json({ song: await createSong(auth.userId, { title, artist, url, duration }) })
  } catch (error) {
    console.error('songs/create error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
