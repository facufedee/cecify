// Videos (reels) y musica de las publicaciones. Sin imports de servidor: lo usan el editor, el reproductor y la API.
import { isUuid } from '@/lib/validators'

export const MAX_CLIP_SECONDS = 90
export const MIN_CLIP_SECONDS = 1
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024 // el del bucket `media`
export const MAX_SONG_BYTES = 20 * 1024 * 1024
export const MAX_TEXTS = 5
export const TEXT_MAX = 80
export const SPEEDS = [0.5, 1, 1.5, 2] as const
export const TEXT_COLORS = ['#ffffff', '#000000', '#ff3040', '#ffd60a', '#4a7c59', '#0a84ff'] as const

export const FILTERS = [
  { id: 'none', label: 'Normal', css: 'none' },
  { id: 'warm', label: 'Cálido', css: 'sepia(0.25) saturate(1.35) contrast(1.02)' },
  { id: 'cool', label: 'Frío', css: 'hue-rotate(-12deg) saturate(1.1) brightness(1.04)' },
  { id: 'vivid', label: 'Vivo', css: 'saturate(1.6) contrast(1.1)' },
  { id: 'soft', label: 'Suave', css: 'contrast(0.88) brightness(1.1) saturate(0.9)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.5) contrast(0.92) brightness(1.06)' },
  { id: 'mono', label: 'Blanco y negro', css: 'grayscale(1) contrast(1.08)' },
] as const

export const filterCss = (id: string) => FILTERS.find((f) => f.id === id)?.css ?? 'none'

// x, y = centro del texto, como fraccion de la pantalla. `box` = con fondo.
export type ReelText = { text: string; x: number; y: number; color: string; box: boolean }

// Como se reproduce el video. Los segundos son del archivo original (sin aplicar la velocidad).
export type Clip = {
  start: number
  end: number
  speed: number
  filter: string
  texts: ReelText[]
  originalSound: boolean // con musica: si ademas se escucha el video
}
export type ReelVideo = Clip & { url: string }

export type Song = { id: string; title: string; artist: string | null; url: string; duration: number }
export type SongUse = Song & { start: number } // desde que segundo suena
export type LibrarySong = Song & { uses: number; mine: boolean }

export type MediaInput = { video: ReelVideo | null; song: { id: string; start: number } | null }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const fraction = (v: unknown): v is number => num(v) && v >= 0 && v <= 1

const parseTexts = (raw: unknown): ReelText[] | null => {
  if (!Array.isArray(raw) || raw.length > MAX_TEXTS) return null
  const texts: ReelText[] = []
  for (const item of raw) {
    const { text, x, y, color, box } = (item ?? {}) as Record<string, unknown>
    if (typeof text !== 'string' || !text.trim() || text.length > TEXT_MAX) return null
    if (!fraction(x) || !fraction(y) || !(TEXT_COLORS as readonly unknown[]).includes(color)) return null
    texts.push({ text: text.trim(), x, y, color: color as string, box: box === true })
  }
  return texts
}

export const parseVideo = (raw: unknown): ReelVideo | null => {
  const { url, start, end, speed, filter, texts: rawTexts, originalSound } = (raw ?? {}) as Record<string, unknown>
  if (typeof url !== 'string' || !num(start) || !num(end) || start < 0) return null
  // Margen de medio segundo: el largo que informa el navegador no es exacto
  if (end - start < MIN_CLIP_SECONDS - 0.5 || end - start > MAX_CLIP_SECONDS + 0.5) return null
  if (!(SPEEDS as readonly unknown[]).includes(speed) || !FILTERS.some((f) => f.id === filter)) return null
  const texts = parseTexts(rawTexts)
  if (!texts) return null
  return { url, start, end, speed: speed as number, filter: filter as string, texts, originalSound: originalSound !== false }
}

// Lo que manda el cliente. Sin video ni cancion = una foto comun; null = mal formado.
export const parseMedia = (rawVideo: unknown, rawSong: unknown): MediaInput | null => {
  const video = rawVideo === undefined ? null : parseVideo(rawVideo)
  if (rawVideo !== undefined && !video) return null
  if (rawSong === undefined) return { video, song: null }
  const { id, start } = (rawSong ?? {}) as Record<string, unknown>
  if (!isUuid(id) || !num(start) || start < 0) return null
  return { video, song: { id, start } }
}

// En que segundo de la cancion hay que estar a los `elapsed` segundos. Si termina, vuelve a donde arranco.
export const songPosition = (song: Pick<SongUse, 'start' | 'duration'>, elapsed: number) => {
  const length = song.duration - song.start
  return length > 1 ? song.start + (Math.max(0, elapsed) % length) : Math.min(song.start, song.duration)
}

export const songLabel = (s: Pick<Song, 'title' | 'artist'>) => (s.artist ? `${s.title} · ${s.artist}` : s.title)

export const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ---- Archivos ----

const TYPES: Record<string, { ext: string; kind: 'video' | 'audio' }> = {
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/quicktime': { ext: 'mov', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
  'audio/mpeg': { ext: 'mp3', kind: 'audio' },
  'audio/mp4': { ext: 'm4a', kind: 'audio' },
  'audio/aac': { ext: 'aac', kind: 'audio' },
  'audio/ogg': { ext: 'ogg', kind: 'audio' },
  'audio/wav': { ext: 'wav', kind: 'audio' },
}
const ALIASES: Record<string, string> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/x-aac': 'audio/aac',
  'video/x-m4v': 'video/mp4',
}
const BY_EXT: Record<string, string> = { m4v: 'video/mp4', ...Object.fromEntries(Object.entries(TYPES).map(([type, t]) => [t.ext, type])) }

export const mediaInfo = (type: string) => TYPES[type] ?? null

// Algunos celulares mandan el tipo vacio o con otro nombre: se mira tambien la extension. null = no se admite.
export const mediaType = (type: string, name = ''): string | null => {
  const base = type.split(';')[0].trim().toLowerCase()
  const known = ALIASES[base] ?? base
  if (TYPES[known]) return known
  return BY_EXT[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? null
}
