import { getAuth, unauthorized } from '@/lib/api-auth'
import { MAX_MEDIA_BYTES, MAX_SONG_BYTES, mediaInfo } from '@/lib/media'
import { rateLimit } from '@/lib/rate-limit'
import { createMediaUpload } from '@/lib/storage'

// Pide donde subir un video o una cancion. El archivo va directo del navegador a `uploadUrl`; `url` es la que se
// manda despues a /api/photos o /api/songs.
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const limit = rateLimit(`media-upload:${auth.userId}`, 20, 10 * 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Demasiadas subidas, probá de nuevo en unos minutos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }
  const { type, size } = (body ?? {}) as Record<string, unknown>
  const info = typeof type === 'string' ? mediaInfo(type) : null
  if (!info) return Response.json({ error: 'Ese formato no se puede subir' }, { status: 400 })
  if (typeof size !== 'number' || !(size > 0)) return Response.json({ error: 'Archivo inválido' }, { status: 400 })
  if (size > (info.kind === 'audio' ? MAX_SONG_BYTES : MAX_MEDIA_BYTES)) {
    return Response.json({ error: 'El archivo es demasiado pesado' }, { status: 413 })
  }

  try {
    return Response.json(await createMediaUpload(auth.userId, type as string))
  } catch (error) {
    console.error('media/upload error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
