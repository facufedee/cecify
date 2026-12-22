'use client'

import { useRef } from 'react'
import { X } from 'lucide-react'
import { clampMention, type Tag } from '@/lib/tags'

const STICKER = 'pointer-events-auto absolute flex max-w-[70%] items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-ig-link shadow-lg'
const place = (t: Tag) => ({ left: `${t.x * 100}%`, top: `${t.y * 100}%`, transform: `translate(${-t.x * 100}%, -50%)` })

// Las menciones sobre una historia: tocarlas lleva al perfil
export function MentionStickers({ mentions, onOpen }: { mentions: Tag[]; onOpen: (userId: string) => void }) {
  const stop = (e: React.PointerEvent) => e.stopPropagation() // que tocarlas no cambie de historia
  return (
    <div className="pointer-events-none absolute inset-0">
      {mentions.map((t) => (
        <button
          key={t.userId}
          type="button"
          aria-label={`Ver perfil de ${t.name}`}
          onPointerDown={stop}
          onPointerUp={stop}
          onClick={() => onOpen(t.userId)}
          className={STICKER}
          style={place(t)}
        >
          <span className="truncate">@{t.name}</span>
        </button>
      ))}
    </div>
  )
}

// Al crear la historia: se arrastran para ubicarlas y se quitan con la X
export function MentionEditor({ mentions, onChange }: { mentions: Tag[]; onChange: (mentions: Tag[]) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null) // distancia del dedo al punto donde esta

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-10">
      {mentions.map((t) => (
        <span
          key={t.userId}
          className={`${STICKER} cursor-grab touch-none select-none`}
          style={place(t)}
          onPointerDown={(e) => {
            const r = box.current!.getBoundingClientRect()
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { id: t.userId, dx: e.clientX - (r.left + t.x * r.width), dy: e.clientY - (r.top + t.y * r.height) }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d?.id !== t.userId) return
            const r = box.current!.getBoundingClientRect()
            const at = clampMention((e.clientX - d.dx - r.left) / r.width, (e.clientY - d.dy - r.top) / r.height)
            onChange(mentions.map((m) => (m.userId === t.userId ? { ...m, ...at } : m)))
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <span className="truncate">@{t.name}</span>
          <button
            type="button"
            aria-label={`Quitar la mención de ${t.name}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onChange(mentions.filter((m) => m.userId !== t.userId))}
            className="-mr-1.5 shrink-0 p-1 text-ig-muted"
          >
            <X size={15} />
          </button>
        </span>
      ))}
    </div>
  )
}
