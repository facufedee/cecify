import { getAuth, unauthorized } from '@/lib/api-auth'
import { markGuestsSeen } from '@/lib/db'

// Miro la lista: los que ya entraron dejan de contar como nuevos
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  try {
    await markGuestsSeen(auth.userId)
    return Response.json({ ok: true })
  } catch (error) {
    console.error('guests/seen error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
