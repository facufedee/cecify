'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import CaptionInput from '@/components/tags/CaptionInput'
import PhotoTagger from '@/components/tags/PhotoTagger'
import TagRow from '@/components/tags/TagRow'
import { authFetch } from '@/lib/client-auth'
import type { WallPhoto } from '@/lib/db'
import { mentionedIds, type Mention } from '@/lib/mentions'
import { toTagInputs } from '@/lib/tags'

// Editar una publicacion propia: el texto y las personas etiquetadas (la foto no cambia)
export default function EditPost({ photo, onClose, onSaved }: { photo: WallPhoto; onClose: () => void; onSaved: (photo: WallPhoto) => void }) {
  const [caption, setCaption] = useState(photo.caption ?? '')
  const [people, setPeople] = useState<Mention[]>(photo.mentions)
  const [tags, setTags] = useState(photo.tags)
  const [tagging, setTagging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useDialog<HTMLDivElement>(onClose)

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await authFetch(`/api/photos/${photo.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption, tags: toTagInputs(tags), mentions: mentionedIds(caption, people) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'No se pudo guardar')
      onSaved(data.photo)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Editar publicación"
      tabIndex={-1}
      className="absolute inset-0 z-40 flex flex-col bg-white font-ig text-ig-text outline-none"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 380, damping: 40 }}
    >
      <header className="flex items-center justify-between border-b border-ig-soft px-4 py-3">
        <button type="button" onClick={onClose} className="min-w-[4.5rem] text-left text-sm">
          Cancelar
        </button>
        <h2 className="text-base font-semibold">Editar</h2>
        <button type="button" onClick={() => void save()} disabled={saving} className="min-w-[4.5rem] text-right text-sm font-semibold text-ig-link disabled:opacity-40">
          {saving ? <Loader2 size={18} className="ml-auto animate-spin" /> : 'Guardar'}
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="flex gap-3 px-4 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.photoUrl} alt="" className="h-20 w-16 shrink-0 rounded-md bg-ig-soft object-cover" />
          <CaptionInput value={caption} onChange={setCaption} setPeople={setPeople} />
        </div>
        <TagRow tags={tags} onClick={() => setTagging(true)} />
        {error && (
          <p role="alert" className="px-4 pt-4 text-center text-sm text-ig-like">
            {error}
          </p>
        )}
      </div>
      {tagging && <PhotoTagger src={photo.photoUrl} tags={tags} onChange={setTags} onClose={() => setTagging(false)} />}
    </motion.div>
  )
}
