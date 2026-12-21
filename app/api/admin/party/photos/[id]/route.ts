import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { adminDeleteBotPhoto } from '@/lib/db'
import { isUuid } from '@/lib/validators'

// Saca una foto de las que usa el bot (lo que ya publico con ella sigue en el muro)
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const { id } = await params
  if (!isUuid(id)) return badRequest('Foto inválida')
  try {
    if (!(await adminDeleteBotPhoto(actor.userId, id))) return badRequest('Foto no encontrada', 404)
    return Response.json({ ok: true })
  } catch (error) {
    return serverError('admin/party/photos/delete', error)
  }
}
