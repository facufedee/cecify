import { getAuth, unauthorized } from '@/lib/api-auth'
import { listNotifications, markNotificationsSeen } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'

export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  try {
    return Response.json({ notifications: await listNotifications(auth.userId) })
  } catch (error) {
    console.error('notifications/list error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

// Marca como vistas hasta `until` (la mas nueva que se mostro)
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`notifications-seen:${auth.userId}`, 60, 60_000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })
  }

  const until = ((await req.json().catch(() => null)) as { until?: unknown } | null)?.until
  const date = typeof until === 'string' ? new Date(until) : null
  if (!date || Number.isNaN(date.getTime())) return Response.json({ error: 'Fecha inválida' }, { status: 400 })

  try {
    await markNotificationsSeen(auth.userId, date.toISOString())
    return Response.json({ ok: true })
  } catch (error) {
    console.error('notifications/seen error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
