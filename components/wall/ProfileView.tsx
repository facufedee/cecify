'use client'

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, Camera, Heart, LayoutGrid, Loader2, LogOut, MessageCircle, MoreHorizontal, Play, SquareUserRound } from 'lucide-react'
import { useStartChat } from '@/components/guests/useStartChat'
import InstallApp from '@/components/app/InstallApp'
import { useMe } from '@/components/app/MeProvider'
import Photo from '@/components/app/Photo'
import StoryViewer from '@/components/stories/StoryViewer'
import ActionSheet from '@/components/wall/ActionSheet'
import { useSafety } from '@/components/safety/useSafety'
import PhotoZoom from '@/components/wall/PhotoZoom'
import PostCard from '@/components/wall/PostCard'
import StoryRing from '@/components/wall/StoryRing'
import { usePostActions } from '@/components/wall/usePostActions'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { BOT } from '@/lib/bot'
import { authFetch, clearToken, getSessionUserId } from '@/lib/client-auth'
import { disablePushQuietly } from '@/lib/push-client'
import { isAdminRole } from '@/lib/roles'
import { readScreen, saveScreen } from '@/lib/screen-cache'
import { disconnectSocket } from '@/lib/socket'
import type { StoryAuthor, WallPhoto } from '@/lib/db'

type Author = { name: string; photo: string; bio: string }
type Saved = { photos: WallPhoto[]; author: Author }

// Perfil con grilla de fotos (estilo Instagram). Sin `userId` muestra el perfil propio.
export default function ProfileView({ userId }: { userId?: string }) {
  const router = useRouter()
  const { me } = useMe()
  // Si ya se vio este perfil, aparece al instante y se actualiza por detras
  const [saved] = useState(() => readScreen<Saved>(`profile:${userId ?? getSessionUserId()}`))
  const [photos, setPhotos] = useState<WallPhoto[]>(saved?.photos ?? [])
  const [author, setAuthor] = useState<Author | null>(saved?.author ?? null)
  const [isMe, setIsMe] = useState(() => Boolean(saved) && (!userId || userId === getSessionUserId()))
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>(saved ? 'ready' : 'loading')
  const [viewing, setViewing] = useState<string | null>(null)
  const [tab, setTab] = useState<'posts' | 'tagged'>('posts')
  const [tagged, setTagged] = useState<WallPhoto[] | null>(null) // donde lo etiquetaron; se pide al abrir la pestaña
  // Las acciones trabajan sobre la lista de la pestaña que se esta viendo
  const setTaggedList = useCallback<Dispatch<SetStateAction<WallPhoto[]>>>(
    (next) => setTagged((prev) => (typeof next === 'function' ? next(prev ?? []) : next)),
    []
  )
  const shown = tab === 'posts' ? photos : (tagged ?? [])
  const actions = usePostActions(shown, tab === 'posts' ? setPhotos : setTaggedList)
  const [menu, setMenu] = useState(false)
  const chat = useStartChat()
  // Historias vigentes de esta persona: sin ellas el avatar va con el borde comun
  const [story, setStory] = useState<StoryAuthor | null>(null)
  const [storyOpen, setStoryOpen] = useState(false)
  const [startStory, setStartStory] = useState<string>() // la que trae la notificacion de una mencion
  const [storyGone, setStoryGone] = useState(false)
  const [taggedFailed, setTaggedFailed] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [avatarMenu, setAvatarMenu] = useState(false) // con historia: elegir entre verla o agrandar la foto
  // Bloquear a esta persona: se vuelve a la pantalla anterior
  const safety = useSafety({ onBlocked: () => router.replace('/photos') })

  useEffect(() => {
    let cancelled = false
    const mine = getSessionUserId()
    const target = userId ?? mine
    if (!target) return

    authFetch(`/api/photos?author=${target}&limit=60`)
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404) return setState('missing')
        if (!res.ok) throw new Error()
        const data = await res.json()
        setPhotos(data.photos)
        setAuthor(data.author)
        setIsMe(target === mine)
        setState('ready')
      })
      .catch(() => !cancelled && setState((s) => (s === 'ready' ? s : 'failed')))
    return () => {
      cancelled = true
    }
  }, [userId])

  useEffect(() => {
    if (state === 'ready' && author) saveScreen<Saved>(`profile:${userId ?? getSessionUserId()}`, { photos, author })
  }, [state, photos, author, userId])

  const loadStory = useCallback(async () => {
    const target = userId ?? getSessionUserId()
    try {
      const res = await authFetch('/api/stories')
      if (!res.ok) return
      const { rings } = (await res.json()) as { rings: StoryAuthor[] }
      const ring = rings.find((r) => r.authorId === target) ?? null
      setStory(ring)

      // ?story=<id>: abrirla una sola vez (se saca de la direccion para que no vuelva a abrirse sola)
      const wanted = new URLSearchParams(window.location.search).get('story')
      if (!wanted) return
      window.history.replaceState(null, '', window.location.pathname)
      if (!ring) {
        setStoryGone(true)
        setTimeout(() => setStoryGone(false), 3500)
        return
      }
      setStartStory(wanted)
      setStoryOpen(true)
    } catch {}
  }, [userId])

  useEffect(() => {
    const first = setTimeout(() => void loadStory(), 0)
    const refresh = () => void loadStory()
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(first)
      window.removeEventListener('focus', refresh)
    }
  }, [loadStory])

  const openTagged = async () => {
    setTab('tagged')
    const target = userId ?? getSessionUserId()
    setTaggedFailed(false)
    try {
      const res = await authFetch(`/api/photos?tagged=${target}&limit=60`)
      if (!res.ok) throw new Error()
      setTagged((await res.json()).photos)
    } catch {
      setTaggedFailed(true)
    }
  }

  // Si se borra la foto que se esta viendo, se cierra el visor
  const viewed = viewing ? shown.find((p) => p.id === viewing) : undefined

  if (state === 'loading') {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-ig-muted" />
      </div>
    )
  }

  if (state !== 'ready' || !author) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center font-ig">
        <p className="font-semibold">
          {state === 'missing' ? 'No encontramos a este invitado' : 'No se pudo cargar el perfil'}
        </p>
        <button type="button" onClick={() => router.push('/photos')} className="text-sm font-semibold text-ig-link">
          Volver al muro
        </button>
      </div>
    )
  }

  const totalLikes = photos.reduce((sum, p) => sum + p.likesCount, 0)

  return (
    <div className="relative flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center gap-3 border-b border-ig-soft px-4 py-3">
        {!isMe && (
          <button type="button" onClick={() => router.back()} aria-label="Volver" className="-ml-1 p-1">
            <ArrowLeft size={24} />
          </button>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1 className="truncate text-base font-bold">{author.name}</h1>
          <CoupleBadge id={userId ?? actions.myId} />
        </div>
        {!isMe && (
          <button type="button" aria-label="Más opciones" onClick={() => setMenu(true)} className="tap relative p-1">
            <MoreHorizontal size={22} />
          </button>
        )}
        {isMe && (
          <button
            type="button"
            aria-label="Cerrar sesión"
            onClick={async () => {
              await disablePushQuietly() // con el token todavia vigente; si el dispositivo se comparte, no recibe avisos de esta cuenta
              disconnectSocket()
              clearToken()
              router.replace('/login')
            }}
            className="p-1"
          >
            <LogOut size={22} />
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <section className="px-4 pb-4 pt-4">
          <div className="flex items-center gap-6">
            <button
              type="button"
              disabled={!story && !author.photo}
              onClick={() => {
                if (!story) setPhotoOpen(true)
                else if (author.photo) setAvatarMenu(true)
                else setStoryOpen(true)
              }}
              aria-label={story ? `Ver la historia o la foto de ${author.name}` : `Agrandar la foto de ${author.name}`}
              className="shrink-0 rounded-full"
            >
              {/* La propia siempre va en color; la de otra persona pasa a gris al verla, igual que en el muro */}
              <StoryRing src={author.photo} size={86} ring={Boolean(story)} seen={!isMe && !story?.hasUnseen} />
            </button>
            <dl className="flex flex-1 justify-around text-center">
              <div className="flex flex-col-reverse">
                <dt className="text-sm">{photos.length === 1 ? 'publicación' : 'publicaciones'}</dt>
                <dd className="text-base font-semibold">{photos.length}</dd>
              </div>
              <div className="flex flex-col-reverse">
                <dt className="text-sm">me gusta</dt>
                <dd className="text-base font-semibold">{totalLikes}</dd>
              </div>
            </dl>
          </div>

          {author.bio && <p className="mt-3 text-sm">{author.bio}</p>}

          {/* Al bot de la fiesta no se le escribe */}
          {!isMe && userId && author.photo !== BOT.avatar && (
            <>
              <button
                type="button"
                onClick={() => void chat.startChat(userId)}
                disabled={chat.starting !== null}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {chat.starting ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />} Enviar mensaje
              </button>
              {chat.error && (
                <p role="alert" className="mt-1 text-center text-xs text-red-600">
                  {chat.error}
                </p>
              )}
            </>
          )}

          {isMe && (
            <div className="mt-4 flex gap-2">
              <Link href="/profile/edit" className="flex-1 rounded-lg bg-ig-soft py-1.5 text-center text-sm font-semibold">
                Editar perfil
              </Link>
              <Link href="/photos/new" className="flex-1 rounded-lg bg-ig-soft py-1.5 text-center text-sm font-semibold">
                Nueva publicación
              </Link>
            </div>
          )}
          {isMe && isAdminRole(me?.role) && (
            <Link href="/admin" className="mt-2 block rounded-lg bg-brand-soft py-1.5 text-center text-sm font-semibold text-brand-dark">
              Panel de administración
            </Link>
          )}
          {isMe && <InstallApp />}
        </section>

        <div className="flex border-t border-ig-border">
          {(
            [
              ['posts', 'Publicaciones', LayoutGrid, () => setTab('posts')],
              ['tagged', isMe ? 'Fotos donde te etiquetaron' : `Fotos donde etiquetaron a ${author.name}`, SquareUserRound, () => void openTagged()],
            ] as const
          ).map(([id, label, Icon, open]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              aria-label={label}
              onClick={open}
              className={`-mt-px flex flex-1 justify-center border-t py-2.5 ${tab === id ? 'border-ig-text' : 'border-transparent text-ig-muted'}`}
            >
              <Icon size={22} />
            </button>
          ))}
        </div>

        {tab === 'tagged' && shown.length === 0 ? (
          <div className="px-8 py-16 text-center text-sm text-ig-muted">
            {taggedFailed ? (
              <p role="alert">No se pudieron cargar las fotos.</p>
            ) : tagged === null ? (
              <Loader2 className="mx-auto animate-spin" />
            ) : (
              <p>{isMe ? 'Cuando te etiqueten en una foto, va a aparecer acá.' : 'Todavía no tiene fotos etiquetadas.'}</p>
            )}
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center px-8 py-16 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-ig-text">
              <Camera size={30} strokeWidth={1.5} />
            </span>
            <h2 className="mt-3 text-lg font-bold">Aún no hay publicaciones</h2>
            {isMe && (
              <Link href="/photos/new" className="mt-2 text-sm font-semibold text-ig-link">
                Comparte tu primera foto
              </Link>
            )}
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-0.5">
            {shown.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setViewing(p.id)}
                  aria-label={`Abrir publicación: ${p.caption ?? 'foto'}`}
                  className="group relative block aspect-square w-full overflow-hidden bg-ig-soft"
                >
                  <Photo width="grid" loading={i < 15 ? 'eager' : 'lazy'} src={p.photoUrl} alt="" className="h-full w-full object-cover" />
                  {p.video && <Play size={18} fill="currentColor" aria-label="Video" className="absolute right-1.5 top-1.5 text-white drop-shadow" />}
                  <span className="absolute inset-0 flex items-center justify-center gap-4 bg-black/35 text-sm font-bold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="flex items-center gap-1">
                      <Heart size={18} fill="currentColor" strokeWidth={0} /> {p.likesCount}
                    </span>
                    <span className="flex items-center gap-1">
                      <MessageCircle size={18} fill="currentColor" strokeWidth={0} /> {p.commentsCount}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {viewed && (
        <div className="absolute inset-0 z-20 flex flex-col bg-white">
          <header className="flex items-center gap-3 border-b border-ig-soft px-4 py-3">
            <button type="button" onClick={() => setViewing(null)} aria-label="Volver" className="-ml-1 p-1">
              <ArrowLeft size={24} />
            </button>
            <h2 className="text-base font-bold">Publicaciones</h2>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PostCard
              photo={viewed}
              onLike={actions.like}
              onOpenComments={actions.openComments}
              onShare={actions.share}
              onOpenMenu={actions.openMenu}
              onOpenAuthor={(id) => {
                setViewing(null)
                if (id !== (userId ?? actions.myId)) actions.openAuthor(id)
              }}
            />
          </div>
        </div>
      )}

      {actions.overlays}
      {safety.overlays}
      <p role="status" className={storyGone ? 'absolute inset-x-6 bottom-6 z-40 rounded-xl bg-ig-text px-4 py-2.5 text-center text-sm text-white shadow-lg' : 'sr-only'}>
        {storyGone ? 'Esta historia ya no está disponible' : ''}
      </p>
      <AnimatePresence>
        {avatarMenu && (
          <ActionSheet
            key="avatar"
            onClose={() => setAvatarMenu(false)}
            actions={[
              {
                label: 'Ver historia',
                onClick: () => {
                  setAvatarMenu(false)
                  setStoryOpen(true)
                },
              },
              {
                label: 'Ver foto de perfil',
                onClick: () => {
                  setAvatarMenu(false)
                  setPhotoOpen(true)
                },
              },
            ]}
          />
        )}
        {photoOpen && (
          <PhotoZoom key="photo" src={author.photo} name={author.name} onClose={() => setPhotoOpen(false)} />
        )}
        {storyOpen && story && (
          <StoryViewer
            key="story"
            queue={[story]}
            myId={actions.myId}
            startId={startStory}
            onClose={() => {
              setStoryOpen(false)
              setStartStory(undefined)
              void loadStory()
            }}
          />
        )}
        {menu && !isMe && (
          <ActionSheet
            key="menu"
            onClose={() => setMenu(false)}
            actions={[
              {
                label: 'Reportar',
                destructive: true,
                onClick: () => {
                  setMenu(false)
                  safety.openReport({ name: author.name, userId: userId, type: 'profile' })
                },
              },
              {
                label: 'Bloquear',
                destructive: true,
                onClick: () => {
                  setMenu(false)
                  safety.openBlock({ name: author.name, userId: userId })
                },
              },
            ]}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
