// Avisa que llegaron mensajes a un chat: en vivo si tiene la app abierta y con una notificacion si no.
import { messagePreview } from '@/lib/chat'
import type { ChatMessage } from '@/lib/db'
import { maybeDemoReply } from '@/lib/dev-demo'
import { sendPush } from '@/lib/push-server'
import { emitTo } from '@/lib/realtime'

// `messages` = lo recien enviado a una misma persona, en orden. La notificacion es una sola, con el ultimo.
export const notifyMessages = async (messages: (ChatMessage & { toUserId: string })[], fromName: string) => {
  const last = messages.at(-1)
  if (!last) return
  for (const message of messages) {
    await emitTo(message.toUserId, 'message:new', { message, fromName, preview: messagePreview(message).slice(0, 80) })
  }
  // Para quien no tiene la app abierta (el service worker no lo muestra si la esta mirando)
  await sendPush(last.toUserId, {
    title: fromName,
    body: messagePreview(last),
    url: `/matches/${last.conversationId}`,
    tag: `chat-${last.conversationId}`,
  })
  await maybeDemoReply(last, fromName) // solo en desarrollo
}
