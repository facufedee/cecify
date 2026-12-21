'use client'

import { useEffect, useState } from 'react'
import { ImagePlus, Loader2, Send, X } from 'lucide-react'
import { btn, Card, ConfirmDialog, ErrorNote, inputClass, Spinner } from '@/components/admin/ui'
import PhotoEditor from '@/components/photo/PhotoEditor'
import { adminJson, errorMessage } from '@/lib/admin-client'
import { PARTY_ASPECTS, uploadPhoto } from '@/lib/client-photo'
import type { BotPhoto, Party } from '@/lib/db/bot'
import { toLocalInput } from '@/lib/format'

type Data = { party: Party; photos: BotPhoto[] }

const pretty = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })

// Cuando y donde es la fiesta, y el bot que lo cuenta en el muro
export default function PartyBot({ onDone }: { onDone: (message: string) => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [eventAt, setEventAt] = useState('')
  const [venue, setVenue] = useState('')
  const [address, setAddress] = useState('')
  const [bot, setBot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [editing, setEditing] = useState<File | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = (d: Data) => {
    setData(d)
    setEventAt(d.party.eventAt ? toLocalInput(new Date(d.party.eventAt)) : '')
    setVenue(d.party.venue)
    setAddress(d.party.address)
    setBot(d.party.botEnabled)
  }

  useEffect(() => {
    adminJson<Data>('/api/admin/party')
      .then(load)
      .catch((e) => setError(errorMessage(e)))
  }, [])

  if (!data) return <Card className="flex justify-center p-6">{error ? <ErrorNote>{error}</ErrorNote> : <Spinner />}</Card>

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      load(
        await adminJson<Data>('/api/admin/party', {
          method: 'PUT',
          json: { eventAt: eventAt ? new Date(eventAt).toISOString() : null, venue, address, botEnabled: bot && Boolean(eventAt) },
        })
      )
      onDone('Datos de la fiesta guardados')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const addPhoto = async (blob: Blob) => {
    setEditing(null)
    setUploading(true)
    setError(null)
    try {
      const { photo } = await adminJson<{ photo: BotPhoto }>('/api/admin/party/photos', {
        method: 'POST',
        json: { photoUrl: await uploadPhoto(blob, 'novios.jpg') },
      })
      setData((d) => d && { ...d, photos: [...d.photos, photo] })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  const removePhoto = async (id: string) => {
    setError(null)
    try {
      await adminJson(`/api/admin/party/photos/${id}`, { method: 'DELETE' })
      setData((d) => d && { ...d, photos: d.photos.filter((p) => p.id !== id) })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <Card className="p-4">
        <form onSubmit={save} className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">La fiesta</h2>
            <p className="mt-1 text-sm text-neutral-600">Cuándo y dónde es. El bot usa estos datos para sus publicaciones.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium">Fecha y hora</span>
              <input type="datetime-local" className={inputClass} value={eventAt} onChange={(e) => setEventAt(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Lugar</span>
              <input className={inputClass} value={venue} maxLength={100} placeholder="Nombre del salón" onChange={(e) => setVenue(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Dirección</span>
              <input className={inputClass} value={address} maxLength={160} placeholder="Calle, número y localidad" onChange={(e) => setAddress(e.target.value)} />
            </label>
          </div>
          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-brand"
              checked={bot && Boolean(eventAt)}
              disabled={!eventAt}
              onChange={(e) => setBot(e.target.checked)}
            />
            <span>
              <span className="block font-medium">Bot de la fiesta</span>
              <span className="text-neutral-600">
                {eventAt
                  ? 'Publica solo en el muro cada dos o tres días: cuánto falta, dónde es, preguntas y fotos de los novios.'
                  : 'Poné la fecha para poder prenderlo.'}
              </span>
            </span>
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="submit" className={btn.primary} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Guardar
          </button>
        </form>
      </Card>

      <Card className="space-y-4 p-4">
        <div>
          <h2 className="text-base font-semibold">Fotos de los novios para el bot</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Las publica de a una, enmarcadas y con un pie de foto en broma. Cuanto más graciosas, mejor. Sin fotos, el bot publica solo carteles.
          </p>
        </div>
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {data.photos.map((p, i) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Foto ${i + 1} de los novios`} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                aria-label={`Quitar la foto ${i + 1}`}
                onClick={() => void removePhoto(p.id)}
                className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X size={15} />
              </button>
            </li>
          ))}
          <li>
            <label className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-600 focus-within:border-brand">
              {uploading ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} aria-hidden />}
              {uploading ? 'Subiendo…' : 'Agregar'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) setEditing(file)
                }}
              />
            </label>
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btn.secondary} disabled={!data.party.eventAt} onClick={() => setConfirming(true)}>
            <Send size={15} /> Publicar ahora
          </button>
          <span className="text-xs text-neutral-500">
            {data.party.lastPostAt ? `Última publicación: ${pretty(data.party.lastPostAt)}` : 'Todavía no publicó nada'}
          </span>
        </div>
      </Card>

      {confirming && (
        <ConfirmDialog
          title="Publicar ahora"
          message="El bot sube al muro su próxima publicación. La ven todos los invitados."
          confirmLabel="Publicar"
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await adminJson('/api/admin/party/publish', { method: 'POST' })
            setData((d) => d && { ...d, party: { ...d.party, lastPostAt: new Date().toISOString() } })
            onDone('Publicado en el muro')
          }}
        />
      )}
      {editing && (
        <PhotoEditor
          file={editing}
          title="Foto de los novios"
          aspects={PARTY_ASPECTS}
          minLongSide={800}
          onCancel={() => setEditing(null)}
          onDone={addPhoto}
        />
      )}
    </>
  )
}
