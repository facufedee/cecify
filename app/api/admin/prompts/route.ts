import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { promptPost } from '@/lib/bot'
import { publishPost } from '@/lib/bot-publish'
import { listBotWeddings, listPhotoPrompts, weddingOfUser } from '@/lib/db'
import { PROMPT_MAX, PROMPT_MIN } from '@/lib/prompts'
import { rateLimit } from '@/lib/rate-limit'

export const maxDuration = 60

// Lanza una consigna: el bot la publica en el muro en el momento. { text }
export async function POST(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const body = (await req.json().catch(() => null)) as { text?: unknown } | null
  const text = typeof body?.text === 'string' ? body.text.replace(/\s+/g, ' ').trim().replace(/\.+$/, '') : ''
  if (text.length < PROMPT_MIN || text.length > PROMPT_MAX) {
    return badRequest(`La consigna va de ${PROMPT_MIN} a ${PROMPT_MAX} letras`)
  }
  if (!rateLimit(`prompt-launch:${actor.userId}`, 6, 10 * 60_000).ok) {
    return badRequest('Ya lanzaste varias seguidas, esperá unos minutos', 429)
  }

  try {
    const mine = await weddingOfUser(actor.userId)
    const wedding = mine ? (await listBotWeddings(mine.id))[0] : undefined
    if (!wedding) return badRequest('Primero guardá la fecha de la fiesta')
    if (!(await publishPost(wedding, promptPost(text)))) return badRequest('El bot está publicando otra cosa, probá de nuevo', 409)
    return Response.json({ prompts: await listPhotoPrompts(actor.userId) })
  } catch (error) {
    return serverError('admin/prompts', error)
  }
}
