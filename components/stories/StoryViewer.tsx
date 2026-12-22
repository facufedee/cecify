'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { CirclePlus, Eye, Loader2, MoreHorizontal, Send, X } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import StoryImage from '@/components/stories/StoryImage'
import { MentionStickers } from '@/components/tags/MentionStickers'
import ActionSheet from '@/components/wall/ActionSheet'
import SharedPostCard from '@/components/wall/SharedPostCard'
import StoryRing from '@/components/wall/StoryRing'
import { useSafety } from '@/components/safety/useSafety'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { formatShortAgo } from '@/lib/format'
import { holdMedia } from '@/lib/sound'
import type { Story, StoryAuthor, StoryReply, StoryViewerInfo } from '@/lib/db'

const DURATION = 5000 // ms por historia
const TICK = 50
const TAP_MS = 250

type Sheet = 'menu' | 'confirm' | 'viewers' | null

// Visor a pantalla completa: barras de progreso, toque izquierdo/derecho, mantener para pausar.
// Recorre las historias del autor y sigue con el siguiente de la cola, como en Instagram.
export default function StoryViewer({
  queue,
  myId,
  startId,
  onClose,
}: {
  queue: StoryAuthor[]
  myId: string | null
  startId?: string // empezar por esta historia (la que abre una notificacion)
  onClose: () => void
}) {
  const router = useRouter()
  const [ai, setAi] = useState(0)
  const [si, setSi] = useState(0)
  const [byAuthor, setByAuthor] = useState<Record<string, Story[]>>({})
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [viewers, setViewers] = useState<StoryViewerInfo[] | null>(null)
  const [replies, setReplies] = useState<StoryReply[] | null>(null)
  const [replying, setReplying] = useState(false) // escribiendo una respuesta: la historia espera
  const [resharing, setResharing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Bloquear a quien publico la historia cierra el visor
  const safety = useSafety({ onBlocked: () => onClose() })

  useEffect(() => holdMedia(), []) // que no siga sonando el muro de atras

  const goLast = useRef(false) // al retroceder de autor, arrancar por su ultima historia
  const elapsedRef = useRef(0)
  const press = useRef<{ t: number; x: number } | null>(null)
  const seenSent = useRef(new Set<string>())
  const nextRef = useRef<() => void>(() => {})

  const author = queue[ai]
  const stories = author ? byAuthor[author.authorId] : undefined
  const story = stories?.[si]
  const isMine = author?.authorId === myId

  const goTo = useCallback((nextAi: number, nextSi: number) => {
    elapsedRef.current = 0
    setElapsed(0)
    setAi(nextAi)
    setSi(nextSi)
  }, [])

  const next = useCallback(() => {
    if (stories && si < stories.length - 1) return goTo(ai, si + 1)
    if (ai < queue.length - 1) {
      goLast.current = false
      return goTo(ai + 1, 0)
    }
    onClose()
  }, [stories, si, ai, queue.length, goTo, onClose])

  const prev = useCallback(() => {
    if (si > 0) return goTo(ai, si - 1)
    if (ai > 0) {
      const cached = byAuthor[queue[ai - 1].authorId]
      if (cached) return goTo(ai - 1, Math.max(0, cached.length - 1))
      goLast.current = true
      return goTo(ai - 1, 0)
    }
    goTo(ai, 0) // primera historia: reinicia
  }, [si, ai, goTo, byAuthor, queue])

  useEffect(() => {
    nextRef.current = next
  })

  // Carga las historias del autor actual (una vez) y elige por cual empezar
  useEffect(() => {
    if (!author || byAuthor[author.authorId]) return
    let cancelled = false
    authFetch(`/api/stories?author=${author.authorId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const { stories: list } = (await res.json()) as { stories: Story[] }
        if (cancelled) return
        setByAuthor((prev) => ({ ...prev, [author.authorId]: list }))
        const firstUnseen = list.findIndex((s) => !s.seenByMe)
        const wanted = list.findIndex((s) => s.id === startId)
        const start = goLast.current ? list.length - 1 : wanted !== -1 ? wanted : Math.max(0, firstUnseen)
        goLast.current = false
        elapsedRef.current = 0
        setElapsed(0)
        setSi(Math.max(0, start))
      })
      .catch(() => !cancelled && setError('No se pudieron cargar las historias'))
    return () => {
      cancelled = true
    }
  }, [author, byAuthor, startId])

  // Autor sin historias vigentes (vencieron mientras tanto): pasa al siguiente
  useEffect(() => {
    if (stories && stories.length === 0) nextRef.current()
  }, [stories])

  // Precarga de la siguiente historia para transicion instantanea
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (stories && si < stories.length - 1) {
      const nextStory = stories[si + 1]
      if (nextStory?.photoUrl) {
        const img = new Image()
        img.src = nextStory.photoUrl
      }
    }
    if (ai < queue.length - 1) {
      const nextAuthor = queue[ai + 1]
      const nextList = byAuthor[nextAuthor.authorId]
      if (nextList?.[0]?.photoUrl) {
        const img = new Image()
        img.src = nextList[0].photoUrl
      }
    }
  }, [stories, si, ai, queue, byAuthor])

  // Reloj de la historia actual
  useEffect(() => {
    if (!story || paused || replying || resharing || sheet || safety.busy) return
    const timer = setInterval(() => {
      elapsedRef.current += TICK
      if (elapsedRef.current >= DURATION) {
        nextRef.current()
      } else {
        setElapsed(elapsedRef.current)
      }
    }, TICK)
    return () => clearInterval(timer)
  }, [story, paused, replying, resharing, sheet, safety.busy])

  // Marca como vista (una vez por historia, solo las ajenas)
  useEffect(() => {
    if (!story || !author || isMine || seenSent.current.has(story.id)) return
    seenSent.current.add(story.id)
    const authorId = author.authorId
    authFetch(`/api/stories/${story.id}/view`, { method: 'POST' })
      .then(() =>
        setByAuthor((prev) => ({
          ...prev,
          [authorId]: prev[authorId]?.map((s) => (s.id === story.id ? { ...s, seenByMe: true } : s)),
        }))
      )
      .catch(() => {})
  }, [story, author, isMine])

  // Precarga la foto siguiente
  useEffect(() => {
    const upcoming = stories?.[si + 1]?.photoUrl
    if (upcoming) new Image().src = upcoming
  }, [stories, si])

  useEffect(() => {
    // Escape lo maneja useDialog (cierra solo el dialogo de arriba); las flechas, solo sin hojas abiertas
    const onKey = (e: KeyboardEvent) => {
      if (sheet || safety.busy) return
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight') nextRef.current()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prev, sheet, safety.busy])

  const openViewers = async () => {
    if (!story) return
    setSheet('viewers')
    setViewers(null)
    setReplies(null)
    const load = async <T,>(url: string, key: string): Promise<T[]> => {
      try {
        const res = await authFetch(url)
        if (!res.ok) throw new Error()
        return (await res.json())[key] as T[]
      } catch {
        return []
      }
    }
    void load<StoryReply>(`/api/stories/${story.id}/replies`, 'replies').then(setReplies)
    setViewers(await load<StoryViewerInfo>(`/api/stories/${story.id}/viewers`, 'viewers'))
  }

  const remove = async () => {
    if (!story || !author) return
    setSheet(null)
    try {
      const res = await authFetch(`/api/stories/${story.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      const remaining = (stories ?? []).filter((s) => s.id !== story.id)
      setByAuthor((prev) => ({ ...prev, [author.authorId]: remaining }))
      if (remaining.length === 0) return onClose()
      goTo(ai, Math.min(si, remaining.length - 1))
    } catch {
      showError('No se pudo eliminar la historia')
    }
  }

  const showError = (message: string) => {
    setError(message)
    setTimeout(() => setError(null), 3000)
  }

  // Suma a mi historia una donde me mencionaron
  const reshare = async () => {
    if (!story || !author || resharing) return
    setResharing(true)
    try {
      const res = await authFetch(`/api/stories/${story.id}/reshare`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error)
      setByAuthor((prev) => ({
        ...prev,
        [author.authorId]: prev[author.authorId]?.map((s) => (s.id === story.id ? { ...s, resharedByMe: true } : s)),
      }))
    } catch (e) {
      showError((e instanceof Error && e.message) || 'No se pudo agregar a tu historia')
    } finally {
      setResharing(false)
    }
  }

  const openProfile = (id: string) => router.push(id === myId ? '/profile' : `/photos/u/${id}`)
  const mentionsMe = !isMine && Boolean(story?.mentions.some((m) => m.userId === myId))

  const dialogRef = useDialog<HTMLDivElement>(onClose)

  const stop = (e: React.PointerEvent) => e.stopPropagation()

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={isMine ? 'Tu historia' : `Historia de ${author?.name ?? ''}`.trim()}
      tabIndex={-1}
      className="absolute inset-0 z-50 select-none overflow-hidden bg-black font-ig text-white outline-none focus-light"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
    >
      {story && (
        <StoryImage key={story.id} src={story.photoUrl} alt={story.caption ?? `Historia de ${author.name}`} backdrop={Boolean(story.shared || story.origin)} />
      )}

      {!story && !error && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="animate-spin" />
        </div>
      )}
      {error && !story && (
        <p role="alert" className="absolute inset-0 flex items-center justify-center px-8 text-center text-sm">
          {error}
        </p>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/60 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/60 to-transparent" />

      {/* Zona tactil: toque izquierdo = anterior, derecho = siguiente, mantener = pausa */}
      <div
        className="absolute inset-0"
        onPointerDown={(e) => {
          press.current = { t: Date.now(), x: e.clientX }
          setPaused(true)
        }}
        onPointerUp={(e) => {
          setPaused(false)
          const p = press.current
          press.current = null
          if (!p || Date.now() - p.t > TAP_MS || Math.abs(e.clientX - p.x) > 20) return
          const box = e.currentTarget.getBoundingClientRect()
          if ((e.clientX - box.left) / box.width < 0.33) prev()
          else next()
        }}
        onPointerCancel={() => {
          press.current = null
          setPaused(false)
        }}
        onPointerLeave={() => {
          if (press.current) {
            press.current = null
            setPaused(false)
          }
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 px-3 pt-3">
        <div className="flex gap-1" aria-hidden>
          {(stories ?? [{ id: 'placeholder' }]).map((s, i) => (
            <span key={s.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/35">
              <span
                className="block h-full bg-white"
                style={{ width: `${i < si ? 100 : i === si ? Math.min(100, (elapsed / DURATION) * 100) : 0}%` }}
              />
            </span>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2.5">
          <StoryRing src={author?.photo ?? ''} size={34} ring={false} />
          <span className="text-sm font-semibold drop-shadow">{isMine ? 'Tu historia' : author?.name}</span>
          {!isMine && <CoupleBadge id={author?.authorId} />}
          {story && <span className="text-sm text-white/75">{formatShortAgo(story.createdAt)}</span>}
          <span className="flex-1" />
          {story && (
            <button
              type="button"
              aria-label="Más opciones"
              onPointerDown={stop}
              onPointerUp={stop}
              onClick={() => setSheet('menu')}
              className="pointer-events-auto p-1.5"
            >
              <MoreHorizontal size={24} />
            </button>
          )}
          <button
            type="button"
            aria-label="Cerrar"
            onPointerDown={stop}
            onPointerUp={stop}
            onClick={onClose}
            className="pointer-events-auto p-1.5"
          >
            <X size={26} />
          </button>
        </div>
      </div>

      {story?.shared && (
        <div className="pointer-events-none absolute inset-x-10 top-[43%] -translate-y-1/2 overflow-hidden rounded-2xl bg-white text-ig-text shadow-2xl">
          <SharedPostCard post={story.shared} imageClass="max-h-[36vh]" />
          {story.caption && <p className="break-words px-3 pt-2.5 text-base font-semibold leading-snug">{story.caption}</p>}
          <button
            type="button"
            onPointerDown={stop}
            onPointerUp={stop}
            onClick={() => router.push(`/photos/p/${story.shared!.photoId}`)}
            className="pointer-events-auto block w-full px-3 py-3 text-left text-sm font-semibold text-ig-link"
          >
            Ver publicación
          </button>
        </div>
      )}

      {story?.origin && (
        <div className="pointer-events-none absolute inset-x-10 top-[43%] -translate-y-1/2 overflow-hidden rounded-2xl bg-black shadow-2xl">
          <button
            type="button"
            aria-label={`Ver perfil de ${story.origin.name}`}
            onPointerDown={stop}
            onPointerUp={stop}
            onClick={() => openProfile(story.origin!.authorId)}
            className="pointer-events-auto flex w-full items-center gap-2 px-3 py-2.5 text-left"
          >
            <StoryRing src={story.origin.photo} size={28} ring={false} />
            <span className="truncate text-sm font-semibold">{story.origin.name}</span>
            <CoupleBadge id={story.origin.authorId} compact />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={story.photoUrl} alt={`Historia de ${story.origin.name}`} draggable={false} className="max-h-[48vh] w-full object-contain" />
          {story.origin.caption && <p className="break-words px-3 py-2.5 text-center text-base font-semibold leading-snug">{story.origin.caption}</p>}
        </div>
      )}

      {story && story.mentions.length > 0 && <MentionStickers key={`mentions-${story.id}`} mentions={story.mentions} onOpen={openProfile} />}

      {story?.caption && !story.shared && (
        <p className={`pointer-events-none absolute inset-x-6 text-center ${isMine ? 'bottom-20' : mentionsMe ? 'bottom-64' : 'bottom-52'}`}>
          <span className="inline-block max-w-full rounded-lg bg-black/50 px-3.5 py-2 text-lg font-semibold leading-snug">
            {story.caption}
          </span>
        </p>
      )}

      {!isMine && story && (
        <ReplyBar key={`reply-${story.id}`} storyId={story.id} name={author.name} onFocusChange={setReplying}>
          {mentionsMe && (
            <button
              type="button"
              disabled={story.resharedByMe || resharing}
              onClick={() => void reshare()}
              className="pointer-events-auto mx-auto flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black shadow-lg disabled:opacity-80"
            >
              {resharing ? <Loader2 size={18} className="animate-spin" /> : <CirclePlus size={18} aria-hidden />}
              {story.resharedByMe ? 'Agregada a tu historia' : 'Agregar a tu historia'}
            </button>
          )}
        </ReplyBar>
      )}

      {isMine && story && (
        <button
          type="button"
          onPointerDown={stop}
          onPointerUp={stop}
          onClick={openViewers}
          className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-5 pb-5 pt-3 text-sm font-semibold"
        >
          <Eye size={20} />
          {story.viewsCount === 1 ? 'Visto por 1 persona' : `Visto por ${story.viewsCount ?? 0} personas`}
        </button>
      )}

      {error && story && (
        <p role="alert" className={`absolute inset-x-6 rounded-xl bg-white px-4 py-2.5 text-center text-sm text-black shadow-lg ${isMine ? 'bottom-24' : 'bottom-64'}`}>
          {error}
        </p>
      )}

      <AnimatePresence>
        {sheet === 'menu' && (
          <ActionSheet
            key="menu"
            onClose={() => setSheet(null)}
            actions={
              isMine
                ? [{ label: 'Eliminar', destructive: true, onClick: () => setSheet('confirm') }]
                : [
                    {
                      label: 'Reportar',
                      destructive: true,
                      onClick: () => {
                        setSheet(null)
                        if (story && author) {
                          safety.openReport({
                            name: author.name,
                            userId: author.authorId,
                            type: 'story',
                            targetId: story.id,
                          })
                        }
                      },
                    },
                    {
                      label: `Bloquear a ${author?.name}`,
                      destructive: true,
                      onClick: () => {
                        setSheet(null)
                        if (author) safety.openBlock({ name: author.name, userId: author.authorId })
                      },
                    },
                  ]
            }
          />
        )}
        {sheet === 'confirm' && (
          <ActionSheet
            key="confirm"
            title="¿Eliminar historia?"
            onClose={() => setSheet(null)}
            actions={[{ label: 'Eliminar', destructive: true, onClick: remove }]}
          />
        )}
        {sheet === 'viewers' && <ViewersSheet key="viewers" viewers={viewers} replies={replies} onClose={() => setSheet(null)} />}
      </AnimatePresence>
      {safety.overlays}
    </motion.div>
  )
}

function ViewersSheet({
  viewers,
  replies,
  onClose,
}: {
  viewers: StoryViewerInfo[] | null
  replies: StoryReply[] | null
  onClose: () => void
}) {
  const dialogRef = useDialog<HTMLDivElement>(onClose)
  return (
    <motion.div
      className="absolute inset-0 z-40 flex flex-col justify-end bg-black/50"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Vistas"
        tabIndex={-1}
        className="flex max-h-[60%] flex-col rounded-t-2xl bg-white text-ig-text outline-none"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-ig-soft py-3 text-center">
          <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-ig-border" />
          <h2 className="text-base font-semibold">Vistas</h2>
        </div>
        <div className="overflow-y-auto">
        {replies && replies.length > 0 && (
          <section aria-label="Respuestas" className="border-b border-ig-soft px-4 py-3">
            <h3 className="mb-1 text-sm font-semibold">Respuestas ({replies.length})</h3>
            <ul>
              {replies.map((r) => (
                <li key={r.id} className="flex items-start gap-3 py-2">
                  <StoryRing src={r.fromPhoto} size={36} ring={false} />
                  <p className="min-w-0 flex-1 break-words text-sm">
                    <span className="font-semibold">{r.fromName}</span> <CoupleBadge id={r.fromId} /> {r.content}
                    <span className="ml-2 text-xs text-ig-muted">{formatShortAgo(r.createdAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {replies && replies.length > 0 && viewers && viewers.length > 0 && (
          <h3 className="px-4 pt-3 text-sm font-semibold">Visto por ({viewers.length})</h3>
        )}
        <ul className="min-h-[8rem] px-4 py-3">
          {viewers === null && (
            <li className="flex justify-center py-6">
              <Loader2 className="animate-spin text-ig-muted" />
            </li>
          )}
          {viewers?.length === 0 && <li className="py-8 text-center text-sm text-ig-muted">Todavía nadie vio esta historia.</li>}
          {viewers?.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-2">
              <StoryRing src={v.photo} size={40} ring={false} />
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold">
                <span className="truncate">{v.name}</span>
                <CoupleBadge id={v.id} />
              </span>
              <span className="text-xs text-ig-muted">{formatShortAgo(v.viewedAt)}</span>
            </li>
          ))}
        </ul>
        </div>
      </motion.div>
    </motion.div>
  )
}

const REACTIONS = ['❤️', '😂', '😮', '👏', '🔥']
const REPLY_MAX = 150

// Responder a la historia de otra persona: un texto o una reaccion rapida. Le llega a ella sola.
// `children` = lo que va arriba (sumarla a mi historia, si me mencionaron).
function ReplyBar({
  storyId,
  name,
  onFocusChange,
  children,
}: {
  storyId: string
  name: string
  onFocusChange: (v: boolean) => void
  children?: React.ReactNode
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = (e: React.PointerEvent) => e.stopPropagation() // que tocar aca no cambie de historia

  const send = async (content: string) => {
    const value = content.trim()
    if (!value || sending) return
    setSending(true)
    setError(null)
    try {
      const res = await authFetch(`/api/stories/${storyId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: value }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'No se pudo enviar')
      setText('')
      setNotice(`Enviado a ${name}`)
      setTimeout(() => setNotice(null), 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="absolute inset-x-0 bottom-0 space-y-2.5 px-4 pb-4 pt-6" onPointerDown={stop} onPointerUp={stop}>
      {children}
      <p role="status" className="text-center text-sm font-semibold drop-shadow">
        {notice}
      </p>
      {error && (
        <p role="alert" className="text-center text-sm font-semibold drop-shadow">
          {error}
        </p>
      )}
      <div className="flex justify-center gap-1" role="group" aria-label="Reacciones rápidas">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`Reaccionar con ${emoji}`}
            disabled={sending}
            onClick={() => void send(emoji)}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full text-2xl disabled:opacity-50"
          >
            {emoji}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void send(text)
        }}
        className="pointer-events-auto flex items-center gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          maxLength={REPLY_MAX}
          placeholder={`Responder a ${name}…`}
          aria-label={`Responder a la historia de ${name}`}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full border border-white/70 bg-black/35 px-4 py-2.5 text-sm text-white outline-none backdrop-blur-sm placeholder:text-white/80"
        />
        <button
          type="submit"
          aria-label="Enviar respuesta"
          disabled={!text.trim() || sending}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black disabled:opacity-40"
        >
          {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
        </button>
      </form>
    </div>
  )
}
