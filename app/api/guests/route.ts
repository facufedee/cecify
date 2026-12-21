import { getAuth, unauthorized } from '@/lib/api-auth'
import { getUserContext, listGuests } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'

// Los demas invitados del casamiento + el lado de quien mira (para abrir la lista en el suyo)
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`guests:${auth.userId}`, 60, 60_000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes' }, { status: 429 })
  }

  try {
    const [guests, me] = await Promise.all([listGuests(auth.userId), getUserContext(auth.userId)])
    return Response.json({ guests, mySide: me?.profile?.side ?? me?.guestSide ?? null })
  } catch (error) {
    console.error('guests error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
