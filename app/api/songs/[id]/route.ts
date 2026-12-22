import { getAuth, unauthorized } from '@/lib/api-auth'
import { deleteSong } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { deleteMedia } from '@/lib/storage'
import { isUuid } from '@/lib/validators'

// La borra quien la subio (o un organizador). Las publicaciones que la usaban quedan sin musica.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()
  if (!rateLimit(`song-delete:${auth.userId}`, 30, 60_000).ok) return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })

  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Canción inválida' }, { status: 400 })
  try {
    const url = await deleteSong(auth.userId, id)
    if (!url) return Response.json({ error: 'Canción no encontrada' }, { status: 404 })
    await deleteMedia(url)
    return Response.json({ ok: true })
  } catch (error) {
    console.error('songs/delete error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
