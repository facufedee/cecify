'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { Camera, ChevronRight, Loader2, Music2, X } from 'lucide-react'
import SongPicker from '@/components/reels/SongPicker'
import CaptionInput from '@/components/tags/CaptionInput'
import PhotoTagger from '@/components/tags/PhotoTagger'
import TagRow from '@/components/tags/TagRow'
import StoryRing from '@/components/wall/StoryRing'
import PhotoEditor from '@/components/photo/PhotoEditor'
import { authFetch } from '@/lib/client-auth'
import { updateScreen } from '@/lib/screen-cache'
import { POST_ASPECTS, uploadPhoto } from '@/lib/client-photo'
import type { PhotoPrompt } from '@/lib/db'
import { songLabel, type SongUse } from '@/lib/media'
import { mentionedIds, type Mention } from '@/lib/mentions'
import { currentPrompt } from '@/lib/prompts'
import { toTagInputs, type Tag } from '@/lib/tags'

export default function NewPostPage() {
  const router = useRouter()
  const [uploaded, setUploaded] = useState<{ url: string; preview: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [caption, setCaption] = useState('')
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [myPhoto, setMyPhoto] = useState('')
  const [prompt, setPrompt] = useState<PhotoPrompt | null>(null) // la consigna que se ofrece
  const [joining, setJoining] = useState(false) // la foto responde a la consigna

  useEffect(() => {
    authFetch('/api/profiles/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setMyPhoto(data?.profile?.mainPhotoUrl ?? ''))
      .catch(() => {})

    // Con ?prompt=<id> (boton "Participar") viene elegida; si no, se ofrece la del momento
    const wanted = new URLSearchParams(window.location.search).get('prompt')
    authFetch('/api/prompts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { prompts: PhotoPrompt[] } | null) => {
        const chosen = data?.prompts.find((p) => p.id === wanted)
        setPrompt(chosen ?? currentPrompt(data?.prompts ?? []))
        setJoining(Boolean(chosen))
      })
      .catch(() => {})
  }, [])

  const [people, setPeople] = useState<Mention[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [tagging, setTagging] = useState(false)
  const [song, setSong] = useState<SongUse | null>(null)
  const [pickingSong, setPickingSong] = useState(false)
  const [editing, setEditing] = useState<File | null>(null) // foto que se esta encuadrando
  const [sourceFile, setSourceFile] = useState<File | null>(null) // la original, para volver a editarla

  // Al elegir una foto se abre el editor; al terminar se sube ya recortada
  const onFile = (file: File) => {
    setError(null)
    setSourceFile(file)
    setEditing(file)
  }

  const onEdited = async (blob: Blob) => {
    setEditing(null)
    setUploading(true)
    try {
      const url = await uploadPhoto(blob)
      setUploaded({ url, preview: URL.createObjectURL(blob) })
      setTags([]) // la foto o el encuadre cambiaron: ya no estan en su lugar
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la foto')
    } finally {
      setUploading(false)
    }
  }

  const share = async () => {
    if (!uploaded || sharing) return
    setSharing(true)
    setError(null)
    try {
      const res = await authFetch('/api/photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoUrl: uploaded.url, caption, promptId: joining ? prompt?.id : undefined, tags: toTagInputs(tags), mentions: mentionedIds(caption, people), song: song ? { id: song.id, start: song.start } : undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'No se pudo publicar')
      // El muro guardado se abre arriba de todo, donde aparece la publicacion nueva
      updateScreen<{ scrollTop: number }>('wall', (wall) => ({ ...wall, scrollTop: 0 }))
      router.replace('/photos')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo publicar')
      setSharing(false)
    }
  }

  return (
    <div className="flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center justify-between border-b border-ig-soft px-4 py-3">
        <button type="button" onClick={() => router.back()} aria-label="Cerrar" className="p-1">
          <X size={26} />
        </button>
        <h1 className="text-base font-semibold">Nueva publicación</h1>
        <button
          type="button"
          onClick={share}
          disabled={!uploaded || uploading || sharing}
          className="min-w-[4.5rem] text-right text-sm font-semibold text-ig-link disabled:opacity-40"
        >
          {sharing ? <Loader2 size={18} className="ml-auto animate-spin" /> : 'Compartir'}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {prompt && (
          <label className="flex items-center gap-3 bg-brand-soft px-4 py-3 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={joining} onChange={(e) => setJoining(e.target.checked)} />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-brand-dark">Participar de la consigna</span>
              <span className="font-semibold">📸 {prompt.text}</span>
            </span>
          </label>
        )}
        <label className="relative block cursor-pointer border-b border-ig-soft bg-ig-soft">
          {uploaded ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={uploaded.preview} alt="Vista previa" className="max-h-[36rem] w-full object-contain" />
          ) : (
            <span className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 text-ig-muted">
              {uploading ? (
                <Loader2 size={36} className="animate-spin" />
              ) : (
                <>
                  <Camera size={48} strokeWidth={1.25} />
                  <span className="rounded-lg bg-ig-link px-4 py-2 text-sm font-semibold text-white">
                    Seleccionar de la galería
                  </span>
                </>
              )}
            </span>
          )}

          {uploaded && uploading && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              <Loader2 size={32} className="animate-spin" />
            </span>
          )}
          {uploaded && !uploading && (
            <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-3.5 py-1.5 text-xs font-semibold text-white">
              Cambiar foto
            </span>
          )}

          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void onFile(file)
            }}
          />
        </label>

        {uploaded && sourceFile && (
          <div className="px-4 pt-3">
            <button
              type="button"
              onClick={() => setEditing(sourceFile)}
              disabled={uploading}
              className="rounded-lg bg-ig-soft px-4 py-1.5 text-sm font-semibold disabled:opacity-50"
            >
              Editar encuadre
            </button>
          </div>
        )}

        {uploaded && <TagRow tags={tags} disabled={uploading} onClick={() => setTagging(true)} />}
        {uploaded && (
          <button
            type="button"
            onClick={() => setPickingSong(true)}
            className="flex w-full items-center gap-3 border-b border-ig-soft px-4 py-3 text-left text-sm active:bg-ig-soft"
          >
            <Music2 size={20} aria-hidden />
            <span className="shrink-0 font-semibold">Agregar música</span>
            <span className="min-w-0 flex-1 truncate text-right text-ig-muted">{song ? songLabel(song) : ''}</span>
            <ChevronRight size={18} aria-hidden className="shrink-0 text-ig-muted" />
          </button>
        )}
        {!uploaded && !uploading && (
          <Link href={`/photos/reels/new${joining && prompt ? `?prompt=${prompt.id}` : ''}`} className="block py-3 text-center text-sm font-semibold text-ig-link">
            Subir un video
          </Link>
        )}

        <div className="flex gap-3 px-4 py-4">
          <StoryRing src={myPhoto} size={36} ring={false} />
          <CaptionInput value={caption} onChange={setCaption} setPeople={setPeople} />
        </div>

        {error && (
          <p role="alert" className="px-4 pb-4 text-center text-sm text-ig-like">
            {error}
          </p>
        )}
      </div>
      {tagging && uploaded && <PhotoTagger src={uploaded.preview} tags={tags} onChange={setTags} onClose={() => setTagging(false)} />}
      <AnimatePresence>
        {pickingSong && <SongPicker key="songs" value={song} onPick={setSong} onClose={() => setPickingSong(false)} />}
      </AnimatePresence>
      {editing && (
        <PhotoEditor
          file={editing}
          title="Encuadrá tu foto"
          aspects={POST_ASPECTS}
          minLongSide={700}
          onCancel={() => setEditing(null)}
          onDone={onEdited}
        />
      )}
    </div>
  )
}
