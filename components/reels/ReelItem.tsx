'use client'

import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Heart, MessageCircle, MoreHorizontal, Music2, Play, Send, UserRound } from 'lucide-react'
import ReelPlayer from '@/components/reels/ReelPlayer'
import SoundButton from '@/components/reels/SoundButton'
import TextLayer from '@/components/reels/TextLayer'
import CaptionText from '@/components/tags/CaptionText'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import type { WallPhoto } from '@/lib/db'
import { filterCss, songLabel, type SongUse } from '@/lib/media'

const DOUBLE_TAP_MS = 280
const HOLD_MS = 350
const TALL = 0.7 // ancho / alto: los verticales llenan la pantalla, los demas se ven enteros

// Un reel a pantalla completa. Un toque pausa, dos = me gusta, mantener apretado = al doble de velocidad.
export default function ReelItem({
  photo,
  active,
  near,
  onLike,
  onOpenComments,
  onShare,
  onOpenMenu,
  onOpenAuthor,
  onOpenSong,
  onOpenTags,
}: {
  photo: WallPhoto
  active: boolean
  near: boolean // el anterior y el siguiente se van bajando
  onLike: (photo: WallPhoto) => void
  onOpenComments: (photo: WallPhoto) => void
  onShare: (photo: WallPhoto) => void
  onOpenMenu: (photo: WallPhoto) => void
  onOpenAuthor: (authorId: string) => void
  onOpenSong: (song: SongUse) => void
  onOpenTags: (photo: WallPhoto) => void
}) {
  const [paused, setPaused] = useState(false)
  const [boost, setBoost] = useState(false)
  const [burst, setBurst] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [ratio, setRatio] = useState(9 / 16)
  const bar = useRef<HTMLSpanElement>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const held = useRef(false)

  // Al volver a un reel que se habia pausado, arranca de nuevo
  const [wasActive, setWasActive] = useState(active)
  if (wasActive !== active) {
    setWasActive(active)
    setPaused(false)
    setBoost(false)
  }

  const { video, song } = photo
  if (!video) return null
  const tall = ratio < TALL
  const cover = tall ? 'object-cover' : 'object-contain'

  const release = () => {
    clearTimeout(holdTimer.current)
    setBoost(false)
  }
  const onTap = (e: React.MouseEvent) => {
    if (held.current) return // fue mantener apretado, no un toque
    if (e.detail === 0) return setPaused((p) => !p) // con el teclado no hay doble toque
    if (tapTimer.current) {
      clearTimeout(tapTimer.current)
      tapTimer.current = undefined
      setBurst((n) => n + 1)
      setTimeout(() => setBurst(0), 900)
      if (!photo.likedByMe) onLike(photo)
      return
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = undefined
      setPaused((p) => !p)
    }, DOUBLE_TAP_MS)
  }

  const action = 'tap relative flex flex-col items-center gap-1 text-xs font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.7)]'

  return (
    <article className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black text-white" aria-label={`Reel de ${photo.authorName}`}>
      {/* La portada queda detras hasta que el video tiene imagen */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.photoUrl}
        alt={photo.caption ?? `Portada del reel de ${photo.authorName}`}
        loading={near ? 'eager' : 'lazy'}
        draggable={false}
        onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1)}
        style={{ filter: filterCss(video.filter) }}
        className={`absolute inset-0 h-full w-full ${cover} ${ready && active ? 'invisible' : ''}`}
      />
      <ReelPlayer
        video={video}
        song={song}
        load={near && !failed}
        playing={active && !paused}
        boost={boost}
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
        onProgress={(f) => {
          if (bar.current) bar.current.style.transform = `scaleX(${f})`
        }}
        className={`absolute inset-0 h-full w-full ${cover} ${active ? '' : 'invisible'}`}
      />
      <div className={tall ? 'absolute inset-0' : 'absolute inset-x-0 top-1/2 -translate-y-1/2'} style={tall ? undefined : { aspectRatio: ratio }}>
        <TextLayer texts={video.texts} />
      </div>

      <button
        type="button"
        aria-label={paused ? 'Reproducir' : 'Pausar'}
        onClick={onTap}
        onPointerDown={() => {
          held.current = false
          holdTimer.current = setTimeout(() => {
            held.current = true
            setBoost(true)
          }, HOLD_MS)
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(e) => e.preventDefault()}
        className="focus-light absolute inset-0 select-none [-webkit-touch-callout:none]"
      >
        {paused && !failed && (
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 p-5">
            <Play size={36} fill="currentColor" />
          </span>
        )}
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
      {boost && <p className="pointer-events-none absolute inset-x-0 top-20 text-center text-sm font-bold drop-shadow">Velocidad 2x</p>}
      {failed && (
        <p role="alert" className="pointer-events-none absolute inset-x-10 top-1/2 -translate-y-1/2 rounded-xl bg-black/70 px-4 py-3 text-center text-sm">
          Este celular no puede reproducir el video
        </p>
      )}
      <AnimatePresence>
        {burst > 0 && (
          <motion.span
            key={burst}
            className="pointer-events-none absolute inset-0 flex items-center justify-center drop-shadow-lg"
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: [0.3, 1.2, 1], opacity: [0, 1, 1] }}
            exit={{ scale: 1.25, opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <Heart size={110} fill="currentColor" strokeWidth={0} />
          </motion.span>
        )}
      </AnimatePresence>

      <div className="focus-light absolute bottom-5 right-3 flex flex-col items-center gap-5">
        <button type="button" onClick={() => onLike(photo)} aria-label={photo.likedByMe ? 'Quitar me gusta' : 'Me gusta'} aria-pressed={photo.likedByMe} className={action}>
          <Heart size={29} className={photo.likedByMe ? 'text-ig-like' : ''} fill={photo.likedByMe ? 'currentColor' : 'none'} />
          {photo.likesCount}
        </button>
        <button type="button" onClick={() => onOpenComments(photo)} aria-label="Comentar" className={action}>
          <MessageCircle size={29} />
          {photo.commentsCount}
        </button>
        <button type="button" onClick={() => onShare(photo)} aria-label="Compartir" className={action}>
          <Send size={26} />
        </button>
        <button type="button" onClick={() => onOpenMenu(photo)} aria-label="Más opciones" className={action}>
          <MoreHorizontal size={26} />
        </button>
        <SoundButton className="relative" />
      </div>

      <div className="focus-light pointer-events-none absolute bottom-5 left-3 right-16 space-y-2 text-sm [&_button]:pointer-events-auto">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onOpenAuthor(photo.authorId)} className="flex min-w-0 items-center gap-2 font-semibold">
            <StoryRing src={photo.authorPhoto} size={34} ring={false} />
            <span className="truncate">{photo.authorName}</span>
          </button>
          <CoupleBadge id={photo.authorId} />
        </div>
        {photo.caption && (
          <div className={expanded ? 'pointer-events-auto max-h-48 overflow-y-auto' : 'line-clamp-2'}>
            {expanded ? <CaptionText text={photo.caption} mentions={photo.mentions} onOpen={onOpenAuthor} /> : photo.caption}
          </div>
        )}
        {photo.caption && (photo.caption.length > 70 || photo.mentions.length > 0 || photo.caption.includes('\n')) && (
          <button type="button" onClick={() => setExpanded((v) => !v)} className="tap relative text-xs font-semibold text-white/80">
            {expanded ? 'menos' : 'más'}
          </button>
        )}
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <button
            type="button"
            disabled={!song}
            onClick={() => song && onOpenSong(song)}
            className="flex max-w-full items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1"
          >
            <Music2 size={13} aria-hidden className="shrink-0" />
            <span className="truncate">{song ? songLabel(song) : 'Audio original'}</span>
          </button>
          {photo.tags.length > 0 && (
            <button type="button" onClick={() => onOpenTags(photo)} className="flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1">
              <UserRound size={13} aria-hidden />
              {photo.tags.length === 1 ? photo.tags[0].name : `${photo.tags.length} personas`}
            </button>
          )}
        </div>
      </div>

      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-white/25">
        <span ref={bar} className="block h-full origin-left bg-white" style={{ transform: 'scaleX(0)' }} />
      </span>
    </article>
  )
}
