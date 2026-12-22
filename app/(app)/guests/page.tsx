'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Loader2, MessageCircle, Search } from 'lucide-react'
import Photo from '@/components/app/Photo'
import { usePullToRefresh } from '@/components/app/usePullToRefresh'
import { useMe } from '@/components/app/MeProvider'
import { useRealtime } from '@/components/app/RealtimeProvider'
import OnlineDot from '@/components/chat/OnlineDot'
import { useStartChat } from '@/components/guests/useStartChat'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { filterGuests, filterLabels, keepNew, SIDE_FILTERS, type GuestCard, type SideFilter } from '@/lib/guest-directory'
import { coupleFirst } from '@/lib/couple'
import { readScreen, saveScreen } from '@/lib/screen-cache'
import { useWedding } from '@/lib/wedding-client'

export default function GuestsPage() {
  const wedding = useWedding()
  const { startChat, starting, error } = useStartChat()
  const { refreshUnread } = useRealtime()
  const { me } = useMe()
  const [guests, setGuests] = useState<GuestCard[] | null>(() => readScreen<GuestCard[]>('guests'))
  const [filter, setFilter] = useState<SideFilter>('all')
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/guests')
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { guests: GuestCard[] }
      setGuests((prev) => keepNew(prev, data.guests))
      // Guardada sin la marca de "Nuevo": al volver a entrar ya los vio
      saveScreen<GuestCard[]>('guests', data.guests.map((g) => ({ ...g, isNew: false })))
      setFailed(false)
      // Ya los vio: se apaga el numerito del menu
      if (data.guests.some((g) => g.isNew)) {
        await authFetch('/api/guests/seen', { method: 'POST' })
          .then(refreshUnread)
          .catch(() => {})
      }
    } catch {
      setFailed(true)
    }
  }, [refreshUnread])

  useEffect(() => {
    const refresh = () => void load()
    const first = setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(first)
      window.removeEventListener('focus', refresh)
    }
  }, [load])

  const list = useRef<HTMLDivElement>(null)
  const pull = usePullToRefresh(list, load, guests !== null)

  const labels = useMemo(() => filterLabels(wedding), [wedding])
  // Los novios primero, siempre
  const shown = useMemo(
    () => coupleFirst(filterGuests(guests ?? [], filter, query), wedding?.couple),
    [guests, filter, query, wedding]
  )

  const total = (guests?.length ?? 0) + (me?.profile ? 1 : 0) // contandome

  if (guests === null) {
    return (
      <div className="flex h-full items-center justify-center">
        {failed ? (
          <button type="button" onClick={() => void load()} className="text-sm text-brand underline">
            No se pudieron cargar los invitados. Reintentar
          </button>
        ) : (
          <Loader2 className="animate-spin text-brand" />
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="space-y-3 px-4 pb-3 pt-5">
        <div className="px-1">
          <h1 className="text-2xl font-semibold">Invitados</h1>
          {guests.length > 0 && (
            <p className="mt-1 text-sm text-neutral-600">
              <span className="font-semibold text-brand-dark">¡Ya somos {total} invitados!</span> Animate, así se arman esas parejas de baile 😉
            </p>
          )}
        </div>
        <label className="flex items-center gap-2 rounded-full bg-cream px-4 ring-1 ring-transparent focus-within:bg-white focus-within:ring-brand">
          <Search size={18} className="shrink-0 text-neutral-500" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar invitados por nombre"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none placeholder:text-neutral-600"
          />
        </label>
        <div role="group" aria-label="De parte de quién" className="flex gap-2 overflow-x-auto no-scrollbar">
          {SIDE_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                filter === f ? 'bg-brand text-white' : 'bg-cream text-neutral-600'
              }`}
            >
              {labels[f]}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <p role="alert" className="px-4 pb-2 text-center text-xs text-red-600">
          {error}
        </p>
      )}

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {pull}
        {shown.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-neutral-500">
            {query.trim()
              ? 'No encontramos a nadie con ese nombre.'
              : filter === 'all'
                ? 'Todavía no entró ningún otro invitado.'
                : 'Todavía no entró nadie de este lado.'}
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-x-3 gap-y-5">
            {shown.map((g, i) => (
              <li key={g.userId} className="flex min-w-0 flex-col gap-1.5">
                <Link href={`/photos/u/${g.userId}`} className="flex flex-col gap-1.5">
                  <span className="relative block">
                    <GuestPhoto src={g.photo} name={g.name} eager={i < 18} />
                    {g.online && <OnlineDot size={18} />}
                    {g.isNew && (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">Nuevo</span>
                    )}
                  </span>
                  <span className="truncate text-center text-sm font-medium">{g.name}</span>
                  <CoupleBadge id={g.userId} className="self-center" />
                </Link>
                <button
                  type="button"
                  onClick={() => void startChat(g.userId)}
                  disabled={starting !== null}
                  aria-label={`Escribirle a ${g.name}`}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-soft py-2 text-xs font-semibold text-brand-dark disabled:opacity-60"
                >
                  {starting === g.userId ? <Loader2 size={14} className="animate-spin" /> : <MessageCircle size={14} />}
                  Mensaje
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

// Sin foto (o si no carga) queda la inicial del nombre
function GuestPhoto({ src, name, eager }: { src: string; name: string; eager: boolean }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-2xl bg-brand-soft text-3xl font-semibold text-brand-dark">
        {[...name.trim()][0]?.toUpperCase()}
      </span>
    )
  }
  return (
    <Photo
      src={src}
      width="grid"
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setBroken(true)}
      className="aspect-square w-full rounded-2xl bg-cream object-cover"
    />
  )
}
