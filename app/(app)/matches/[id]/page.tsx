'use client'

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, AtSign, Loader2, MessageCircle, ImagePlus, MoreVertical, Send, Smile, SmilePlus, X } from 'lucide-react'
import EmojiPicker from '@/components/chat/EmojiPicker'
import MessageMenu from '@/components/chat/MessageMenu'
import OnlineDot from '@/components/chat/OnlineDot'
import ReadTicks from '@/components/chat/ReadTicks'
import ReplyQuote from '@/components/chat/ReplyQuote'
import { useLongPress } from '@/components/chat/useLongPress'
import PhotoEditor from '@/components/photo/PhotoEditor'
import ActionSheet from '@/components/wall/ActionSheet'
import PhotoZoom from '@/components/wall/PhotoZoom'
import SharedPostCard from '@/components/wall/SharedPostCard'
import StoryRing from '@/components/wall/StoryRing'
import { useSafety } from '@/components/safety/useSafety'
import { REALTIME_EVENTS, useRealtime } from '@/components/app/RealtimeProvider'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch, getSessionUserId } from '@/lib/client-auth'
import {
  applyReaction,
  groupReactions,
  insertAt,
  isNearBottom,
  isSeen,
  laterOf,
  mergeMessages,
  messagePreview,
  olderCursor,
  seenMessageId,
  type Reaction,
  type ReplyPreview,
} from '@/lib/chat'
import { POST_ASPECTS, uploadPhoto } from '@/lib/client-photo'
import { formatClock, formatDayLabel, formatLastSeen } from '@/lib/format'
import { SHARED_TEXT } from '@/lib/share'
import { getSocket } from '@/lib/socket'
import type { ChatMessage, Conversation } from '@/lib/db'

type Msg = ChatMessage & { pending?: boolean }

const MAX_LENGTH = 1000
const TYPING_RESEND_MS = 2500
const TYPING_TTL_MS = 5000
const POLL_CONNECTED_MS = 20_000
const POLL_FALLBACK_MS = 4_000
const HINT_KEY = 'lovify_chat_hint' // ya sabe que puede mantener apretado un mensaje

// Fuera del componente: son valores efimeros del mensaje optimista, no parte del render
const tempMessage = (
  conversationId: string,
  fromUserId: string,
  content: string,
  replyTo: ReplyPreview | null,
  imageUrl: string | null = null
): Msg => ({
  id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  conversationId,
  fromUserId,
  content,
  imageUrl,
  replyTo,
  shared: null,
  createdAt: new Date().toISOString(),
  pending: true,
})

// Con la misma lista no se vuelve a dibujar (ni se mueve el scroll)
const sameReactions = (a: Reaction[], b: Reaction[]) => {
  const key = (r: Reaction) => `${r.messageId}${r.userId}${r.emoji}`
  const keys = new Set(a.map(key))
  return a.length === b.length && b.every((r) => keys.has(key(r)))
}

// Al acercarse tanto al principio de la lista se piden los mensajes anteriores
const LOAD_OLDER_AT_PX = 80

export default function ChatPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { connected, refreshUnread } = useRealtime()

  const [conv, setConv] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [showContact, setShowContact] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [hasMore, setHasMore] = useState(false) // puede haber mensajes anteriores sin cargar
  const [loadingOlder, setLoadingOlder] = useState(false)
  // Hasta cuando leyo la otra persona lo que envie (para el "Leído")
  const [readUpTo, setReadUpTo] = useState<string | null>(null)
  // Texto que anuncia el lector de pantalla cuando llega un mensaje de la otra persona
  const [announcement, setAnnouncement] = useState('')
  // Bloquear o deshacer el match cierra el chat
  const safety = useSafety({
    onBlocked: () => router.replace('/matches'),
    onUnmatched: () => router.replace('/matches'),
  })

  const [emojis, setEmojis] = useState(false)
  const [editing, setEditing] = useState<File | null>(null) // foto que se esta encuadrando
  const [zoomed, setZoomed] = useState<Msg | null>(null) // foto abierta en grande
  const [reactions, setReactions] = useState<Reaction[]>([])
  const reactionsChanged = useRef(0) // para no pisar una reaccion recien puesta con una consulta que salio antes
  const [selected, setSelected] = useState<Msg | null>(null) // mensaje con el menu abierto
  const [replyTo, setReplyTo] = useState<ReplyPreview | null>(null)
  const [icebreakers, setIcebreakers] = useState<string[]>([])
  const [hint, setHint] = useState(() => {
    try {
      return typeof window !== 'undefined' && !localStorage.getItem(HINT_KEY)
    } catch {
      return false
    }
  })

  const myId = getSessionUserId()
  const otherName = useRef('Nuevo mensaje')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const caret = useRef<[number, number] | null>(null) // donde va el emoji (el campo pierde el foco al abrir el panel)
  const stickToBottom = useRef(true) // false si la persona subio a mirar mensajes viejos
  const heightBeforeOlder = useRef<number | null>(null) // para no perder el lugar al sumar mensajes arriba
  const lastAt = useRef<string | null>(null)
  const lastTypingSent = useRef(0)
  const stopTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingTtl = useRef<ReturnType<typeof setTimeout> | null>(null)

  const markRead = useCallback(() => {
    authFetch(`/api/messages/${id}/read`, { method: 'POST' })
      .then(() => refreshUnread())
      .catch(() => {})
  }, [id, refreshUnread])

  // Carga inicial
  useEffect(() => {
    let cancelled = false
    authFetch(`/api/messages/${id}`)
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404 || res.status === 400) {
          setNotFound(true)
          return
        }
        if (!res.ok) throw new Error()
        const data = await res.json()
        setConv(data.conversation)
        otherName.current = data.conversation.other.name
        setMessages(data.messages)
        setHasMore(data.messages.length >= data.pageSize)
        setReadUpTo(data.readUpTo)
        setReactions(data.reactions)
        setIcebreakers(data.icebreakers)
        markRead()
      })
      .catch(() => !cancelled && setError('No se pudo cargar la conversación'))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [id, markRead])

  useEffect(() => {
    lastAt.current = messages.filter((m) => !m.pending).at(-1)?.createdAt ?? null
  }, [messages])

  // Posicion del scroll: al cargar mensajes viejos se mantiene lo que se estaba leyendo; si no, se sigue
  // el final de la charla (salvo que la persona haya subido a mirar mensajes anteriores)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (heightBeforeOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current
      heightBeforeOlder.current = null
      return
    }
    if (stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages, typing, loading, emojis, reactions, replyTo])

  // Al abrir o cerrar el teclado cambia el alto: si se estaba al final de la charla, se queda al final
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const keepBottom = () => {
      const el = scrollRef.current
      if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
    }
    vv.addEventListener('resize', keepBottom)
    return () => vv.removeEventListener('resize', keepBottom)
  }, [])

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((m) => !m.pending)
    if (loadingOlder || !hasMore || !oldest) return
    setLoadingOlder(true)
    try {
      const res = await authFetch(`/api/messages/${id}?before=${encodeURIComponent(olderCursor(oldest.createdAt))}`)
      if (!res.ok) throw new Error()
      const data = await res.json()
      heightBeforeOlder.current = scrollRef.current?.scrollHeight ?? null
      setMessages((prev) => mergeMessages(prev, data.messages))
      setHasMore(data.messages.length >= data.pageSize)
    } catch {
      setError('No se pudieron cargar los mensajes anteriores')
    } finally {
      setLoadingOlder(false)
    }
  }, [id, messages, hasMore, loadingOlder])

  const keepAtBottom = () => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = isNearBottom(el)
    if (el.scrollTop < LOAD_OLDER_AT_PX) void loadOlder()
  }

  const receive = useCallback(
    (incoming: Msg[]) => {
      if (incoming.length === 0) return
      setMessages((prev) => mergeMessages(prev, incoming))
      const fromOther = incoming.filter((m) => m.fromUserId !== myId)
      if (fromOther.length > 0) {
        markRead()
        setAnnouncement(`${otherName.current}: ${messagePreview(fromOther[fromOther.length - 1])}`)
      }
    },
    [markRead, myId]
  )

  // Tiempo real: mensajes y "escribiendo..." de esta conversacion
  useEffect(() => {
    const onMessage = (e: Event) => {
      const { message } = (e as CustomEvent<{ message: Msg }>).detail
      if (message.conversationId === id) {
        setTyping(false)
        receive([message])
      }
    }
    const onTyping = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; typing: boolean }>).detail
      if (d.conversationId !== id) return
      setTyping(d.typing)
      if (typingTtl.current) clearTimeout(typingTtl.current)
      if (d.typing) typingTtl.current = setTimeout(() => setTyping(false), TYPING_TTL_MS)
    }
    const onRead = (e: Event) => {
      const d = (
        e as CustomEvent<{ conversationId: string; readUpTo: string | null; reaction?: Omit<Reaction, 'emoji'> & { emoji: string | null } }>
      ).detail
      if (d.conversationId !== id) return
      setReadUpTo((prev) => laterOf(prev, d.readUpTo))
      const { reaction } = d
      if (reaction) {
        reactionsChanged.current++
        setReactions((prev) => applyReaction(prev, reaction))
        if (reaction.emoji) setAnnouncement(`${otherName.current} reaccionó ${reaction.emoji} a un mensaje`)
      }
    }
    window.addEventListener(REALTIME_EVENTS.message, onMessage)
    window.addEventListener(REALTIME_EVENTS.typing, onTyping)
    window.addEventListener(REALTIME_EVENTS.read, onRead)
    return () => {
      window.removeEventListener(REALTIME_EVENTS.message, onMessage)
      window.removeEventListener(REALTIME_EVENTS.typing, onTyping)
      window.removeEventListener(REALTIME_EVENTS.read, onRead)
    }
  }, [id, receive])

  // Polling: rapido si el socket no esta conectado, lento como red de seguridad si lo esta
  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const after = lastAt.current
        const changes = reactionsChanged.current
        const res = await authFetch(`/api/messages/${id}${after ? `?after=${encodeURIComponent(after)}` : ''}`)
        if (res.ok) {
          const data = await res.json()
          receive(data.messages)
          setConv(data.conversation) // si la otra persona esta en linea
          setReadUpTo((prev) => laterOf(prev, data.readUpTo)) // el "Leído" tambien llega por polling
          if (changes === reactionsChanged.current) setReactions((prev) => (sameReactions(prev, data.reactions) ? prev : data.reactions))
        }
      } catch {}
    }, connected ? POLL_CONNECTED_MS : POLL_FALLBACK_MS)
    return () => clearInterval(poll)
  }, [id, connected, receive])

  const emitTyping = (isTyping: boolean) => {
    const socket = getSocket()
    if (!socket?.connected || !conv) return
    socket.emit('typing', { toUserId: conv.other.userId, conversationId: id, typing: isTyping })
  }

  const onInput = (value: string) => {
    setText(value)
    const now = Date.now()
    if (value && now - lastTypingSent.current > TYPING_RESEND_MS) {
      lastTypingSent.current = now
      emitTyping(true)
    }
    if (stopTypingTimer.current) clearTimeout(stopTypingTimer.current)
    stopTypingTimer.current = setTimeout(() => {
      lastTypingSent.current = 0
      emitTyping(false)
    }, 3000)
  }

  const pickEmoji = (emoji: string) => {
    const [start, end] = caret.current ?? [text.length, text.length]
    const next = insertAt(text, emoji, start, end, MAX_LENGTH)
    if (!next) return
    caret.current = [next.caret, next.caret]
    setText(next.text)
  }

  const saveCaret = () => {
    const el = inputRef.current
    if (el) caret.current = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]
  }

  const dismissHint = useCallback(() => {
    setHint(false)
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {}
  }, [])

  const openMenu = useCallback(
    (m: Msg) => {
      if (m.pending) return
      dismissHint()
      inputRef.current?.blur()
      setSelected(m)
    },
    [dismissHint]
  )
  const press = useLongPress(openMenu)

  // Al elegir a que responder, directo a escribir
  useEffect(() => {
    if (replyTo) inputRef.current?.focus()
  }, [replyTo])

  const react = async (m: Msg, emoji: string | null) => {
    setSelected(null)
    if (!myId) return
    const before = reactions.find((r) => r.messageId === m.id && r.userId === myId)?.emoji ?? null
    const put = (value: string | null) => {
      reactionsChanged.current++
      setReactions((prev) => applyReaction(prev, { messageId: m.id, userId: myId, emoji: value }))
    }
    put(emoji)
    setError(null)
    try {
      const res = await authFetch('/api/messages/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: m.id, emoji }),
      })
      if (!res.ok) throw new Error()
      reactionsChanged.current++ // lo que se consulto antes de guardarla ya es viejo
    } catch {
      put(before)
      setError('No se pudo guardar la reacción')
    }
  }

  const copy = async (m: Msg) => {
    setSelected(null)
    try {
      await navigator.clipboard.writeText(m.content)
      setAnnouncement('Texto copiado')
    } catch {
      setError('No se pudo copiar el texto')
    }
  }

  // Tocar la cita lleva al mensaje original, si esta cargado
  const goTo = (messageId: string) => document.getElementById(`m-${messageId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })

  const deliver = async (body: { content: string; imageUrl?: string; replyTo?: string }): Promise<Msg> => {
    const res = await authFetch('/api/messages/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: id, ...body }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error ?? 'No se pudo enviar el mensaje')
    return data.message
  }

  // La foto se ve enseguida (la del celular) mientras se sube; lo que se estaba escribiendo queda en el campo
  const sendPhoto = async (blob: Blob) => {
    setEditing(null)
    if (!myId) return
    setError(null)
    stickToBottom.current = true
    const preview = URL.createObjectURL(blob)
    const reply = replyTo
    setReplyTo(null)
    const temp = tempMessage(id, myId, '', reply, preview)
    setMessages((prev) => [...prev, temp])
    try {
      const message = await deliver({ content: '', imageUrl: await uploadPhoto(blob, 'chat.jpg'), replyTo: reply?.id })
      setMessages((prev) => mergeMessages(prev.filter((m) => m.id !== temp.id), [message]))
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== temp.id))
      setReplyTo(reply)
      setError(e instanceof Error ? e.message : 'No se pudo enviar la foto')
    } finally {
      URL.revokeObjectURL(preview)
    }
  }

  const send = async (raw: string) => {
    const content = raw.trim()
    if (!content || !myId) return

    if (stopTypingTimer.current) clearTimeout(stopTypingTimer.current)
    lastTypingSent.current = 0
    emitTyping(false)
    setError(null)
    setText('')
    caret.current = null

    stickToBottom.current = true // al enviar se baja al final aunque se estuviera leyendo arriba
    const reply = replyTo
    setReplyTo(null)
    const temp = tempMessage(id, myId, content, reply)
    const tempId = temp.id
    setMessages((prev) => [...prev, temp])

    try {
      const message = await deliver({ content, replyTo: reply?.id })
      setMessages((prev) => mergeMessages(prev.filter((m) => m.id !== tempId), [message]))
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      setText(content)
      setReplyTo(reply)
      setError(e instanceof Error ? e.message : 'No se pudo enviar el mensaje')
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-brand" />
      </div>
    )
  }

  if (notFound || !conv) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <p className="font-semibold">{error ?? 'No encontramos esta conversación'}</p>
        <Link href="/matches" className="text-sm text-brand underline">
          Volver a mis chats
        </Link>
      </div>
    )
  }

  const { contact } = conv.other
  const hasContact = Boolean(contact.instagram || contact.whatsapp)
  const seenId = seenMessageId(messages, myId ?? '', readUpTo)

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-100 px-4 py-3">
        <button
          type="button"
          aria-label="Volver"
          onClick={() => router.push('/matches')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-600"
        >
          <ArrowLeft size={18} />
        </button>
        <Link href={`/photos/u/${conv.other.userId}`} aria-label={`Ver el perfil de ${conv.other.name}`} className="relative shrink-0 rounded-full">
          <StoryRing src={conv.other.photo} size={40} ring={false} />
          {conv.other.online && <OnlineDot size={13} />}
        </Link>
        <div className="min-w-[5rem] flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate font-semibold leading-tight">
              {conv.other.name}
              {conv.other.age > 0 && <span className="font-normal text-neutral-500">, {conv.other.age}</span>}
            </h1>
            <CoupleBadge id={conv.other.userId} />
          </div>
          <div className="h-4 truncate text-xs">
            <span className="text-brand" aria-live="polite">
              {typing ? 'escribiendo…' : conv.other.online ? 'En línea' : ''}
            </span>
            {!typing && !conv.other.online && conv.other.lastSeenAt && (
              <span className="text-neutral-500">{formatLastSeen(conv.other.lastSeenAt)}</span>
            )}
          </div>
        </div>
        {hasContact && (
          <button
            type="button"
            onClick={() => setShowContact((v) => !v)}
            aria-expanded={showContact}
            className="tap relative shrink-0 rounded-xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-dark"
          >
            Contacto
          </button>
        )}
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-label="Más opciones"
          className="tap relative shrink-0 p-1.5 text-neutral-500"
        >
          <MoreVertical size={20} />
        </button>
      </header>

      {showContact && hasContact && (
        <div className="space-y-2 border-b border-neutral-100 bg-cream/50 px-4 py-3">
          <p className="text-xs text-neutral-500">Ya se gustaron: también pueden seguir la charla por acá.</p>
          <div className="flex flex-wrap gap-2">
            {contact.instagram && (
              <a
                href={`https://instagram.com/${contact.instagram}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium shadow-sm"
              >
                <AtSign size={16} className="text-brand" /> @{contact.instagram}
              </a>
            )}
            {contact.whatsapp && (
              <a
                href={`https://wa.me/${contact.whatsapp.replace(/^\+/, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium shadow-sm"
              >
                <MessageCircle size={16} className="text-brand" /> WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <div ref={scrollRef} onScroll={onScroll} className="chat-bg min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <StoryRing src={conv.other.photo} size={96} ring={false} />
            <p className="mt-4 text-lg font-semibold">{conv.matchId ? '¡Hicieron match!' : conv.other.name}</p>
            <p className="mt-1 text-sm text-neutral-500">Rompé el hielo y escribile a {conv.other.name}. Tocá una para mandarla:</p>
            <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
              {icebreakers.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-2xl border border-brand bg-white px-4 py-2.5 text-sm font-medium text-brand-dark active:bg-brand-soft"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="space-y-1.5">
            {hasMore && (
              <li className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                  className="flex items-center gap-2 rounded-full bg-cream px-4 py-1.5 text-xs font-medium text-neutral-600 disabled:opacity-60"
                >
                  {loadingOlder && <Loader2 size={13} className="animate-spin" />}
                  {loadingOlder ? 'Cargando…' : 'Ver mensajes anteriores'}
                </button>
              </li>
            )}
            {messages.map((m, i) => {
              const mine = m.fromUserId === myId
              const reacted = groupReactions(reactions, m.id)
              const newDay = i === 0 || new Date(messages[i - 1].createdAt).toDateString() !== new Date(m.createdAt).toDateString()
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <li className="py-2 text-center text-xs capitalize text-neutral-500">
                      {formatDayLabel(m.createdAt)}
                    </li>
                  )}
                  <li id={`m-${m.id}`} className={`group flex items-center gap-1 ${mine ? 'flex-row-reverse' : ''} ${reacted.length > 0 ? 'pb-3.5' : ''}`}>
                    <div
                      {...press(m)}
                      className={`relative max-w-[78%] touch-pan-y select-none rounded-2xl px-3.5 py-2 text-sm [-webkit-touch-callout:none] ${
                        mine ? 'rounded-br-md bg-brand text-white shadow-sm' : 'rounded-bl-md bg-white text-neutral-800 shadow-sm ring-1 ring-black/5'
                      } ${m.pending ? 'opacity-60' : ''}`}
                    >
                      {m.replyTo && (
                        <button
                          type="button"
                          onClick={() => goTo(m.replyTo!.id)}
                          aria-label={`Responde a: ${messagePreview(m.replyTo)}`}
                          className="-mx-1.5 mb-1.5 mt-0.5 block w-[calc(100%+0.75rem)]"
                        >
                          <ReplyQuote reply={m.replyTo} author={m.replyTo.fromUserId === myId ? 'Vos' : conv.other.name} onDark={mine} />
                        </button>
                      )}
                      {m.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomed(m)}
                          disabled={m.pending}
                          aria-label={mine ? 'Agrandar la foto que enviaste' : `Agrandar la foto de ${conv.other.name}`}
                          className="-mx-2 -mt-0.5 mb-1 block overflow-hidden rounded-xl"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={m.imageUrl}
                            alt=""
                            // Recien al cargar se sabe cuanto mide: si se estaba al final, se sigue al final
                            onLoad={keepAtBottom}
                            className="max-h-72 min-h-24 w-full min-w-32 object-cover"
                          />
                        </button>
                      )}
                      {m.shared ? (
                        <button
                          type="button"
                          onClick={() => router.push(`/photos/p/${m.shared!.photoId}`)}
                          aria-label={`Ver la publicación de ${m.shared.authorName}`}
                          className="-mx-2 -mt-0.5 mb-1 block w-56 max-w-[calc(100%+1rem)] overflow-hidden rounded-xl"
                        >
                          <SharedPostCard post={m.shared} imageClass="max-h-72 min-h-24" onLoad={keepAtBottom} />
                        </button>
                      ) : m.content === SHARED_TEXT ? (
                        <p className="italic">Esta publicación ya no está disponible</p>
                      ) : (
                        m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      )}
                      <p className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] ${mine ? 'text-white' : 'text-neutral-600'}`}>
                        {m.pending ? 'enviando…' : formatClock(m.createdAt)}
                        {mine && !m.pending && <ReadTicks read={isSeen(m, readUpTo)} />}
                      </p>
                      {reacted.length > 0 && (
                        <span
                          className={`absolute -bottom-3.5 flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-sm leading-none text-neutral-700 shadow ring-1 ring-black/10 ${mine ? 'right-2' : 'left-2'}`}
                        >
                          <span className="sr-only">Reacciones: </span>
                          {reacted.map((r) => (
                            <span key={r.emoji}>
                              {r.emoji}
                              {r.count > 1 && <span className="ml-0.5 text-xs font-semibold">{r.count}</span>}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    {/* En la computadora aparece al pasar el mouse; con teclado o lector de pantalla, al llegar con el foco */}
                    {!m.pending && (
                      <button
                        type="button"
                        aria-label={`Reaccionar o responder: ${messagePreview(m)}`}
                        onClick={() => openMenu(m)}
                        className="pointer-events-none flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-neutral-600 opacity-0 shadow focus-visible:pointer-events-auto focus-visible:opacity-100 [@media(hover:hover)]:group-hover:pointer-events-auto [@media(hover:hover)]:group-hover:opacity-100"
                      >
                        <SmilePlus size={17} />
                      </button>
                    )}
                  </li>
                  {m.id === seenId && (
                    <li className="pr-1 text-right text-xs font-medium text-neutral-600">
                      Leído
                    </li>
                  )}
                </Fragment>
              )
            })}
            {typing && (
              <li className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-cream px-4 py-2.5 text-neutral-500" aria-hidden>
                  <span className="inline-flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.2s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.1s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" />
                  </span>
                </div>
              </li>
            )}
          </ol>
        )}
      </div>

      {error && (
        <p role="alert" className="px-4 pb-1 text-center text-xs text-red-600">
          {error}
        </p>
      )}

      {hint && messages.length > 0 && (
        <p className="flex items-center gap-2 bg-brand-soft px-4 py-2 text-xs text-brand-dark">
          <span className="flex-1">Mantené apretado un mensaje para reaccionar o responder.</span>
          <button type="button" onClick={dismissHint} className="tap relative font-semibold">
            Entendido
          </button>
        </p>
      )}

      {replyTo && (
        <div className="flex items-center gap-2 border-t border-neutral-100 px-3 pt-2">
          <div className="min-w-0 flex-1">
            <ReplyQuote reply={replyTo} author={replyTo.fromUserId === myId ? 'Vos' : conv.other.name} />
          </div>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancelar la respuesta" className="tap relative p-1.5 text-neutral-600">
            <X size={18} />
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void send(text)
          // El teclado queda abierto para seguir escribiendo (como en cualquier app de chat), salvo con los emojis abiertos
          if (!emojis) inputRef.current?.focus()
        }}
        className="flex items-center gap-1.5 border-t border-neutral-100 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
      >
        <label className="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-600 focus-within:ring-2 focus-within:ring-ig-link">
          <ImagePlus size={22} aria-hidden />
          <span className="sr-only">Enviar una foto</span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // para poder elegir la misma otra vez
              if (file) setEditing(file)
            }}
          />
        </label>
        <button
          type="button"
          aria-label="Emojis"
          aria-expanded={emojis}
          onClick={() => {
            // Con el panel abierto el teclado se va: los dos juntos no entran en el celular
            if (!emojis) inputRef.current?.blur()
            setEmojis(!emojis)
          }}
          className={`flex h-11 w-9 shrink-0 items-center justify-center rounded-full ${emojis ? 'text-brand' : 'text-neutral-600'}`}
        >
          <Smile size={23} />
        </button>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            onInput(e.target.value)
            saveCaret()
          }}
          onSelect={saveCaret}
          onBlur={saveCaret}
          onFocus={() => setEmojis(false)}
          // La tecla del teclado dice "enviar"; Enter manda sin la accion "ir" del teclado, que en Android lo cierra
          enterKeyHint="send"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            void send(text)
          }}
          maxLength={MAX_LENGTH}
          placeholder="Escribí un mensaje…"
          aria-label="Mensaje"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full bg-cream px-4 py-3 text-sm outline-none ring-1 ring-transparent transition placeholder:text-neutral-600 focus:bg-white focus:ring-brand"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Enviar"
          // Tocar el boton no le saca el foco al campo: si no, al vaciarse se desactiva y se cierra el teclado
          onPointerDown={(e) => e.preventDefault()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition disabled:opacity-40"
        >
          <Send size={18} />
        </button>
      </form>
      {emojis && <EmojiPicker onPick={pickEmoji} />}

      {editing && (
        <PhotoEditor
          file={editing}
          title="Enviar foto"
          aspects={POST_ASPECTS}
          minLongSide={600}
          onCancel={() => setEditing(null)}
          onDone={sendPhoto}
        />
      )}

      {selected && (
        <MessageMenu
          message={selected}
          mine={reactions.find((r) => r.messageId === selected.id && r.userId === myId)?.emoji ?? null}
          onReact={(emoji) => void react(selected, emoji)}
          onReply={() => {
            setReplyTo({ id: selected.id, fromUserId: selected.fromUserId, content: selected.content, imageUrl: selected.imageUrl })
            setSelected(null)
          }}
          onCopy={() => void copy(selected)}
          onClose={() => setSelected(null)}
        />
      )}
      {safety.overlays}
      <AnimatePresence>
        {zoomed?.imageUrl && (
          <PhotoZoom key="photo" src={zoomed.imageUrl} name={conv.other.name} label="Foto del chat" onClose={() => setZoomed(null)} />
        )}
        {menu && (
          <ActionSheet
            key="menu"
            onClose={() => setMenu(false)}
            actions={[
              {
                label: 'Reportar',
                destructive: true,
                onClick: () => {
                  setMenu(false)
                  safety.openReport({ name: conv.other.name, userId: conv.other.userId, type: 'chat', conversationId: id })
                },
              },
              ...(conv.matchId
                ? [
                    {
                      label: 'Deshacer match',
                      onClick: () => {
                        setMenu(false)
                        safety.openUnmatch(id, conv.other.name)
                      },
                    },
                  ]
                : []),
              {
                label: 'Bloquear',
                destructive: true,
                onClick: () => {
                  setMenu(false)
                  safety.openBlock({ name: conv.other.name, userId: conv.other.userId })
                },
              },
            ]}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
