import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { adminDeletePrompt } from '@/lib/db'
import { isUuid } from '@/lib/validators'

// Cierra una consigna. Las fotos que ya se subieron quedan en el muro.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const { id } = await params
  if (!isUuid(id)) return badRequest('Consigna inválida')
  try {
    if (!(await adminDeletePrompt(actor.userId, id))) return badRequest('Consigna no encontrada', 404)
    return Response.json({ ok: true })
  } catch (error) {
    return serverError('admin/prompts/delete', error)
  }
}
