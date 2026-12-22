'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Bell, Loader2 } from 'lucide-react'
import PushPrompt from '@/components/app/PushPrompt'
import { REALTIME_EVENTS, useRealtime } from '@/components/app/RealtimeProvider'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { formatShortAgo } from '@/lib/format'
import { notificationHref, notificationText } from '@/lib/notification-text'
import type { AppNotification } from '@/lib/db'

const REFRESH_ON = ['focus', REALTIME_EVENTS.photoLike, REALTIME_EVENTS.photoComment, REALTIME_EVENTS.storyReply]

export default function NotificationsPage() {
  const router = useRouter()
  const { refreshUnread } = useRealtime()
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/notifications')
      if (!res.ok) throw new Error()
      const { notifications } = (await res.json()) as { notifications: AppNotification[] }
      setItems(notifications)
      setFailed(false)
      if (!notifications.some((n) => n.isNew)) return
      // Se marcan como vistas en la base; en pantalla siguen bajo "Nuevas" hasta la proxima carga
      await authFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ until: notifications[0].createdAt }),
      })
      refreshUnread()
    } catch {
      setFailed(true)
    }
  }, [refreshUnread])

  useEffect(() => {
    const refresh = () => void load()
    const first = setTimeout(refresh, 0)
    REFRESH_ON.forEach((e) => window.addEventListener(e, refresh))
    return () => {
      clearTimeout(first)
      REFRESH_ON.forEach((e) => window.removeEventListener(e, refresh))
    }
  }, [load])

  const sections = [
    { title: 'Nuevas', list: items?.filter((n) => n.isNew) ?? [] },
    { title: 'Anteriores', list: items?.filter((n) => !n.isNew) ?? [] },
  ].filter((s) => s.list.length > 0)

  return (
    <div className="flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center gap-3 border-b border-ig-soft px-4 py-3">
        <button type="button" onClick={() => router.push('/photos')} aria-label="Volver al muro" className="-ml-1 p-1">
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-base font-bold">Notificaciones</h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-3">
        <PushPrompt />
        {items === null && !failed && (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-ig-muted" />
          </div>
        )}

        {items === null && failed && (
          <div role="alert" className="px-8 py-16 text-center">
            <p className="font-semibold">No se pudieron cargar las notificaciones</p>
            <button type="button" onClick={() => void load()} className="mt-2 text-sm font-semibold text-ig-link">
              Reintentar
            </button>
          </div>
        )}

        {items?.length === 0 && (
          <div className="flex flex-col items-center px-8 py-20 text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-ig-text">
              <Bell size={36} strokeWidth={1.5} />
            </span>
            <h2 className="mt-4 text-xl font-bold">Todavía no hay nada</h2>
            <p className="mt-1 text-sm text-ig-muted">
              Cuando a alguien le guste tu foto, la comente, te responda o te etiquete, lo vas a ver acá.
            </p>
          </div>
        )}

        {sections.map(({ title, list }) => (
          <section key={title}>
            <h2 className="px-4 pb-1 pt-4 text-base font-bold">{title}</h2>
            <ul>
              {list.map((n) => {
                const { before, name, after } = notificationText(n)
                return (
                  <li key={n.key}>
                    <Link href={notificationHref(n)} className="flex items-center gap-3 px-4 py-2.5 active:bg-ig-soft">
                      <StoryRing src={n.actorPhoto} size={44} ring={false} />
                      <p className="min-w-0 flex-1 break-words text-sm">
                        <span className="line-clamp-3">
                          {before} <span className="font-semibold">{name}</span> <CoupleBadge id={n.actorId} /> {after}
                        </span>
                        <span className="text-xs text-ig-muted">{formatShortAgo(n.createdAt)}</span>
                      </p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={n.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-11 w-11 shrink-0 rounded-md bg-ig-soft object-cover"
                      />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
