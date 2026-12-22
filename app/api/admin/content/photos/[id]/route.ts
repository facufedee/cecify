import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { adminDeletePhoto, adminListComments, adminPhotoMedia } from '@/lib/db/admin'
import { deleteMedia } from '@/lib/storage'
import { isUuid } from '@/lib/validators'

// Comentarios de una foto, y su video y musica si tiene
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const { id } = await params
  if (!isUuid(id)) return badRequest('Foto inválida')

  try {
    const [comments, media] = await Promise.all([adminListComments(actor.userId, id), adminPhotoMedia(actor.userId, id)])
    return Response.json({ comments, media })
  } catch (error) {
    return serverError('admin/content/photos/comments', error)
  }
}

// Borra la foto con sus comentarios y me gusta. (El archivo de la foto queda en el storage: ver PLAN 3.3.)
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const { id } = await params
  if (!isUuid(id)) return badRequest('Foto inválida')

  try {
    const media = await adminPhotoMedia(actor.userId, id)
    if (!(await adminDeletePhoto(actor.userId, id))) return badRequest('Foto no encontrada', 404)
    await deleteMedia(media?.videoUrl)
    return Response.json({ ok: true })
  } catch (error) {
    return serverError('admin/content/photos/delete', error)
  }
}
