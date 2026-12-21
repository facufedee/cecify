import { getAuth, unauthorized } from '@/lib/api-auth'
import { listConversations } from '@/lib/db'

export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  try {
    // Un chat sin match en el que nadie escribio todavia no se muestra (alguien toco "Mensaje" y se fue)
    const conversations = (await listConversations(auth.userId)).filter((c) => c.matchId || c.lastMessage)
    return Response.json({
      conversations,
      unreadTotal: conversations.reduce((sum, c) => sum + c.unread, 0),
    })
  } catch (error) {
    console.error('matches error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
