'use client'

import { useEffect, useState } from 'react'
import { Send, X } from 'lucide-react'
import { btn, Card, ConfirmDialog, ErrorNote, inputClass } from '@/components/admin/ui'
import { adminJson, errorMessage } from '@/lib/admin-client'
import type { PhotoPrompt } from '@/lib/db/prompts'
import { PARTY_PROMPTS, PROMPT_MAX, PROMPT_MIN } from '@/lib/prompts'

// Consignas de fotos: el bot las publica en el muro y las fotos que responden quedan juntas
export default function PhotoPrompts({ onDone }: { onDone: (message: string) => void }) {
  const [prompts, setPrompts] = useState<PhotoPrompt[]>([])
  const [text, setText] = useState('')
  const [launching, setLaunching] = useState<string | null>(null)
  const [closing, setClosing] = useState<PhotoPrompt | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    adminJson<{ prompts: PhotoPrompt[] }>('/api/prompts')
      .then((d) => setPrompts(d.prompts))
      .catch((e) => setError(errorMessage(e)))
  }, [])

  const clean = text.trim()

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="text-base font-semibold">Consignas de fotos</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Lovi la publica en el muro y los invitados suben la suya con «Participar». El bot lanza algunas solo; en la fiesta, lanzá las tuyas.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (clean.length >= PROMPT_MIN) setLaunching(clean)
        }}
        className="space-y-3"
      >
        <div role="group" aria-label="Ideas" className="flex flex-wrap gap-2">
          {PARTY_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={text === p}
              onClick={() => setText(p)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${text === p ? 'bg-brand text-white' : 'bg-brand-soft text-brand-dark'}`}
            >
              {p}
            </button>
          ))}
        </div>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Consigna</span>
          <input
            className={inputClass}
            value={text}
            maxLength={PROMPT_MAX}
            placeholder="Elegí una idea o escribí la tuya"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button type="submit" className={btn.primary} disabled={clean.length < PROMPT_MIN}>
          <Send size={15} /> Lanzar consigna
        </button>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}

      {prompts.length > 0 && (
        <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
          {prompts.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{p.text}</span>
                <span className="text-xs text-neutral-500">{p.photos === 1 ? '1 foto' : `${p.photos} fotos`}</span>
              </span>
              <button type="button" aria-label={`Cerrar la consigna ${p.text}`} onClick={() => setClosing(p)} className="p-1.5 text-neutral-500">
                <X size={17} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {launching && (
        <ConfirmDialog
          title="Lanzar consigna"
          message={`Lovi publica «${launching}» en el muro. La ven todos los invitados.`}
          confirmLabel="Lanzar"
          onClose={() => setLaunching(null)}
          onConfirm={async () => {
            setPrompts((await adminJson<{ prompts: PhotoPrompt[] }>('/api/admin/prompts', { method: 'POST', json: { text: launching } })).prompts)
            setText('')
            onDone('Consigna publicada')
          }}
        />
      )}
      {closing && (
        <ConfirmDialog
          title="Cerrar consigna"
          message={`«${closing.text}» deja de aparecer. Las fotos que ya subieron quedan en el muro, sin agrupar.`}
          confirmLabel="Cerrar consigna"
          onClose={() => setClosing(null)}
          onConfirm={async () => {
            await adminJson(`/api/admin/prompts/${closing.id}`, { method: 'DELETE' })
            setPrompts((prev) => prev.filter((p) => p.id !== closing.id))
            onDone('Consigna cerrada')
          }}
        />
      )}
    </Card>
  )
}
