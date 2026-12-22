'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { filterCss, songPosition, type ReelVideo, type SongUse } from '@/lib/media'
import { stopSong, syncSong, useSound } from '@/lib/sound'

const onVisibility = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb)
  return () => document.removeEventListener('visibilitychange', cb)
}
export const usePageVisible = () => useSyncExternalStore(onVisibility, () => !document.hidden, () => true)

// Reproduce el tramo elegido en bucle, con su velocidad, filtro y musica. No dibuja textos ni controles.
export default function ReelPlayer({
  video,
  song,
  playing,
  boost = false,
  load = true,
  className = '',
  onProgress,
  onReady,
  onError,
}: {
  video: ReelVideo
  song: SongUse | null
  playing: boolean
  boost?: boolean // al doble, mientras se mantiene apretado
  load?: boolean // false = todavia no bajar nada
  className?: string
  onProgress?: (fraction: number, seconds: number) => void
  onReady?: () => void
  onError?: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const sound = useSound((s) => s.on)
  const visible = usePageVisible()
  const run = playing && visible && load
  const audible = sound && (video.originalSound || !song)
  const rate = video.speed * (boost ? 2 : 1)

  // Lo que mira el bucle de reproduccion sin tener que reiniciarlo en cada cambio
  const now = useRef({ video, song, sound, boost, onProgress })
  useEffect(() => {
    now.current = { video, song, sound, boost, onProgress }
  })

  // Antes que el de reproducir: asi, al arrancar, ya esta en silencio si corresponde
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = !audible
    // Sin permiso para sonar (iPhone), el navegador lo pausa: se sigue en silencio y se ve el icono de sonido apagado
    if (audible && !el.paused) el.play().catch(() => {})
  }, [audible])

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate
  }, [rate, run])

  useEffect(() => {
    const el = ref.current
    if (!el || !run) return
    let frame = 0
    let live = true

    const play = () =>
      el.play().catch((e: unknown) => {
        if (!live || !(e instanceof DOMException) || e.name !== 'NotAllowedError' || el.muted) return
        useSound.setState({ on: false })
        el.muted = true
        el.play().catch(() => {})
      })

    const update = () => {
      const { video: v, song: s, sound: on, boost: fast, onProgress: report } = now.current
      if (el.readyState >= 1) {
        const outside = el.currentTime < v.start - 0.3 || el.currentTime >= v.end - 0.02 || el.ended
        if (outside && !el.seeking) {
          el.currentTime = v.start
          if (el.paused) void play()
        }
        report?.(Math.min(1, Math.max(0, (el.currentTime - v.start) / (v.end - v.start))), el.currentTime)
        // La musica va a velocidad normal aunque el video este acelerado; al doble (apretando) se corta
        if (s && on && !fast && !el.paused && el.readyState >= 3) syncSong(el, s.url, songPosition(s, (el.currentTime - v.start) / v.speed))
        else stopSong(el)
      }
    }
    const tick = () => {
      update()
      frame = requestAnimationFrame(tick)
    }

    void play()
    tick()
    // El navegador puede frenar los cuadros (ahorro de bateria): el bucle y la musica no dependen solo de ellos
    el.addEventListener('timeupdate', update)
    el.addEventListener('ended', update)
    return () => {
      live = false
      cancelAnimationFrame(frame)
      el.removeEventListener('timeupdate', update)
      el.removeEventListener('ended', update)
      el.pause()
      stopSong(el)
    }
  }, [run, video.url])

  return (
    <video
      ref={ref}
      src={load ? video.url : undefined}
      muted
      playsInline
      disablePictureInPicture
      disableRemotePlayback
      preload={playing ? 'auto' : 'metadata'}
      aria-hidden
      tabIndex={-1}
      onLoadedMetadata={(e) => {
        if (e.currentTarget.currentTime < video.start) e.currentTarget.currentTime = video.start
        e.currentTarget.playbackRate = rate // al cargar vuelve a 1
      }}
      onLoadedData={onReady}
      onError={() => load && onError?.()}
      className={className}
      style={{ filter: filterCss(video.filter) }}
    />
  )
}
