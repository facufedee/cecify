'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Loader2, Music2, Pause, Play, Search, Trash2, Upload } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import { authFetch } from '@/lib/client-auth'
import { audioDuration, uploadMedia } from '@/lib/client-media'
import { formatClock, MAX_SONG_BYTES, mediaType, songPosition, type LibrarySong, type SongUse } from '@/lib/media'
import { holdMedia, setSound, stopSong, syncSong } from '@/lib/sound'

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Draft = { file: File; type: string; duration: number; title: string; artist: string }

// La biblioteca de musica del casamiento: elegir una cancion y desde donde suena, o sumar una propia.
export default function SongPicker({
  value,
  onPick,
  onClose,
}: {
  value: SongUse | null
  onPick: (song: SongUse | null) => void
  onClose: () => void
}) {
  const [songs, setSongs] = useState<LibrarySong[] | null>(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<SongUse | null>(value)
  const [playing, setPlaying] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [progress, setProgress] = useState<number | null>(null) // subiendo
  const [confirming, setConfirming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useDialog<HTMLDivElement>(onClose, { closeOnEscape: progress === null })
  const upload = useRef<AbortController>(undefined)

  useEffect(() => {
    let cancelled = false
    authFetch('/api/songs')
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const list = ((await res.json()) as { songs: LibrarySong[] }).songs
        if (!cancelled) setSongs(list)
      })
      .catch(() => {
        if (cancelled) return
        setSongs([])
        setError('No se pudo cargar la música')
      })
    const release = holdMedia() // que no suene a la vez el video de atras
    return () => {
      cancelled = true
      upload.current?.abort()
      release()
    }
  }, [])

  // Vista previa: desde el punto elegido, en bucle
  const { url, start, duration } = chosen ?? {}
  useEffect(() => {
    if (!playing || url === undefined || start === undefined || duration === undefined) return
    const who = {}
    const from = Date.now()
    const tick = () => syncSong(who, url, songPosition({ start, duration }, ((Date.now() - from) / 1000) % 30))
    tick()
    const timer = setInterval(tick, 500)
    return () => {
      clearInterval(timer)
      stopSong(who)
    }
  }, [playing, url, start, duration])

  const shown = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean)
    return (songs ?? []).filter((s) => words.every((w) => plain(`${s.title} ${s.artist ?? ''}`).includes(w)))
  }, [songs, query])

  const choose = (s: LibrarySong) => {
    setSound(true)
    if (chosen?.id === s.id) return setPlaying((p) => !p)
    setChosen({ id: s.id, title: s.title, artist: s.artist, url: s.url, duration: s.duration, start: 0 })
    setPlaying(true)
  }

  const onFile = async (file: File) => {
    setError(null)
    setPlaying(false)
    const type = mediaType(file.type, file.name)
    if (!type?.startsWith('audio/')) return setError('Elegí un archivo de música (MP3 o M4A)')
    if (file.size > MAX_SONG_BYTES) return setError('La canción pesa más de 20 MB')
    const src = URL.createObjectURL(file)
    try {
      const seconds = await audioDuration(src)
      // Muchos archivos se llaman "Artista - Tema"
      const name = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim()
      const [a, b] = name.split(/\s+-\s+/, 2)
      setDraft({ file, type, duration: seconds, title: (b ?? a).slice(0, 80), artist: b ? a.slice(0, 80) : '' })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir esa canción')
    } finally {
      URL.revokeObjectURL(src)
    }
  }

  const save = async () => {
    if (!draft || progress !== null) return
    setError(null)
    setProgress(0)
    upload.current = new AbortController()
    try {
      const fileUrl = await uploadMedia(draft.file, draft.type, setProgress, upload.current.signal)
      const res = await authFetch('/api/songs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: fileUrl, title: draft.title, artist: draft.artist, duration: draft.duration }),
      })
      const data = (await res.json().catch(() => ({}))) as { song?: LibrarySong; error?: string }
      if (!res.ok || !data.song) throw new Error(data.error ?? 'No se pudo guardar la canción')
      const added = data.song
      setSongs((prev) => [added, ...(prev ?? [])])
      setChosen({ id: added.id, title: added.title, artist: added.artist, url: added.url, duration: added.duration, start: 0 })
      setQuery('')
      setDraft(null)
    } catch (e) {
      if (!upload.current.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudo subir la canción')
    } finally {
      setProgress(null)
    }
  }

  const remove = async (s: LibrarySong) => {
    setConfirming(null)
    try {
      const res = await authFetch(`/api/songs/${s.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setSongs((prev) => prev?.filter((x) => x.id !== s.id) ?? null)
      if (chosen?.id === s.id) setChosen(null)
      if (value?.id === s.id) onPick(null)
    } catch {
      setError('No se pudo borrar la canción')
    }
  }

  const field = 'w-full rounded-xl bg-ig-soft px-3 py-2.5 text-base outline-none placeholder:text-ig-muted'

  return (
    <motion.div
      className="absolute inset-0 z-50 flex flex-col justify-end bg-black/50 font-ig text-ig-text"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => progress === null && onClose()}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Música"
        tabIndex={-1}
        className="flex h-[85%] flex-col rounded-t-2xl bg-white outline-none"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-4 py-3">
          <button type="button" onClick={onClose} disabled={progress !== null} className="min-w-[4rem] text-left text-sm disabled:opacity-40">
            Cancelar
          </button>
          <h2 className="text-base font-semibold">Música</h2>
          <button
            type="button"
            disabled={!chosen || draft !== null}
            onClick={() => {
              onPick(chosen)
              onClose()
            }}
            className="min-w-[4rem] text-right text-sm font-semibold text-ig-link disabled:opacity-40"
          >
            Listo
          </button>
        </header>
        {error && (
          <p role="alert" className="px-4 pb-2 text-center text-sm text-red-600">
            {error}
          </p>
        )}

        {draft ? (
          <div className="space-y-3 px-4">
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={80} aria-label="Nombre de la canción" placeholder="Nombre de la canción" className={field} />
            <input value={draft.artist} onChange={(e) => setDraft({ ...draft, artist: e.target.value })} maxLength={80} aria-label="Artista" placeholder="Artista (opcional)" className={field} />
            <p className="text-xs text-ig-muted">La van a poder usar todos los invitados. Subí solo música que tengas permiso de compartir.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  upload.current?.abort()
                  setDraft(null)
                }}
                className="flex-1 rounded-lg bg-ig-soft py-2.5 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button type="button" onClick={() => void save()} disabled={!draft.title.trim() || progress !== null} className="flex-1 rounded-lg bg-ig-link py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                {progress === null ? 'Subir canción' : `Subiendo ${Math.round(progress * 100)}%`}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex gap-2 px-4 pb-2">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-ig-soft px-3 py-2.5">
                <Search size={17} aria-hidden className="text-ig-muted" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" aria-label="Buscar canciones" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ig-muted" />
              </label>
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-ig-link px-3 text-sm font-semibold text-white focus-within:ring-2 focus-within:ring-ig-link focus-within:ring-offset-2">
                <Upload size={16} aria-hidden /> Subir
                <input
                  type="file"
                  accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav"
                  aria-label="Subir una canción"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void onFile(file)
                  }}
                />
              </label>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {songs === null && (
                <li className="flex justify-center py-8">
                  <Loader2 className="animate-spin text-ig-muted" />
                </li>
              )}
              {songs !== null && shown.length === 0 && (
                <li className="px-8 py-10 text-center text-sm text-ig-muted">
                  {query ? 'No hay canciones con ese nombre.' : 'Todavía no hay música. Subí la primera canción desde tu celular.'}
                </li>
              )}
              {shown.map((s) => {
                const on = chosen?.id === s.id
                const Icon = on && playing ? Pause : on ? Play : Music2
                return (
                  <li key={s.id} className={`flex items-center ${on ? 'bg-brand-soft' : ''}`}>
                    <button type="button" aria-pressed={on} onClick={() => choose(s)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left text-sm">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
                        <Icon size={19} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{s.title}</span>
                        <span className="block truncate text-xs text-ig-muted">
                          {[s.artist, formatClock(s.duration), s.uses > 0 && `${s.uses} ${s.uses === 1 ? 'publicación' : 'publicaciones'}`].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {on && <Check size={19} aria-hidden className="shrink-0 text-brand-dark" />}
                    </button>
                    {s.mine &&
                      (confirming === s.id ? (
                        <button type="button" onClick={() => void remove(s)} className="px-4 py-3 text-sm font-bold text-red-600">
                          Borrar
                        </button>
                      ) : (
                        <button type="button" aria-label={`Borrar ${s.title}`} onClick={() => setConfirming(s.id)} className="px-4 py-3 text-ig-muted">
                          <Trash2 size={17} />
                        </button>
                      ))}
                  </li>
                )
              })}
            </ul>
            {chosen && (
              <div className="border-t border-ig-soft px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-sm">
                <label className="block">
                  <span className="flex justify-between">
                    <span className="font-semibold">Empieza en {formatClock(chosen.start)}</span>
                    <span className="text-ig-muted">{formatClock(chosen.duration)}</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, Math.floor(chosen.duration - 5))}
                    step={1}
                    value={chosen.start}
                    onChange={(e) => setChosen({ ...chosen, start: Number(e.target.value) })}
                    className="mt-2 w-full accent-brand"
                  />
                </label>
                {value && (
                  <button
                    type="button"
                    onClick={() => {
                      onPick(null)
                      onClose()
                    }}
                    className="mt-2 w-full py-1.5 text-center font-semibold text-red-600"
                  >
                    Quitar la música
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  )
}
