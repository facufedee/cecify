'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, CirclePlus, Loader2, Search } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import type { Conversation, WallPhoto } from '@/lib/db'
import { filterGuests, type GuestCard } from '@/lib/guest-directory'
import { SHARE_MAX_PEOPLE, SHARE_TEXT_MAX, shareOrder } from '@/lib/share'

const load = async <T,>(url: string): Promise<T> => {
  const res = await authFetch(url)
  if (!res.ok) throw new Error()
  return res.json()
}

const Tick = ({ on }: { on: boolean }) => (
  <span
    aria-hidden
    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-ig-link bg-ig-link text-white' : 'border-ig-border'}`}
  >
    {on && <Check size={14} strokeWidth={3.5} />}
  </span>
)

// Compartir una publicacion: en mi historia, por mensaje a varias personas, o las dos cosas
export default function ShareSheet({
  photo,
  onClose,
  onShared,
}: {
  photo: WallPhoto
  onClose: () => void
  onShared: (result: { sent: number; story: boolean }) => void
}) {
  const [guests, setGuests] = useState<GuestCard[] | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [story, setStory] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useDialog<HTMLDivElement>(onClose)

  useEffect(() => {
    let cancelled = false
    const recent = load<{ conversations: Conversation[] }>('/api/matches').catch(() => ({ conversations: [] })) // solo cambia el orden
    Promise.all([load<{ guests: GuestCard[] }>('/api/guests'), recent])
      .then(([g, r]) => !cancelled && setGuests(shareOrder(g.guests, r.conversations.map((c) => c.other.userId))))
      .catch(() => !cancelled && setError('No se pudo cargar la lista de invitados'))
    return () => {
      cancelled = true
    }
  }, [])

  const shown = useMemo(() => filterGuests(guests ?? [], 'all', query), [guests, query])

  const toggle = (id: string) => {
    if (!picked.includes(id) && picked.length >= SHARE_MAX_PEOPLE) return setError(`Podés elegir hasta ${SHARE_MAX_PEOPLE} personas`)
    setError(null)
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const share = async () => {
    if (sending) return
    setSending(true)
    setError(null)
    try {
      const res = await authFetch(`/api/photos/${photo.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: picked, story, text }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'No se pudo compartir')
      onShared(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo compartir')
      setSending(false)
    }
  }

  const row = 'flex w-full items-center gap-3 px-4 py-2 text-left text-sm active:bg-ig-soft'

  return (
    <motion.div
      className="absolute inset-0 z-40 flex flex-col justify-end bg-black/50 font-ig text-ig-text"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Compartir publicación"
        tabIndex={-1}
        className="flex h-[75%] flex-col rounded-t-2xl bg-white outline-none"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="py-3 text-center">
          <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-ig-border" />
          <h2 className="text-base font-semibold">Compartir</h2>
        </div>
        <label className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-ig-soft px-3 py-2.5">
          <Search size={17} aria-hidden className="text-ig-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar invitados"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ig-muted"
          />
        </label>

        <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
          {!query && (
            <li>
              <button type="button" aria-pressed={story} onClick={() => setStory(!story)} className={row}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                  <CirclePlus size={24} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Tu historia</span>
                  <span className="text-xs text-ig-muted">La ven todos los invitados por 24 horas</span>
                </span>
                <Tick on={story} />
              </button>
            </li>
          )}
          {guests === null && !error && (
            <li className="flex justify-center py-8">
              <Loader2 className="animate-spin text-ig-muted" />
            </li>
          )}
          {guests !== null && shown.length === 0 && (
            <li className="py-8 text-center text-sm text-ig-muted">{query ? 'No encontramos a nadie con ese nombre.' : 'Todavía no hay otros invitados.'}</li>
          )}
          {shown.map((g) => (
            <li key={g.userId}>
              <button type="button" aria-pressed={picked.includes(g.userId)} onClick={() => toggle(g.userId)} className={row}>
                <StoryRing src={g.photo} size={44} ring={false} lazy />
                <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
                  <span className="truncate">{g.name}</span>
                  <CoupleBadge id={g.userId} />
                </span>
                <Tick on={picked.includes(g.userId)} />
              </button>
            </li>
          ))}
        </ul>

        {error && (
          <p role="alert" className="px-4 pb-2 text-center text-sm text-red-600">
            {error}
          </p>
        )}
        {(story || picked.length > 0) && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void share()
            }}
            className="space-y-2.5 border-t border-ig-soft px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={SHARE_TEXT_MAX}
              placeholder="Escribí un mensaje…"
              aria-label="Mensaje (opcional)"
              autoComplete="off"
              className="w-full bg-transparent py-1 text-base outline-none placeholder:text-ig-muted"
            />
            <button
              type="submit"
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-ig-link py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {sending && <Loader2 size={17} className="animate-spin" />}
              {picked.length === 0 ? 'Compartir en tu historia' : `Enviar a ${picked.length === 1 ? '1 persona' : `${picked.length} personas`}${story ? ' y a tu historia' : ''}`}
            </button>
          </form>
        )}
      </motion.div>
    </motion.div>
  )
}
