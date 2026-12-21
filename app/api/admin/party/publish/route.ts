import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { publishBotPost } from '@/lib/bot-publish'
import { listBotWeddings, weddingOfUser } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'

export const maxDuration = 60

// "Publicar ahora": sube al muro lo proximo que le toca al bot, sin esperar los dos o tres dias
export async function POST(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor
  if (!rateLimit(`bot-publish:${actor.userId}`, 5, 10 * 60_000).ok) {
    return badRequest('Ya publicaste varias seguidas, esperá unos minutos', 429)
  }

  try {
    const mine = await weddingOfUser(actor.userId)
    const wedding = mine ? (await listBotWeddings(mine.id))[0] : undefined
    if (!wedding) return badRequest('Primero guardá la fecha de la fiesta')
    if (!(await publishBotPost(wedding, new Date(), true))) return badRequest('No hay nada para publicar: la fiesta ya pasó')
    return Response.json({ ok: true })
  } catch (error) {
    return serverError('admin/party/publish', error)
  }
}
