import { getAuth, unauthorized } from '@/lib/api-auth'
import { countNewGuests, countNewNotifications, touchPresence, unreadTotal } from '@/lib/db'

// Contadores de la barra: mensajes sin leer, notificaciones e invitados nuevos (juntos para no duplicar el polling).
// ?active=1: la app esta a la vista, cuenta como "en linea".
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const active = new URL(req.url).searchParams.get('active') === '1'

  try {
    const [unread, notifications, guests] = await Promise.all([
      unreadTotal(auth.userId),
      // Que fallen estos contadores no tiene que apagar el de mensajes
      countNewNotifications(auth.userId).catch((error) => {
        console.error('notifications/count error:', error)
        return 0
      }),
      countNewGuests(auth.userId).catch((error) => {
        console.error('guests/count error:', error)
        return 0
      }),
      active ? touchPresence(auth.userId).catch((error) => console.error('presence error:', error)) : undefined,
    ])
    return Response.json({ unread, notifications, guests })
  } catch (error) {
    console.error('messages/unread error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
