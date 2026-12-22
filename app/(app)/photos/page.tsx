'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { Bell, Camera, Clapperboard, Loader2, Plus, SquarePlus } from 'lucide-react'
import { useMe } from '@/components/app/MeProvider'
import PushPrompt from '@/components/app/PushPrompt'
import { usePullToRefresh } from '@/components/app/usePullToRefresh'
import OnlineDot from '@/components/chat/OnlineDot'
import PostCard from '@/components/wall/PostCard'
import PromptBanner from '@/components/wall/PromptBanner'
import ActionSheet from '@/components/wall/ActionSheet'
import StoryRing from '@/components/wall/StoryRing'
import StoryViewer from '@/components/stories/StoryViewer'
import { usePostActions } from '@/components/wall/usePostActions'
import { REALTIME_EVENTS, useRealtime } from '@/components/app/RealtimeProvider'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { coupleFirst, coupleLabelOf } from '@/lib/couple'
import type { PhotoPrompt, StoryAuthor, WallPhoto } from '@/lib/db'
import type { GuestCard } from '@/lib/guest-directory'
import { currentPrompt } from '@/lib/prompts'
import { readScreen, saveScreen, updateScreen } from '@/lib/screen-cache'
import { useWedding } from '@/lib/wedding-client'

const PAGE = 8
const AHEAD = '1500px' // se pide la pagina siguiente unas dos publicaciones antes de llegar al final

// El muro como quedo: al volver de un perfil o de otra pestaña sigue donde estaba. Pasado un rato se mezcla de nuevo.
const KEEP_MS = 5 * 60_000
type SavedWall = {
  photos: WallPhoto[]
  rings: StoryAuthor[]
  prompt: PhotoPrompt | null
  done: boolean
  cursor: string | null
  seed: string | null
  openedAt: string | null
  scrollTop: number
}

// Fuera del componente: un valor al azar no es parte del render
const newSeed = () => Math.random().toString(36).slice(2, 12) || 'muro'

export default function PhotosPage() {
  const router = useRouter()
  const { newNotifications } = useRealtime()
  const myPhoto = useMe().me?.profile?.mainPhotoUrl ?? ''
  const [saved] = useState(() => readScreen<SavedWall>('wall', KEEP_MS))
  const [rings, setRings] = useState<StoryAuthor[]>(saved?.rings ?? [])
  const [guests, setGuests] = useState<GuestCard[]>(() => readScreen<GuestCard[]>('guests') ?? [])
  const [prompt, setPrompt] = useState<PhotoPrompt | null>(saved?.prompt ?? null)
  const [storyQueue, setStoryQueue] = useState<StoryAuthor[] | null>(null)
  const [createMenu, setCreateMenu] = useState(false)
  const [photos, setPhotos] = useState<WallPhoto[]>(saved?.photos ?? [])
  const [loaded, setLoaded] = useState(saved !== null)
  const [done, setDone] = useState(saved?.done ?? false)
  const [failed, setFailed] = useState(false)

  const cursor = useRef<string | null>(saved?.cursor ?? null)
  const seed = useRef<string | null>(saved?.seed ?? null) // el muro sale mezclado, distinto cada vez que se abre o se actualiza
  const openedAt = useRef<string | null>(saved?.openedAt ?? null) // hora del servidor al entrar: lo posterior es nuevo
  const loading = useRef(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const loadMore = useCallback(async () => {
    if (loading.current) return
    loading.current = true
    try {
      seed.current ??= newSeed()
      const qs = new URLSearchParams({ limit: String(PAGE), seed: seed.current })
      if (cursor.current) qs.set('after', cursor.current)
      const res = await authFetch(`/api/photos?${qs}`)
      if (!res.ok) throw new Error()
      const { photos: page, next, now } = (await res.json()) as { photos: WallPhoto[]; next: string | null; now: string }
      openedAt.current ??= now
      setPhotos((prev) => {
        const known = new Set(prev.map((p) => p.id))
        return [...prev, ...page.filter((p) => !known.has(p.id))]
      })
      if (next) cursor.current = next
      if (page.length < PAGE) setDone(true)
      setFailed(false)
    } catch {
      setFailed(true)
      setDone(true)
    } finally {
      loading.current = false
      setLoaded(true)
    }
  }, [])

  // Tirar hacia abajo: muro nuevo, mezclado otra vez. Lo que se ve queda hasta que llega lo nuevo.
  const reshuffle = useCallback(async () => {
    if (loading.current) return
    loading.current = true
    try {
      const fresh = newSeed()
      const res = await authFetch(`/api/photos?${new URLSearchParams({ limit: String(PAGE), seed: fresh })}`)
      if (!res.ok) return
      const { photos: page, next, now } = (await res.json()) as { photos: WallPhoto[]; next: string | null; now: string }
      seed.current = fresh
      cursor.current = next
      openedAt.current = now
      setPhotos(page)
      setDone(page.length < PAGE)
      setFailed(false)
    } catch {
      // sin conexion: queda lo que habia
    } finally {
      loading.current = false
    }
  }, [])

  // Suma arriba lo que se publico desde que se entro y actualiza contadores de lo que ya estaba (al volver a la app,
  // al recibir un like). Lo anterior que todavia no salio no se agrega: va a aparecer en su lugar al bajar.
  const refreshTop = useCallback(async () => {
    try {
      const res = await authFetch(`/api/photos?limit=${PAGE}`)
      if (!res.ok) return
      const { photos: fresh } = (await res.json()) as { photos: WallPhoto[] }
      setPhotos((prev) => {
        const byId = new Map(fresh.map((p) => [p.id, p]))
        const known = new Set(prev.map((p) => p.id))
        const since = openedAt.current
        return [...fresh.filter((p) => !known.has(p.id) && since !== null && p.createdAt > since), ...prev.map((p) => byId.get(p.id) ?? p)]
      })
    } catch {}
  }, [])

  const loadRings = useCallback(async () => {
    const stories = async () => {
      const res = await authFetch('/api/stories')
      if (res.ok) setRings((await res.json()).rings)
    }
    const people = async () => {
      const res = await authFetch('/api/guests')
      if (!res.ok) return
      const { guests: list } = (await res.json()) as { guests: GuestCard[] }
      setGuests(list)
      // Deja lista la pantalla de Invitados
      saveScreen<GuestCard[]>('guests', list.map((g) => ({ ...g, isNew: false })))
    }
    const prompts = async () => {
      const res = await authFetch('/api/prompts')
      if (res.ok) setPrompt(currentPrompt((await res.json()).prompts as PhotoPrompt[]))
    }
    await Promise.allSettled([stories(), people(), prompts()])
  }, [])
  const actions = usePostActions(photos, setPhotos, loadRings)

  useEffect(() => {
    const first = setTimeout(() => {
      if (saved) void refreshTop()
      else void loadMore()
      void loadRings()
    }, 0)

    const refresh = () => {
      void refreshTop()
      void loadRings()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener(REALTIME_EVENTS.photoLike, refresh)
    return () => {
      clearTimeout(first)
      window.removeEventListener('focus', refresh)
      window.removeEventListener(REALTIME_EVENTS.photoLike, refresh)
    }
  }, [saved, loadMore, refreshTop, loadRings])

  const pull = usePullToRefresh(scroller, () => Promise.all([reshuffle(), loadRings()]))

  // Vuelve a la altura donde estaba, antes de que se vea
  useLayoutEffect(() => {
    if (saved && scroller.current) scroller.current.scrollTop = saved.scrollTop
  }, [saved])

  useEffect(() => {
    if (!loaded || failed) return
    saveScreen<SavedWall>('wall', {
      photos,
      rings,
      prompt,
      done,
      cursor: cursor.current,
      seed: seed.current,
      openedAt: openedAt.current,
      scrollTop: scroller.current?.scrollTop ?? 0,
    })
  }, [photos, rings, prompt, done, loaded, failed])

  // Scroll infinito
  useEffect(() => {
    const el = sentinel.current
    if (!el || done || !loaded) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) void loadMore()
      },
      // root: sin esto el margen no cuenta, porque la lista tiene su propio scroll
      { root: scroller.current, rootMargin: `0px 0px ${AHEAD} 0px` }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [done, loaded, loadMore, photos.length])

  // Carrusel: "Tu historia", los invitados con historias vigentes (las no vistas antes) y despues todos los demas,
  // para poder entrar a su perfil (primero los novios y despues los que estan en linea)
  const mine = rings.find((r) => r.authorId === actions.myId)
  const others = rings.filter((r) => r.authorId !== actions.myId)
  const online = new Set(guests.filter((g) => g.online).map((g) => g.userId))
  const withStory = new Set(rings.map((r) => r.authorId))
  const couple = useWedding()?.couple
  const withoutStory = coupleFirst(
    guests.filter((g) => !withStory.has(g.userId)).sort((a, b) => Number(b.online) - Number(a.online)),
    couple
  )
  const tag = (id: string) => {
    const label = coupleLabelOf(couple, id)
    return label ? ` (${label})` : ''
  }

  const openStories = (authorId: string) => {
    const ordered = mine ? [mine, ...others] : others
    const from = ordered.findIndex((r) => r.authorId === authorId)
    if (from >= 0) setStoryQueue(ordered.slice(from))
  }

  return (
    <div className="flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/logo-mark.png" alt="" className="h-7 w-7 object-contain" />
          <h1 className="text-2xl font-bold tracking-tight">Lovify</h1>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/photos/reels" aria-label="Reels" className="tap relative">
            <Clapperboard size={26} strokeWidth={1.75} />
          </Link>
          <Link
            href="/photos/notifications"
            aria-label={newNotifications > 0 ? `Notificaciones, ${newNotifications} nuevas` : 'Notificaciones'}
            className="tap relative"
          >
            <Bell size={27} strokeWidth={1.75} />
            {newNotifications > 0 && (
              <span
                aria-hidden
                className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white"
              >
                {newNotifications > 9 ? '9+' : newNotifications}
              </span>
            )}
          </Link>
          <button type="button" onClick={() => setCreateMenu(true)} aria-label="Crear" className="tap relative">
            <SquarePlus size={28} strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const { scrollTop } = e.currentTarget
          updateScreen<SavedWall>('wall', (wall) => ({ ...wall, scrollTop }))
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {pull}
        {loaded && (
          <ul className="flex gap-4 no-scrollbar overflow-x-auto px-4 pb-3 pt-1">
            <li className="shrink-0">
              <div className="relative flex w-[68px] flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => (mine ? openStories(mine.authorId) : router.push('/stories/new'))}
                  aria-label={mine ? 'Ver tu historia' : 'Crear una historia'}
                >
                  <StoryRing src={myPhoto} size={64} ring={Boolean(mine)} />
                </button>
                <Link
                  href="/stories/new"
                  aria-label="Agregar a tu historia"
                  className="tap absolute right-0 top-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-ig-link text-white"
                >
                  <Plus size={14} strokeWidth={3.5} />
                </Link>
                <span className="w-full truncate text-center text-xs text-ig-muted">Tu historia</span>
              </div>
            </li>
            {others.map((r) => (
              <li key={r.authorId} className="shrink-0">
                <button
                  type="button"
                  onClick={() => openStories(r.authorId)}
                  aria-label={`Ver la historia de ${r.name}${tag(r.authorId)}`}
                  className="flex w-[68px] flex-col items-center gap-1"
                >
                  <span className="relative block">
                    <StoryRing src={r.photo} size={64} seen={!r.hasUnseen} />
                    {online.has(r.authorId) && <OnlineDot size={16} />}
                  </span>
                  <span className={`w-full truncate text-center text-xs ${r.hasUnseen ? '' : 'text-ig-muted'}`}>
                    {r.name}
                  </span>
                  <CoupleBadge id={r.authorId} />
                </button>
              </li>
            ))}
            {withoutStory.map((g) => (
              <li key={g.userId} className="shrink-0">
                <Link
                  href={`/photos/u/${g.userId}`}
                  prefetch={false}
                  aria-label={`Ver el perfil de ${g.name}${tag(g.userId)}`}
                  className="flex w-[68px] flex-col items-center gap-1"
                >
                  <span className="relative block">
                    <StoryRing src={g.photo} size={64} ring={false} lazy />
                    {g.online && <OnlineDot size={16} />}
                  </span>
                  <span className="w-full truncate text-center text-xs">{g.name}</span>
                  <CoupleBadge id={g.userId} />
                </Link>
              </li>
            ))}
          </ul>
        )}

        <PushPrompt />
        {prompt && <PromptBanner prompt={prompt} />}

        {!loaded && (
          <div className="space-y-6 px-3 pt-2" aria-hidden>
            {[0, 1].map((i) => (
              <div key={i} className="animate-pulse">
                <div className="flex items-center gap-2.5 py-2">
                  <span className="h-9 w-9 rounded-full bg-ig-soft" />
                  <span className="h-3 w-28 rounded bg-ig-soft" />
                </div>
                <div className="aspect-[4/5] w-full bg-ig-soft" />
              </div>
            ))}
          </div>
        )}

        {loaded && photos.length === 0 && (
          <div className="flex flex-col items-center px-8 py-20 text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-ig-text">
              <Camera size={36} strokeWidth={1.5} />
            </span>
            <h2 className="mt-4 text-xl font-bold">{failed ? 'No se pudo cargar el muro' : 'Aún no hay publicaciones'}</h2>
            <p className="mt-1 text-sm text-ig-muted">
              {failed ? 'Revisá tu conexión e intentá de nuevo.' : 'Las fotos de la boda van a aparecer acá.'}
            </p>
            <Link href="/photos/new" className="mt-4 text-sm font-semibold text-ig-link">
              Comparte tu primera foto
            </Link>
          </div>
        )}

        {photos.map((photo, index) => (
          <PostCard
            key={photo.id}
            photo={photo}
            priority={index < 2}
            onLike={actions.like}
            onOpenComments={actions.openComments}
            onShare={actions.share}
            onOpenMenu={actions.openMenu}
            onOpenAuthor={actions.openAuthor}
          />
        ))}

        <div ref={sentinel} className="py-6 text-center text-sm text-ig-muted">
          {!done && loaded && <Loader2 className="mx-auto animate-spin" />}
          {done && photos.length > 0 && (
            <>
              <p className="font-semibold text-ig-text">Estás al día</p>
              <p>Has visto todas las publicaciones.</p>
            </>
          )}
        </div>
      </div>

      {actions.overlays}

      <AnimatePresence>
        {createMenu && (
          <ActionSheet
            key="create"
            title="Crear"
            onClose={() => setCreateMenu(false)}
            actions={[
              { label: 'Publicación', onClick: () => router.push('/photos/new') },
              { label: 'Reel (video)', onClick: () => router.push('/photos/reels/new') },
              { label: 'Historia', onClick: () => router.push('/stories/new') },
            ]}
          />
        )}
        {storyQueue && (
          <StoryViewer
            key="stories"
            queue={storyQueue}
            myId={actions.myId}
            onClose={() => {
              setStoryQueue(null)
              void loadRings()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
