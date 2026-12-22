'use client'

import { useRef } from 'react'
import { X } from 'lucide-react'
import type { ReelText } from '@/lib/media'

const look = (t: ReelText) => ({
  left: `${t.x * 100}%`,
  top: `${t.y * 100}%`,
  transform: 'translate(-50%, -50%)',
  color: t.color,
  ...(t.box ? { background: t.color === '#000000' ? '#ffffffd9' : '#000000a6' } : { textShadow: t.color === '#000000' ? '0 0 6px #fff' : '0 1px 5px #000c' }),
})
const TEXT = 'absolute w-max max-w-[80%] whitespace-pre-wrap break-words rounded-lg px-2.5 py-1 text-center text-xl font-bold leading-snug'

// Los textos sobre el video. Con `onChange` se arrastran, y se quitan con la X.
export default function TextLayer({ texts, onChange }: { texts: ReelText[]; onChange?: (texts: ReelText[]) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null) // distancia del dedo al centro del texto
  const within = (v: number) => Math.min(0.92, Math.max(0.08, v))

  return (
    <div ref={box} className="pointer-events-none absolute inset-0">
      {texts.map((t, i) =>
        onChange ? (
          <span
            key={i}
            className={`${TEXT} pointer-events-auto cursor-grab touch-none select-none`}
            style={look(t)}
            onPointerDown={(e) => {
              const r = box.current!.getBoundingClientRect()
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { i, dx: e.clientX - (r.left + t.x * r.width), dy: e.clientY - (r.top + t.y * r.height) }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (d?.i !== i) return
              const r = box.current!.getBoundingClientRect()
              const at = { x: within((e.clientX - d.dx - r.left) / r.width), y: within((e.clientY - d.dy - r.top) / r.height) }
              onChange(texts.map((o, j) => (j === i ? { ...o, ...at } : o)))
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {t.text}
            <button
              type="button"
              aria-label={`Quitar el texto ${t.text}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onChange(texts.filter((_, j) => j !== i))}
              className="tap absolute -right-2 -top-2 rounded-full bg-white p-0.5 text-black shadow"
            >
              <X size={14} />
            </button>
          </span>
        ) : (
          <span key={i} className={TEXT} style={look(t)}>
            {t.text}
          </span>
        )
      )}
    </div>
  )
}
