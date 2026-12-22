'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, Clapperboard, Gauge, ImageIcon, Loader2, Music2, Scissors, Sparkles, Type, Volume2, VolumeX, X } from 'lucide-react'
import ReelPlayer from '@/components/reels/ReelPlayer'
import SongPicker from '@/components/reels/SongPicker'
import SoundButton from '@/components/reels/SoundButton'
import TextLayer from '@/components/reels/TextLayer'
import TrimBar from '@/components/reels/TrimBar'
import CaptionInput from '@/components/tags/CaptionInput'
import PhotoTagger from '@/components/tags/PhotoTagger'
import TagRow from '@/components/tags/TagRow'
import ActionSheet from '@/components/wall/ActionSheet'
import { authFetch } from '@/lib/client-auth'
import { grabFrame, openVideo, prepareVideo, toJpeg, type OpenVideo, type PreparedVideo, type PrepareStep } from '@/lib/client-media'
import { uploadPhoto } from '@/lib/client-photo'
import type { PhotoPrompt } from '@/lib/db'
import { FILTERS, filterCss, MAX_CLIP_SECONDS, MAX_TEXTS, songLabel, SPEEDS, TEXT_COLORS, TEXT_MAX, type Clip, type LibrarySong, type SongUse } from '@/lib/media'
import { mentionedIds, type Mention } from '@/lib/mentions'
import { currentPrompt } from '@/lib/prompts'
import { setSound } from '@/lib/sound'
import { toTagInputs, type Tag } from '@/lib/tags'

type Source = { file: File; src: string; video: OpenVideo }
type Tool = 'trim' | 'cover' | 'text' | 'filter' | 'speed'
const FRAMES = 8

const TOOLS = [
  { id: 'trim', label: 'Recortar', Icon: Scissors },
  { id: 'cover', label: 'Portada', Icon: ImageIcon },
  { id: 'text', label: 'Texto', Icon: Type },
  { id: 'filter', label: 'Filtros', Icon: Sparkles },
  { id: 'speed', label: 'Velocidad', Icon: Gauge },
] as const

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

// Crear un reel: elegir el video, editarlo y publicarlo. La edicion no toca el archivo: se guarda como datos.
export default function NewReelPage() {
  const router = useRouter()
  const [source, setSource] = useState<Source | null>(null)
  const [opening, setOpening] = useState(false)
  const [step, setStep] = useState<'edit' | 'details'>('edit')
  const [tool, setTool] = useState<Tool>('trim')
  const [clip, setClip] = useState<Clip | null>(null)
  const [song, setSong] = useState<SongUse | null>(null)
  const [picking, setPicking] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [frames, setFrames] = useState<string[]>([])
  const [coverAt, setCoverAt] = useState<number | null>(null) // null = el primer cuadro del recorte
  const [cover, setCover] = useState<{ at: number; url: string; blob: Blob } | null>(null)
  const [text, setText] = useState('')
  const [color, setColor] = useState<string>(TEXT_COLORS[0])
  const [boxed, setBoxed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [caption, setCaption] = useState('')
  const [people, setPeople] = useState<Mention[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [tagging, setTagging] = useState(false)
  const [prompt, setPrompt] = useState<PhotoPrompt | null>(null)
  const [joining, setJoining] = useState(false)
  const [progress, setProgress] = useState<PrepareStep | null>(null)
  const [prepared, setPrepared] = useState<(PreparedVideo & { key: string }) | null>(null)
  const [publishing, setPublishing] = useState(false)
  const job = useRef<AbortController>(undefined)
  const queue = useRef<Promise<unknown>>(Promise.resolve()) // los cuadros se sacan de a uno: comparten el video

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const [wantedSong, wantedPrompt] = [params.get('song'), params.get('prompt')]
    if (wantedSong) {
      authFetch('/api/songs')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { songs: LibrarySong[] } | null) => {
          const s = data?.songs.find((x) => x.id === wantedSong)
          if (s) setSong({ id: s.id, title: s.title, artist: s.artist, url: s.url, duration: s.duration, start: 0 })
        })
        .catch(() => {})
    }
    authFetch('/api/prompts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { prompts: PhotoPrompt[] } | null) => {
        const chosen = data?.prompts.find((p) => p.id === wantedPrompt)
        setPrompt(chosen ?? currentPrompt(data?.prompts ?? []))
        setJoining(Boolean(chosen))
      })
      .catch(() => {})
    return () => job.current?.abort()
  }, [])

  useEffect(() => () => void (source && URL.revokeObjectURL(source.src)), [source])
  useEffect(() => () => void (cover && URL.revokeObjectURL(cover.url)), [cover])

  const grab = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(task, task)
    queue.current = next.catch(() => {})
    return next
  }, [])

  const onFile = async (file: File) => {
    setError(null)
    setOpening(true)
    const src = URL.createObjectURL(file)
    try {
      const video = await openVideo(src)
      job.current?.abort()
      setPrepared(null)
      setFrames([])
      setCover(null)
      setCoverAt(null)
      setTags([])
      setSource({ file, src, video })
      setClip({ start: 0, end: Math.min(video.duration, MAX_CLIP_SECONDS), speed: 1, filter: 'none', texts: [], originalSound: true })
      setTool('trim')
      setStep('edit')
    } catch (e) {
      URL.revokeObjectURL(src)
      setError(message(e, 'No se pudo abrir el video'))
    } finally {
      setOpening(false)
    }
  }

  // La tira de cuadros del recorte
  useEffect(() => {
    if (!source) return
    let cancelled = false
    void (async () => {
      for (let i = 0; i < FRAMES && !cancelled; i++) {
        try {
          const canvas = await grab(() => grabFrame(source.video, ((i + 0.5) / FRAMES) * source.video.duration, 160))
          if (!cancelled) setFrames((prev) => [...prev, canvas.toDataURL('image/jpeg', 0.6)])
        } catch {
          return // sin tira se puede recortar igual
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [source, grab])

  const coverTime = clip ? Math.min(clip.end, Math.max(clip.start, coverAt ?? clip.start)) : 0
  const makeCover = useCallback(
    async (at: number) => {
      const blob = await grab(async () => toJpeg(await grabFrame(source!.video, at, 1440)))
      const made = { at, url: URL.createObjectURL(blob), blob }
      setCover(made)
      return made
    },
    [grab, source]
  )

  // Mientras se elige la portada, se la va mostrando
  const choosingCover = tool === 'cover' && step === 'edit' && source !== null
  useEffect(() => {
    if (!choosingCover) return
    const timer = setTimeout(() => void makeCover(coverTime).catch(() => {}), 150)
    return () => clearTimeout(timer)
  }, [choosingCover, coverTime, makeCover])

  const key = source && clip ? `${source.src}|${clip.start}|${clip.end}` : ''

  // Se llama desde el toque de "Siguiente" o "Reintentar": achicar el video necesita uno
  const prepare = () => {
    if (!source || !clip || prepared?.key === key) return
    job.current?.abort()
    const ctrl = new AbortController()
    job.current = ctrl
    setError(null)
    setPrepared(null)
    setProgress({ step: 'upload', fraction: 0 })
    prepareVideo(source.file, source.src, clip.start, clip.end, (s) => !ctrl.signal.aborted && setProgress(s), ctrl.signal)
      .then((done) => !ctrl.signal.aborted && setPrepared({ ...done, key }))
      .catch((e) => !ctrl.signal.aborted && setError(message(e, 'No se pudo subir el video')))
      .finally(() => !ctrl.signal.aborted && setProgress(null))
  }

  const next = () => {
    setStep('details')
    prepare()
    if (cover?.at !== coverTime) void makeCover(coverTime).catch((e) => setError(message(e, 'No se pudo sacar la portada')))
  }

  const publish = async () => {
    if (!prepared || !clip || publishing) return
    setPublishing(true)
    setError(null)
    try {
      const image = cover?.at === coverTime ? cover : await makeCover(coverTime)
      const photoUrl = await uploadPhoto(image.blob)
      const res = await authFetch('/api/photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoUrl,
          caption,
          promptId: joining ? prompt?.id : undefined,
          tags: toTagInputs(tags),
          mentions: mentionedIds(caption, people),
          video: { ...clip, url: prepared.url, start: prepared.start, end: prepared.end },
          song: song ? { id: song.id, start: song.start } : undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'No se pudo publicar')
      router.replace(`/photos/reels?start=${data.photo.id}`)
    } catch (e) {
      setError(message(e, 'No se pudo publicar'))
      setPublishing(false)
    }
  }

  const pickSong = (s: SongUse | null) => {
    setSong(s)
    // Con musica, el sonido del video arranca apagado; al sacarla vuelve
    if (!song || !s) setClip((c) => c && { ...c, originalSound: !s })
  }

  const addText = () => {
    const value = text.trim()
    if (!value || !clip || clip.texts.length >= MAX_TEXTS) return
    setClip({ ...clip, texts: [...clip.texts, { text: value, x: 0.5, y: Math.min(0.7, 0.3 + clip.texts.length * 0.1), color, box: boxed }] })
    setText('')
  }

  const fileInput = (
    <input
      type="file"
      accept="video/*"
      aria-label="Elegir un video"
      className="sr-only"
      disabled={opening}
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void onFile(file)
      }}
    />
  )
  const alert = error && (
    <p role="alert" className="px-4 py-2 text-center text-sm">
      {error}
    </p>
  )
  const songPicker = (
    <AnimatePresence>{picking && <SongPicker key="songs" value={song} onPick={pickSong} onClose={() => setPicking(false)} />}</AnimatePresence>
  )

  // ---- Elegir el video ----
  if (!source || !clip) {
    return (
      <div className="focus-light flex h-full flex-col bg-black font-ig text-white">
        <header className="flex items-center px-4 py-3">
          <button type="button" onClick={() => router.back()} aria-label="Cerrar" className="p-1">
            <X size={26} />
          </button>
          <h1 className="flex-1 text-center text-base font-semibold">Nuevo reel</h1>
          <span className="w-8" />
        </header>
        <label className="flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-3 px-8 text-center">
          {opening ? (
            <Loader2 size={36} className="animate-spin" />
          ) : (
            <>
              <Clapperboard size={52} strokeWidth={1.25} />
              <span className="rounded-lg bg-ig-link px-4 py-2 text-sm font-semibold">Elegir un video</span>
              <span className="text-sm text-white/80">Grabalo o elegilo de la galería. Después lo recortás a {MAX_CLIP_SECONDS} segundos como máximo.</span>
              {song && <span className="text-sm">🎵 {songLabel(song)}</span>}
            </>
          )}
          {fileInput}
        </label>
        {alert}
      </div>
    )
  }

  // ---- Editar ----
  if (step === 'edit') {
    const chip = (on: boolean) => `shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold ${on ? 'bg-white text-black' : 'bg-white/15'}`
    return (
      <div className="focus-light relative flex h-full flex-col bg-black font-ig text-white">
        <header className="flex items-center justify-between px-4 py-3">
          <button type="button" onClick={() => setLeaving(true)} aria-label="Cerrar" className="p-1">
            <X size={26} />
          </button>
          <button type="button" onClick={() => setPicking(true)} className="flex min-w-0 max-w-[55%] items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold">
            <Music2 size={15} aria-hidden className="shrink-0" />
            <span className="truncate">{song ? songLabel(song) : 'Agregar música'}</span>
          </button>
          <button type="button" onClick={next} className="rounded-lg bg-ig-link px-3.5 py-1.5 text-sm font-semibold">
            Siguiente
          </button>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center px-4">
          <div className="relative max-h-full max-w-full overflow-hidden rounded-xl" style={{ aspectRatio: source.video.width / source.video.height, height: '100%' }}>
            <ReelPlayer video={{ ...clip, url: source.src }} song={song} playing={!choosingCover && !picking} className="h-full w-full object-contain" />
            {choosingCover && cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover.url} alt="Portada elegida" style={{ filter: filterCss(clip.filter) }} className="absolute inset-0 h-full w-full object-contain" />
            )}
            <TextLayer texts={clip.texts} onChange={(texts) => setClip({ ...clip, texts })} />
            <div className="absolute right-2 top-2 flex flex-col gap-3">
              <SoundButton className="relative" />
            </div>
          </div>
        </div>

        <div className="min-h-[7.5rem] px-3 pt-3">
          {tool === 'trim' && (
            <TrimBar frames={frames} duration={source.video.duration} start={clip.start} end={clip.end} onChange={(start, end) => setClip({ ...clip, start, end })} />
          )}
          {tool === 'cover' && (
            <label className="block px-2 pt-3 text-center text-sm">
              Deslizá para elegir la portada
              <input
                type="range"
                min={clip.start}
                max={clip.end}
                step={0.1}
                value={coverTime}
                onChange={(e) => {
                  setCoverAt(Number(e.target.value))
                  setTags([]) // las etiquetas se ubican sobre la portada
                }}
                className="mt-4 w-full accent-white"
              />
            </label>
          )}
          {tool === 'text' && (
            <form
              className="space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault()
                addText()
              }}
            >
              <div className="flex gap-2">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={TEXT_MAX}
                  disabled={clip.texts.length >= MAX_TEXTS}
                  placeholder={clip.texts.length >= MAX_TEXTS ? `Hasta ${MAX_TEXTS} textos` : 'Escribí un texto'}
                  aria-label="Texto"
                  className="min-w-0 flex-1 rounded-xl bg-white/15 px-3 py-2 text-base outline-none placeholder:text-white/70"
                />
                <button type="submit" disabled={!text.trim()} className="rounded-xl bg-white px-4 text-sm font-semibold text-black disabled:opacity-50">
                  Agregar
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                {TEXT_COLORS.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color ${['blanco', 'negro', 'rojo', 'amarillo', 'verde', 'azul'][i]}`}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    className={`h-7 w-7 rounded-full border-2 ${color === c ? 'border-white ring-2 ring-white/60' : 'border-white/40'}`}
                    style={{ background: c }}
                  />
                ))}
                <button type="button" aria-pressed={boxed} onClick={() => setBoxed((b) => !b)} className={`ml-auto ${chip(boxed)}`}>
                  Con fondo
                </button>
              </div>
            </form>
          )}
          {tool === 'filter' && (
            <div className="no-scrollbar flex gap-3 overflow-x-auto">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={clip.filter === f.id} onClick={() => setClip({ ...clip, filter: f.id })} className="shrink-0 text-center text-xs">
                  <span className={`mb-1 block h-16 w-14 overflow-hidden rounded-lg bg-white/15 ${clip.filter === f.id ? 'ring-2 ring-white ring-offset-2 ring-offset-black' : ''}`}>
                    {frames[2] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={frames[2]} alt="" style={{ filter: f.css }} className="h-full w-full object-cover" />
                    )}
                  </span>
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {tool === 'speed' && (
            <div className="flex justify-center gap-2 pt-5">
              {SPEEDS.map((s) => (
                <button key={s} type="button" aria-pressed={clip.speed === s} onClick={() => setClip({ ...clip, speed: s })} className={chip(clip.speed === s)}>
                  {String(s).replace('.', ',')}x
                </button>
              ))}
            </div>
          )}
        </div>

        <nav aria-label="Herramientas" className="flex justify-around px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          {TOOLS.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-pressed={tool === id} onClick={() => setTool(id)} className={`flex flex-col items-center gap-1 px-1 py-1 text-[11px] font-semibold ${tool === id ? '' : 'text-white/70'}`}>
              <Icon size={21} />
              {label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={clip.originalSound}
            onClick={() => {
              if (!clip.originalSound) setSound(true)
              setClip({ ...clip, originalSound: !clip.originalSound })
            }}
            disabled={!song}
            aria-label="Sonido original del video"
            className="flex flex-col items-center gap-1 px-1 py-1 text-[11px] font-semibold text-white/70 disabled:opacity-40"
          >
            {clip.originalSound ? <Volume2 size={21} /> : <VolumeX size={21} />}
            Original
          </button>
        </nav>
        {alert}
        {songPicker}
        <AnimatePresence>
          {leaving && (
            <ActionSheet
              key="leave"
              title="¿Descartar el reel?"
              onClose={() => setLeaving(false)}
              actions={[{ label: 'Descartar', destructive: true, onClick: () => router.back() }]}
            />
          )}
        </AnimatePresence>
      </div>
    )
  }

  // ---- Publicar ----
  return (
    <div className="relative flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center justify-between border-b border-ig-soft px-4 py-3">
        <button type="button" onClick={() => setStep('edit')} disabled={publishing} aria-label="Volver a editar" className="p-1">
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-base font-semibold">Nuevo reel</h1>
        <button type="button" onClick={() => void publish()} disabled={prepared?.key !== key || publishing} className="min-w-[4.5rem] text-right text-sm font-semibold text-ig-link disabled:opacity-40">
          {publishing ? <Loader2 size={18} className="ml-auto animate-spin" /> : 'Compartir'}
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        {progress && (
          <div role="status" className="bg-ig-soft px-4 py-2.5 text-xs">
            <p className="mb-1.5">
              {progress.step === 'shrink' ? 'Preparando el video. Dejá la app abierta…' : 'Subiendo el video…'} {Math.round(progress.fraction * 100)}%
            </p>
            <span className="block h-1 overflow-hidden rounded bg-ig-border">
              <span className="block h-full bg-brand" style={{ width: `${progress.fraction * 100}%` }} />
            </span>
          </div>
        )}
        {error && (
          <div role="alert" className="px-4 py-3 text-center text-sm text-red-600">
            {error}
            {!progress && prepared?.key !== key && (
              <button type="button" onClick={prepare} className="ml-2 font-semibold text-ig-link">
                Reintentar
              </button>
            )}
          </div>
        )}
        {prompt && (
          <label className="flex items-center gap-3 bg-brand-soft px-4 py-3 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={joining} onChange={(e) => setJoining(e.target.checked)} />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-brand-dark">Participar de la consigna</span>
              <span className="font-semibold">📸 {prompt.text}</span>
            </span>
          </label>
        )}
        <div className="flex gap-3 px-4 pt-4">
          <span className="block h-28 w-20 shrink-0 overflow-hidden rounded-md bg-ig-soft">
            {cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover.url} alt="Portada" style={{ filter: filterCss(clip.filter) }} className="h-full w-full object-cover" />
            )}
          </span>
          <CaptionInput value={caption} onChange={setCaption} setPeople={setPeople} />
        </div>
        <TagRow tags={tags} disabled={!cover} onClick={() => setTagging(true)} />
      </div>
      {tagging && cover && <PhotoTagger src={cover.url} tags={tags} onChange={setTags} onClose={() => setTagging(false)} />}
    </div>
  )
}
