'use client'

import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useDialog } from '@/components/a11y/useDialog'
import PersonPicker from '@/components/tags/PersonPicker'
import TagBubbles from '@/components/tags/TagBubbles'
import { MAX_TAGS, type Tag } from '@/lib/tags'

// Etiquetar personas en una publicacion: se toca la foto donde esta cada una y se la elige de la lista
export default function PhotoTagger({ src, tags, onChange, onClose }: { src: string; tags: Tag[]; onChange: (tags: Tag[]) => void; onClose: () => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null) // donde va la que se esta eligiendo
  const dialogRef = useDialog<HTMLDivElement>(onClose)
  const full = tags.length >= MAX_TAGS

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Etiquetar personas"
      tabIndex={-1}
      className="absolute inset-0 z-30 flex flex-col bg-white font-ig text-ig-text outline-none"
    >
      <header className="flex items-center justify-between border-b border-ig-soft px-4 py-3">
        <span className="min-w-[3rem]" />
        <h2 className="text-base font-semibold">Etiquetar personas</h2>
        <button type="button" onClick={onClose} className="min-w-[3rem] text-right text-sm font-semibold text-ig-link">
          Listo
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="bg-ig-soft">
          <div className="relative mx-auto w-fit overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt="Foto para etiquetar"
              draggable={false}
              onClick={(e) => {
                if (full) return
                const box = e.currentTarget.getBoundingClientRect()
                setAt({ x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)), y: Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) })
              }}
              className="block max-h-[60vh] max-w-full cursor-pointer select-none"
            />
            <TagBubbles tags={tags} removable onTag={(id) => onChange(tags.filter((t) => t.userId !== id))} />
          </div>
        </div>
        <div className="space-y-3 px-6 py-5 text-center text-sm text-ig-muted">
          <p>
            {full
              ? `Podés etiquetar hasta ${MAX_TAGS} personas.`
              : tags.length > 0
                ? 'Tocá la foto para sumar a alguien más, o una etiqueta para quitarla.'
                : 'Tocá la foto donde está cada persona.'}
          </p>
          {!full && (
            <button type="button" onClick={() => setAt({ x: 0.5, y: 0.5 })} className="rounded-lg bg-ig-soft px-4 py-2 font-semibold text-ig-text">
              Elegir de la lista
            </button>
          )}
        </div>
      </div>
      <AnimatePresence>
        {at && (
          <PersonPicker
            key="picker"
            title="¿Quién es?"
            exclude={tags.map((t) => t.userId)}
            onClose={() => setAt(null)}
            onPick={(g) => {
              onChange([...tags, { userId: g.userId, name: g.name, ...at }])
              setAt(null)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
