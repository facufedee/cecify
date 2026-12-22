import { getAuth, unauthorized } from '@/lib/api-auth'
import { removePhotoTag } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { isUuid } from '@/lib/validators'

// Me quita de una publicacion donde me etiquetaron
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`photo-untag:${auth.userId}`, 30, 60_000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })
  }

  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  try {
    await removePhotoTag(auth.userId, id) // si ya no estaba, da igual
    return Response.json({ ok: true })
  } catch (error) {
    console.error('photos/untag error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
