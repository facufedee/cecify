import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { adminAddBotPhoto } from '@/lib/db'
import { isOwnPhotoUrl } from '@/lib/storage'

// Suma una foto de los novios para el bot: { photoUrl }, ya subida con /api/profiles/photo
export async function POST(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const body = (await req.json().catch(() => null)) as { photoUrl?: unknown } | null
  const url = body?.photoUrl
  if (typeof url !== 'string' || !isOwnPhotoUrl(url, actor.userId)) return badRequest('Foto inválida')

  try {
    const photo = await adminAddBotPhoto(actor.userId, url)
    if (!photo) return badRequest('Ya hay 40 fotos: borrá alguna para sumar otra')
    return Response.json({ photo })
  } catch (error) {
    return serverError('admin/party/photos', error)
  }
}
