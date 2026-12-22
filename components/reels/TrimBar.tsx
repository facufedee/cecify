'use client'

import { useRef } from 'react'
import { formatClock, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS } from '@/lib/media'

// La tira de cuadros con las dos manijas del recorte. Tambien se mueven con las flechas del teclado.
export default function TrimBar({
  frames,
  duration,
  start,
  end,
  onChange,
}: {
  frames: string[]
  duration: number
  start: number
  end: number
  onChange: (start: number, end: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)

  // Al llegar al largo maximo, la otra manija la acompaña
  const move = (edge: 'start' | 'end', to: number) => {
    if (edge === 'start') {
      const s = Math.min(Math.max(0, to), Math.max(0, duration - MIN_CLIP_SECONDS))
      onChange(s, Math.min(duration, Math.max(s + MIN_CLIP_SECONDS, Math.min(end, s + MAX_CLIP_SECONDS))))
    } else {
      const e = Math.max(Math.min(duration, to), Math.min(duration, MIN_CLIP_SECONDS))
      onChange(Math.max(0, Math.min(e - MIN_CLIP_SECONDS, Math.max(start, e - MAX_CLIP_SECONDS))), e)
    }
  }

  const handle = (edge: 'start' | 'end') => {
    const value = edge === 'start' ? start : end
    return (
      <span
        role="slider"
        tabIndex={0}
        aria-label={edge === 'start' ? 'Inicio del video' : 'Final del video'}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(value)}
        aria-valuetext={formatClock(value)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -0.5 : e.key === 'ArrowRight' ? 0.5 : 0
          if (step) move(edge, value + step)
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const r = box.current!.getBoundingClientRect()
          move(edge, ((e.clientX - r.left) / r.width) * duration)
        }}
        className="tap absolute inset-y-0 flex w-4 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded bg-white"
        style={{ left: `${(value / duration) * 100}%` }}
      >
        <span className="h-5 w-0.5 rounded bg-black/60" />
      </span>
    )
  }

  return (
    <div className="px-2">
      <div ref={box} className="relative h-14 select-none">
        <div className="flex h-full overflow-hidden rounded-md bg-white/10">
          {frames.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt="" draggable={false} className="h-full min-w-0 flex-1 object-cover" />
          ))}
        </div>
        <span className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/70" style={{ width: `${(start / duration) * 100}%` }} />
        <span className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-black/70" style={{ width: `${(1 - end / duration) * 100}%` }} />
        <span className="pointer-events-none absolute inset-y-0 border-y-2 border-white" style={{ left: `${(start / duration) * 100}%`, right: `${(1 - end / duration) * 100}%` }} />
        {handle('start')}
        {handle('end')}
      </div>
      <p className="mt-2 text-center text-xs text-white/80">
        {formatClock(end - start)} elegidos · hasta {MAX_CLIP_SECONDS} segundos
      </p>
    </div>
  )
}
