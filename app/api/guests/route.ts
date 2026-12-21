import { getAuth, unauthorized } from '@/lib/api-auth'
import { listGuests } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'

// Los demas invitados del casamiento
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`guests:${auth.userId}`, 60, 60_000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })
  }

  try {
    return Response.json({ guests: await listGuests(auth.userId) })
  } catch (error) {
    console.error('guests error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
