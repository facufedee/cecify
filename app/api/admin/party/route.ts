import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { adminGetParty, adminListBotPhotos, adminSetParty } from '@/lib/db'

const VENUE_MAX = 100
const ADDRESS_MAX = 160

const load = async (actorId: string) => {
  const [party, photos] = await Promise.all([adminGetParty(actorId), adminListBotPhotos(actorId)])
  return { party, photos }
}

// Datos de la fiesta (cuando y donde), si el bot esta prendido y las fotos que usa
export async function GET(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor
  try {
    return Response.json(await load(actor.userId))
  } catch (error) {
    return serverError('admin/party', error)
  }
}

// { eventAt (ISO o null), venue, address, botEnabled }
export async function PUT(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const eventAt = typeof body.eventAt === 'string' ? new Date(body.eventAt) : null
  if (eventAt && Number.isNaN(eventAt.getTime())) return badRequest('La fecha no es válida')
  const venue = typeof body.venue === 'string' ? body.venue.trim() : ''
  const address = typeof body.address === 'string' ? body.address.trim() : ''
  if (venue.length > VENUE_MAX) return badRequest(`El lugar admite hasta ${VENUE_MAX} caracteres`)
  if (address.length > ADDRESS_MAX) return badRequest(`La dirección admite hasta ${ADDRESS_MAX} caracteres`)
  const botEnabled = body.botEnabled === true
  if (botEnabled && !eventAt) return badRequest('Para prender el bot, primero poné la fecha de la fiesta')

  try {
    const ok = await adminSetParty(actor.userId, { eventAt: eventAt?.toISOString() ?? null, venue, address, botEnabled })
    if (!ok) return badRequest('No tenés permiso para esto', 403)
    return Response.json(await load(actor.userId))
  } catch (error) {
    return serverError('admin/party/put', error)
  }
}
