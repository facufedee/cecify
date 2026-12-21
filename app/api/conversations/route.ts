import { getAuth, unauthorized } from '@/lib/api-auth'
import { startConversation } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { isUuid } from '@/lib/validators'

// Abre (o recupera) el chat con otro invitado. No hace falta un match; sin el, no se ve su contacto.
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  if (!rateLimit(`conversation-start:${auth.userId}`, 30, 60_000).ok) {
    return Response.json({ error: 'Demasiadas solicitudes, esperá unos segundos' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }
  const { userId } = (body ?? {}) as { userId?: unknown }
  if (!isUuid(userId)) return Response.json({ error: 'Invitado inválido' }, { status: 400 })

  try {
    // Con un bloqueo responde igual que si no existiera: no se le avisa a nadie
    const conversationId = await startConversation(auth.userId, userId)
    if (!conversationId) return Response.json({ error: 'No se le puede escribir a esta persona' }, { status: 404 })
    return Response.json({ conversationId })
  } catch (error) {
    console.error('conversations/start error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
