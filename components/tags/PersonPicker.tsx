'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2, Search } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { filterGuests, type GuestCard } from '@/lib/guest-directory'

// Elegir a un invitado para etiquetarlo o mencionarlo. `exclude` = los que ya estan.
export default function PersonPicker({
  title,
  exclude,
  onPick,
  onClose,
}: {
  title: string
  exclude: string[]
  onPick: (guest: GuestCard) => void
  onClose: () => void
}) {
  const [guests, setGuests] = useState<GuestCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const dialogRef = useDialog<HTMLDivElement>(onClose)

  useEffect(() => {
    let cancelled = false
    authFetch('/api/guests')
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const data = (await res.json()) as { guests: GuestCard[] }
        if (!cancelled) setGuests(data.guests)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [])

  const shown = useMemo(
    () => filterGuests(guests ?? [], 'all', query).filter((g) => !exclude.includes(g.userId)),
    [guests, query, exclude]
  )

  return (
    <motion.div
      className="absolute inset-0 z-50 flex flex-col justify-end bg-black/50 font-ig text-ig-text"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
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
          <h2 className="text-base font-semibold">{title}</h2>
        </div>
        <label className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-ig-soft px-3 py-2.5">
          <Search size={17} aria-hidden className="text-ig-muted" />
          <input
            type="search"
            data-autofocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar invitados"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ig-muted"
          />
        </label>
        <ul className="min-h-0 flex-1 overflow-y-auto pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {guests === null && !failed && (
            <li className="flex justify-center py-8">
              <Loader2 className="animate-spin text-ig-muted" />
            </li>
          )}
          {failed && (
            <li role="alert" className="px-4 py-8 text-center text-sm text-red-600">
              No se pudo cargar la lista de invitados
            </li>
          )}
          {guests !== null && shown.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-ig-muted">
              {query ? 'No encontramos a nadie con ese nombre.' : 'No hay más invitados para elegir.'}
            </li>
          )}
          {shown.map((g) => (
            <li key={g.userId}>
              <button type="button" onClick={() => onPick(g)} className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm active:bg-ig-soft">
                <StoryRing src={g.photo} size={44} ring={false} lazy />
                <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
                  <span className="truncate">{g.name}</span>
                  <CoupleBadge id={g.userId} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </motion.div>
    </motion.div>
  )
}
