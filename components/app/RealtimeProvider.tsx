'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { authFetch, getToken } from '@/lib/client-auth'
import { storyHref } from '@/lib/notification-text'
import { connectSocket, disconnectSocket } from '@/lib/socket'

// Eventos del socket reenviados a la ventana para que cada pantalla escuche lo que le interesa
export const REALTIME_EVENTS = {
  message: 'cecify:message',
  typing: 'cecify:typing',
  match: 'cecify:match',
  photoLike: 'cecify:photo-like',
  photoComment: 'cecify:photo-comment',
  storyReply: 'cecify:story-reply',
  read: 'cecify:read', // la otra persona leyo mis mensajes ("Leído")
} as const

type Realtime = {
  connected: boolean // el servidor confirmo (evento 'ready'); si es false, las pantallas hacen polling
  unread: number
  newNotifications: number
  newGuests: number // entraron desde la ultima vez que miro la lista
  refreshUnread: () => void
}

const RealtimeContext = createContext<Realtime>({
  connected: false,
  unread: 0,
  newNotifications: 0,
  newGuests: 0,
  refreshUnread: () => {},
})

export const useRealtime = () => useContext(RealtimeContext)

const UNREAD_POLL_CONNECTED_MS = 60_000
const UNREAD_POLL_FALLBACK_MS = 8_000

type Toast = { title: string; hint: string; href: string }

export default function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [connected, setConnected] = useState(false)
  const [unread, setUnread] = useState(0)
  const [newNotifications, setNewNotifications] = useState(0)
  const [newGuests, setNewGuests] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)

  const refreshUnread = useCallback(async () => {
    try {
      // Con la app a la vista, esta misma consulta avisa que la persona esta en linea
      const active = document.visibilityState === 'visible'
      const res = await authFetch(`/api/messages/unread${active ? '?active=1' : ''}`)
      if (!res.ok) return
      const data = await res.json()
      setUnread(data.unread)
      setNewNotifications(data.notifications ?? 0)
      setNewGuests(data.guests ?? 0)
    } catch {}
  }, [])

  useEffect(() => {
    const token = getToken()
    if (!token) return

    const socket = connectSocket(token)
    const emit = (name: string, detail: unknown) =>
      window.dispatchEvent(new CustomEvent(name, { detail }))

    // 'ready' lo emite el servidor tras verificar el JWT: un servidor viejo nunca lo manda
    const onReady = () => setConnected(true)
    const onDisconnect = () => setConnected(false)
    const onMessage = (data: unknown) => {
      emit(REALTIME_EVENTS.message, data)
      void refreshUnread()
    }
    const showToast = (t: Toast) => {
      setToast(t)
      setTimeout(() => setToast(null), 6000)
    }
    const onTyping = (data: unknown) => emit(REALTIME_EVENTS.typing, data)
    const onRead = (data: unknown) => emit(REALTIME_EVENTS.read, data)
    const onMatch = (data: { conversationId: string | null; name: string }) => {
      emit(REALTIME_EVENTS.match, data)
      showToast({
        title: `¡Nuevo match con ${data.name}!`,
        hint: 'Tocá para escribirle',
        href: data.conversationId ? `/matches/${data.conversationId}` : '/matches',
      })
    }
    // kind: el mismo evento sirve para fotos y comentarios (el servidor de sockets solo entrega los que conoce)
    const onPhotoLike = (data: { name: string; photoId: string; kind?: string }) => {
      emit(REALTIME_EVENTS.photoLike, data)
      void refreshUnread()
      const onComment = data.kind === 'comment'
      showToast({
        title: `A ${data.name} le gustó tu ${onComment ? 'comentario' : 'foto'}`,
        hint: 'Ver',
        href: `/photos/p/${data.photoId}${onComment ? '?comments=1' : ''}`,
      })
    }

    const onPhotoComment = (data: { name: string; preview: string; photoId: string; kind?: string }) => {
      emit(REALTIME_EVENTS.photoComment, data)
      void refreshUnread()
      showToast({
        title:
          data.kind === 'tag'
            ? `${data.name} te etiquetó en una publicación`
            : data.kind === 'mention'
              ? `${data.name} te mencionó en una publicación`
              : data.kind === 'reply'
                ? `${data.name} respondió tu comentario`
                : `${data.name} comentó tu foto`,
        hint: data.preview,
        href: `/photos/p/${data.photoId}${data.kind === 'tag' || data.kind === 'mention' ? '' : '?comments=1'}`,
      })
    }
    const onStoryReply = (data: { name: string; preview: string; kind?: string; authorId?: string; storyId: string }) => {
      emit(REALTIME_EVENTS.storyReply, data)
      void refreshUnread()
      if (data.kind === 'mention' && data.authorId) {
        return showToast({ title: `${data.name} te mencionó en su historia`, hint: data.preview, href: storyHref(data.authorId, data.storyId) })
      }
      showToast({ title: `${data.name} respondió a tu historia`, hint: data.preview, href: '/photos/notifications' })
    }

    socket.on('ready', onReady)
    socket.on('disconnect', onDisconnect)
    socket.on('connect_error', onDisconnect)
    socket.on('message:new', onMessage)
    socket.on('user:typing', onTyping)
    socket.on('messages:read', onRead)
    socket.on('match:created', onMatch)
    socket.on('photo:liked', onPhotoLike)
    socket.on('photo:commented', onPhotoComment)
    socket.on('story:replied', onStoryReply)

    return () => {
      socket.off('ready', onReady)
      socket.off('disconnect', onDisconnect)
      socket.off('connect_error', onDisconnect)
      socket.off('message:new', onMessage)
      socket.off('user:typing', onTyping)
      socket.off('messages:read', onRead)
      socket.off('match:created', onMatch)
      socket.off('photo:liked', onPhotoLike)
      socket.off('photo:commented', onPhotoComment)
      socket.off('story:replied', onStoryReply)
      disconnectSocket()
    }
  }, [refreshUnread])

  // Sin socket confirmado el contador se actualiza por polling (mas seguido)
  useEffect(() => {
    if (!getToken()) return
    const first = setTimeout(refreshUnread, 0)
    const poll = setInterval(refreshUnread, connected ? UNREAD_POLL_CONNECTED_MS : UNREAD_POLL_FALLBACK_MS)
    // Al volver a la app aparece en linea enseguida, sin esperar al proximo turno
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshUnread()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(first)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [connected, refreshUnread])

  return (
    <RealtimeContext.Provider value={{ connected, unread, newNotifications, newGuests, refreshUnread }}>
      {children}

      {/* Region "viva": siempre esta en la pagina, asi el lector de pantalla anuncia el aviso cuando aparece */}
      <div role="status" className="pointer-events-none absolute inset-x-4 top-4 z-40">
        {toast && (
          <button
            type="button"
            onClick={() => {
              router.push(toast.href)
              setToast(null)
            }}
            className="pointer-events-auto block w-full rounded-2xl bg-brand px-4 py-3 text-left text-sm font-medium text-white shadow-lg"
          >
            {toast.title} <span className="font-normal text-white">{toast.hint}</span>
          </button>
        )}
      </div>
    </RealtimeContext.Provider>
  )
}
