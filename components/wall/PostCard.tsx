'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Heart, MessageCircle, MoreHorizontal, Music2, Send, UserRound } from 'lucide-react'
import Photo from '@/components/app/Photo'
import CaptionText from '@/components/tags/CaptionText'
import ReelPlayer from '@/components/reels/ReelPlayer'
import SoundButton from '@/components/reels/SoundButton'
import TextLayer from '@/components/reels/TextLayer'
import { useOnScreen } from '@/components/reels/useOnScreen'
import { usePhotoSong } from '@/components/reels/usePhotoSong'
import TagBubbles from '@/components/tags/TagBubbles'
import StoryRing from '@/components/wall/StoryRing'
import { usePinchZoom } from '@/components/wall/usePinchZoom'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { formatShortAgo } from '@/lib/format'
import type { WallPhoto } from '@/lib/db'
import { filterCss, songLabel } from '@/lib/media'

type Props = {
  photo: WallPhoto
  priority?: boolean
  hidePrompt?: boolean // dentro de la pagina de la consigna no hace falta repetirla
  onLike: (photo: WallPhoto) => void
  onOpenComments: (photo: WallPhoto) => void
  onShare: (photo: WallPhoto) => void
  onOpenMenu: (photo: WallPhoto) => void
  onOpenAuthor: (authorId: string) => void
}

const DOUBLE_TAP_MS = 300
const CAPTION_CLAMP = 90
const MAX_HEIGHT = '36rem' // el mismo max-h-[36rem] de la foto

// Proporcion de las fotos ya vistas: al volver al muro cada una reserva su lugar y el scroll no salta
const ratios = new Map<string, number>()

export default function PostCard({ photo, priority = false, hidePrompt = false, onLike, onOpenComments, onShare, onOpenMenu, onOpenAuthor }: Props) {
  const [burst, setBurst] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [ratio, setRatio] = useState(() => ratios.get(photo.photoUrl) ?? 1) // ancho / alto de la foto
  const [showTags, setShowTags] = useState(false)
  const [error, setError] = useState(false)
  const lastTap = useRef(0)
  const photoBox = useRef<HTMLDivElement>(null)
  usePinchZoom(photoBox)
  const router = useRouter()
  const { video, song } = photo
  const active = useOnScreen(photoBox, photo.id, Boolean(video || song))
  usePhotoSong(video ? null : song, active)
  const [videoFailed, setVideoFailed] = useState(false)
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Un toque muestra u oculta las etiquetas; dos = me gusta (no lo quita si ya estaba) y las etiquetas quedan como estaban
  // En un video, un toque lo abre en pantalla completa: se espera por si llega el segundo
  const onPhotoTap = () => {
    if (!video) setShowTags((v) => !v)
    clearTimeout(openTimer.current)
    const now = Date.now()
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0
      setBurst((n) => n + 1)
      setTimeout(() => setBurst(0), 900)
      if (!photo.likedByMe) onLike(photo)
    } else {
      lastTap.current = now
      if (video) openTimer.current = setTimeout(() => router.push(`/photos/reels?start=${photo.id}`), DOUBLE_TAP_MS)
    }
  }

  const long = (photo.caption?.length ?? 0) > CAPTION_CLAMP

  return (
    <article className="pb-4 font-ig text-ig-text">
      <header className="flex items-center gap-2.5 px-3 py-2.5">
        <button type="button" onClick={() => onOpenAuthor(photo.authorId)} aria-label={`Ver perfil de ${photo.authorName}`} className="tap relative">
          <StoryRing src={photo.authorPhoto} size={34} ring={false} />
        </button>
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <button
            type="button"
            onClick={() => onOpenAuthor(photo.authorId)}
            className="truncate text-sm font-semibold"
          >
            {photo.authorName}
          </button>
          <CoupleBadge id={photo.authorId} className="self-center" />
          <span className="shrink-0 text-sm text-ig-muted">• {formatShortAgo(photo.createdAt)}</span>
        </div>
        <button type="button" onClick={() => onOpenMenu(photo)} aria-label="Más opciones" className="tap relative p-1">
          <MoreHorizontal size={22} />
        </button>
      </header>

      <div ref={photoBox} className="relative select-none overflow-hidden border-y border-ig-soft bg-ig-soft" onClick={onPhotoTap}>
        {!loaded && !error && (
          <div
            className="flex max-h-[36rem] w-full items-center justify-center bg-neutral-100"
            style={{ aspectRatio: ratios.get(photo.photoUrl) ?? 4 / 5 }}
          >
            <span className="h-7 w-7 animate-pulse rounded-full bg-neutral-200" />
          </div>
        )}
        {error ? (
          <div className="flex aspect-[4/5] max-h-[36rem] w-full flex-col items-center justify-center bg-neutral-100 p-6 text-center text-neutral-500">
            <p className="text-sm">No se pudo cargar la foto</p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setError(false)
                setLoaded(false)
              }}
              className="mt-2 text-xs font-semibold text-ig-link"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <Photo
            src={photo.photoUrl}
            width="full"
            alt={photo.caption ?? `Foto de ${photo.authorName}`}
            draggable={false}
            // Se bajan todas las de la pagina: con `lazy`, dentro de una lista con scroll recien empezaban al asomar
            loading="eager"
            fetchPriority={priority ? 'high' : 'low'}
            onLoad={(e) => {
              const size = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1
              ratios.set(photo.photoUrl, size)
              setRatio(size)
              setLoaded(true)
            }}
            style={video ? { filter: filterCss(video.filter) } : undefined}
            onError={() => setError(true)}
            className={`max-h-[36rem] w-full object-contain transition-opacity duration-300 ${
              loaded ? 'opacity-100' : 'absolute inset-0 h-full w-full opacity-0'
            }`}
          />
        )}
        {video && loaded && !error && !videoFailed && (
          <>
            {active && (
              <ReelPlayer video={video} song={song} playing onError={() => setVideoFailed(true)} className="absolute inset-0 h-full w-full object-contain" />
            )}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2" style={{ width: `min(100%, calc(${MAX_HEIGHT} * ${ratio}))` }}>
              <TextLayer texts={video.texts} />
            </div>
            <button type="button" className="sr-only" onClick={(e) => { e.stopPropagation(); router.push(`/photos/reels?start=${photo.id}`) }}>
              Ver el reel de {photo.authorName}
            </button>
          </>
        )}
        {videoFailed && (
          <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-xl bg-black/70 px-4 py-2.5 text-center text-sm text-white">
            Este celular no puede reproducir el video
          </p>
        )}
        {(video || song) && loaded && !error && <SoundButton className="absolute bottom-3 right-3" />}
        {loaded && !error && photo.tags.length > 0 && (
          <>
            {showTags && (
              // Del tamaño de la foto, que si es muy alta no ocupa todo el ancho
              <div className="absolute inset-y-0 left-1/2 -translate-x-1/2" style={{ width: `min(100%, calc(${MAX_HEIGHT} * ${ratio}))` }}>
                <TagBubbles tags={photo.tags} onTag={onOpenAuthor} />
              </div>
            )}
            <button
              type="button"
              aria-label={showTags ? 'Ocultar personas etiquetadas' : 'Ver personas etiquetadas'}
              aria-pressed={showTags}
              onClick={(e) => {
                e.stopPropagation()
                setShowTags((v) => !v)
              }}
              className="tap absolute bottom-3 left-3 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white"
            >
              <UserRound size={15} fill="currentColor" />
            </button>
          </>
        )}
        <AnimatePresence>
          {burst > 0 && (
            <motion.span
              key={burst}
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-white drop-shadow-lg"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: [0.3, 1.2, 1], opacity: [0, 1, 1] }}
              exit={{ scale: 1.25, opacity: 0 }}
              transition={{ duration: 0.4 }}
            >
              <Heart size={96} fill="currentColor" strokeWidth={0} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-4 px-3 pt-2.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.8 }}
          onClick={() => onLike(photo)}
          aria-label={photo.likedByMe ? 'Quitar me gusta' : 'Me gusta'}
          aria-pressed={photo.likedByMe}
          className="tap relative"
        >
          <Heart
            size={26}
            strokeWidth={photo.likedByMe ? 0 : 2}
            className={photo.likedByMe ? 'text-ig-like' : 'text-ig-text'}
            fill={photo.likedByMe ? 'currentColor' : 'none'}
          />
        </motion.button>
        <button type="button" onClick={() => onOpenComments(photo)} aria-label="Comentar" className="tap relative">
          <MessageCircle size={26} />
        </button>
        <button type="button" onClick={() => onShare(photo)} aria-label="Compartir" className="tap relative">
          <Send size={24} />
        </button>
      </div>

      <div className="space-y-1 px-3 pt-2 text-sm">
        {song && (
          <p className="flex items-center gap-1.5 text-xs text-ig-muted">
            <Music2 size={13} aria-hidden className="shrink-0" />
            <span className="truncate">{songLabel(song)}</span>
          </p>
        )}
        {photo.prompt && !hidePrompt && (
          <Link
            href={`/photos/c/${photo.prompt.id}`}
            className="mb-1 inline-block max-w-full truncate rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark"
          >
            📸 {photo.prompt.text}
          </Link>
        )}
        {photo.likesCount > 0 && <p className="font-semibold">{photo.likesCount} Me gusta</p>}

        {photo.caption && (
          <p className={expanded || !long ? '' : 'line-clamp-2'}>
            <button type="button" onClick={() => onOpenAuthor(photo.authorId)} className="mr-1.5 font-semibold">
              {photo.authorName}
            </button>
            <CoupleBadge id={photo.authorId} compact className="mr-1.5" />
            <CaptionText text={photo.caption} mentions={photo.mentions} onOpen={onOpenAuthor} />
            {long && !expanded && (
              <button type="button" onClick={() => setExpanded(true)} className="ml-1 text-ig-muted">
                más
              </button>
            )}
          </p>
        )}

        <button type="button" onClick={() => onOpenComments(photo)} className="block text-ig-muted">
          {photo.commentsCount === 0
            ? 'Agrega un comentario...'
            : photo.commentsCount === 1
              ? 'Ver 1 comentario'
              : `Ver los ${photo.commentsCount} comentarios`}
        </button>
      </div>
    </article>
  )
}
