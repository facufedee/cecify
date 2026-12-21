import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { isReaction } from '@/lib/chat'
import { getUserContext, reactToMessage } from '@/lib/db'
import { sendPush } from '@/lib/push-server'
import { rateLimit } from '@/lib/rate-limit'
import { emitTo } from '@/lib/realtime'
import { isUuid } from '@/lib/validators'

// { messageId, emoji }. emoji null = sacar la reaccion.
export async function POST(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()
  if (!rateLimit(`react:${auth.userId}`, 60, 60_000).ok) {
    return Response.json({ error: 'Demasiadas reacciones, esperá unos segundos' }, { status: 429 })
  }

  const { messageId, emoji } = ((await req.json().catch(() => null)) ?? {}) as { messageId?: unknown; emoji?: unknown }
  if (!isUuid(messageId)) return Response.json({ error: 'Mensaje inválido' }, { status: 400 })
  if (emoji !== null && !isReaction(emoji)) return Response.json({ error: 'Reacción inválida' }, { status: 400 })

  try {
    const done = await reactToMessage(auth.userId, messageId, emoji)
    if (!done) return Response.json({ error: 'Mensaje no encontrado' }, { status: 404 })

    after(async () => {
      // Viaja en messages:read porque el servidor de sockets solo entrega los eventos que conoce
      await emitTo(done.otherId, 'messages:read', {
        conversationId: done.conversationId,
        readUpTo: null,
        reaction: { messageId, userId: auth.userId, emoji },
      })
      if (!emoji || done.authorId === auth.userId) return
      const name = (await getUserContext(auth.userId))?.profile?.name ?? 'Alguien'
      await sendPush(done.otherId, {
        title: name,
        body: `Reaccionó ${emoji} a tu mensaje`,
        url: `/matches/${done.conversationId}`,
        tag: `reaction-${done.conversationId}`,
      })
    })
    return Response.json({ ok: true })
  } catch (error) {
    console.error('messages/react error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
