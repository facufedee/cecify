import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { rateLimit } from '@/lib/rate-limit'
import { deletePhoto, listPhotoMedia, listPhotos, updatePhoto } from '@/lib/db'
import { parseMentions } from '@/lib/mentions'
import { CAPTION_MAX } from '@/lib/photo-caption'
import { deleteMedia } from '@/lib/storage'
import { notifyPhotoPeople } from '@/lib/tag-notify'
import { MAX_TAGS, parseTags } from '@/lib/tags'
import { UUID_RE } from '@/lib/validators'

// Una sola publicacion (a la que lleva una notificacion)
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  try {
    const [photo] = await listPhotos(auth.userId, { photo: id, limit: 1 })
    if (!photo) return Response.json({ error: 'Foto no encontrada' }, { status: 404 })
    return Response.json({ photo })
  } catch (error) {
    console.error('photos/get error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Solo el autor edita su publicacion: { caption, tags, mentions } reemplazan a lo que habia
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`photo-edit:${auth.userId}`, 30, 10 * 60_000).ok) {
    return Response.json({ error: 'Estás editando muy seguido, esperá unos minutos' }, { status: 429 })
  }

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  // Los tres van siempre: si faltara alguno, se borraria lo que habia sin querer
  if (typeof body?.caption !== 'string' || !body.tags || !body.mentions) return Response.json({ error: 'Datos inválidos' }, { status: 400 })
  const caption = body.caption.trim()
  if (caption.length > CAPTION_MAX) {
    return Response.json({ error: `El epígrafe admite hasta ${CAPTION_MAX} caracteres` }, { status: 400 })
  }
  const tags = parseTags(body.tags, MAX_TAGS)
  const mentions = parseMentions(body.mentions)
  if (!tags || !mentions) return Response.json({ error: 'Etiquetas inválidas' }, { status: 400 })

  try {
    const result = await updatePhoto(auth.userId, id, caption, tags, mentions)
    if (!result) return Response.json({ error: 'Foto no encontrada' }, { status: 404 })
    after(() => notifyPhotoPeople(auth.userId, result.photo, result.tagged, result.mentioned))
    return Response.json({ photo: result.photo })
  } catch (error) {
    console.error('photos/edit error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Solo el autor puede borrar su foto. (El archivo de la foto queda en el storage; el del video, que pesa, se borra.)
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`photo-delete:${auth.userId}`, 30, 60000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })
  }

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  try {
    const media = await listPhotoMedia(auth.userId, [id])
    const url = await deletePhoto(auth.userId, id)
    if (!url) return Response.json({ error: 'Foto no encontrada' }, { status: 404 })
    await deleteMedia(media.get(id)?.video?.url)
    return Response.json({ ok: true })
  } catch (error) {
    console.error('photos/delete error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
