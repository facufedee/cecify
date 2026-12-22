'use client'

import { authFetch, getToken } from '@/lib/client-auth'
import { MAX_CLIP_SECONDS, MAX_MEDIA_BYTES, mediaType } from '@/lib/media'
import { stripVideoMetadata } from '@/lib/mp4'

// Lo que se hace con un video o una cancion en el celular antes de publicar: leerlo, sacar cuadros, achicarlo y subirlo

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

const once = (el: HTMLMediaElement, event: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const done = (fn: () => void) => () => {
      clearTimeout(timer)
      el.removeEventListener(event, ok)
      el.removeEventListener('error', fail)
      fn()
    }
    const ok = done(resolve)
    const fail = done(() => reject(new Error('No se pudo abrir el archivo')))
    const timer = setTimeout(fail, ms)
    el.addEventListener(event, ok)
    el.addEventListener('error', fail)
  })

// Los videos grabados en el navegador no dicen cuanto duran hasta que se los recorre
const realDuration = async (el: HTMLMediaElement) => {
  if (Number.isFinite(el.duration)) return el.duration
  el.currentTime = 1e7
  for (let i = 0; i < 50 && !Number.isFinite(el.duration); i++) await wait(100)
  const seconds = Number.isFinite(el.duration) ? el.duration : el.currentTime
  el.currentTime = 0
  return seconds
}

export type OpenVideo = { el: HTMLVideoElement; duration: number; width: number; height: number }

export const openVideo = async (src: string): Promise<OpenVideo> => {
  const el = document.createElement('video')
  el.muted = true
  el.playsInline = true
  el.preload = 'auto'
  el.src = src
  el.load()
  await once(el, 'loadeddata', 20_000).catch(() => {
    throw new Error('Tu celular no puede abrir este video. Probá con otro.')
  })
  const duration = await realDuration(el)
  if (!el.videoWidth || !(duration > 0)) throw new Error('Ese archivo no tiene video')
  return { el, duration, width: el.videoWidth, height: el.videoHeight }
}

const fit = (w: number, h: number, max: number) => {
  const k = Math.min(1, max / Math.max(w, h))
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2) // los codificadores piden medidas pares
  return { width: even(w), height: even(h) }
}

// El cuadro del segundo `at`, con el lado mas largo de hasta `max` px
export const grabFrame = async (video: OpenVideo, at: number, max: number): Promise<HTMLCanvasElement> => {
  const { el } = video
  if (Math.abs(el.currentTime - at) > 0.01) {
    const seeked = once(el, 'seeked', 8000)
    el.currentTime = Math.min(at, Math.max(0, video.duration - 0.05))
    await seeked
    await wait(40) // Safari avisa un instante antes de tener el cuadro dibujado
  }
  const canvas = Object.assign(document.createElement('canvas'), fit(video.width, video.height, max))
  canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height)
  return canvas
}

export const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo sacar la portada'))), 'image/jpeg', 0.88)
  )

// ---- Achicar ----

export const SHRINK_OVER = 30 * 1024 * 1024 // a partir de aca se achica antes de subir

const RECORD_TYPES = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']

// Vuelve a grabar el tramo elegido en 720p. Tarda lo que dura el tramo, y la pantalla tiene que quedar abierta.
// Hay que llamarla desde un toque (arranca un video con sonido, que no se escucha).
export const shrinkVideo = async (
  src: string,
  start: number,
  end: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; duration: number }> => {
  const type = typeof MediaRecorder === 'undefined' ? undefined : RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
  if (!type || !HTMLCanvasElement.prototype.captureStream) throw new Error('Este celular no puede achicar el video. Elegí uno más corto.')

  const audio = new AudioContext()
  void audio.resume()
  let timer: ReturnType<typeof setInterval> | undefined
  let el: HTMLVideoElement | null = null
  let recorder: MediaRecorder | null = null
  try {
    const video = await openVideo(src)
    el = video.el
    el.muted = false
    const out = audio.createMediaStreamDestination()
    audio.createMediaElementSource(el).connect(out) // al grabador y no al parlante

    if (start > 0.01) {
      const seeked = once(el, 'seeked', 8000)
      el.currentTime = start
      await seeked
    }
    const canvas = Object.assign(document.createElement('canvas'), fit(video.width, video.height, 1280))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height)

    const stream = canvas.captureStream(30)
    out.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_200_000, audioBitsPerSecond: 128_000 })
    recorder = rec
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
    const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()))

    await el.play()
    rec.start(1000)
    const source = el
    await new Promise<void>((resolve, reject) => {
      const draw = () => {
        if (signal.aborted) return reject(new DOMException('Cancelado', 'AbortError'))
        if (document.hidden) return reject(new Error('Dejá la app abierta mientras se prepara el video'))
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
        onProgress(Math.min(1, (source.currentTime - start) / (end - start)))
        if (source.currentTime >= end || source.ended) resolve()
      }
      // Con un reloj y no con requestAnimationFrame, que el navegador puede frenar y dejaria el video a saltos
      timer = setInterval(draw, 1000 / 30)
    })
    clearInterval(timer)
    const duration = Math.min(source.currentTime, end) - start
    rec.stop()
    await stopped
    return { blob: new Blob(chunks, { type: type.split(';')[0] }), duration }
  } finally {
    clearInterval(timer)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    el?.pause()
    el?.removeAttribute('src')
    void audio.close()
  }
}

// ---- Subir ----

// Sube directo al storage, con avance. Devuelve la direccion publica del archivo.
export const uploadMedia = async (file: Blob, type: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<string> => {
  const res = await authFetch('/api/media/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, size: file.size }),
    signal,
  })
  const data = (await res.json().catch(() => ({}))) as { url?: string; uploadUrl?: string; error?: string }
  if (!res.ok || !data.url || !data.uploadUrl) throw new Error(data.error ?? 'No se pudo subir el archivo')
  const { url, uploadUrl } = data

  // El mismo formulario que manda supabase-js; va con XMLHttpRequest porque fetch no informa el avance
  const form = new FormData()
  form.append('cacheControl', '31536000')
  form.append('', new Blob([file], { type }))
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    // La sesion va solo a nuestro servidor (base local); la direccion de Supabase ya viene firmada
    if (uploadUrl.startsWith('/')) xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error('No se pudo subir el archivo')))
    xhr.onerror = () => reject(new Error('Se cortó la conexión mientras se subía'))
    xhr.onabort = () => reject(new DOMException('Cancelado', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(form)
  })
  return url
}

export type PreparedVideo = { url: string; start: number; end: number }
export type PrepareStep = { step: 'shrink' | 'upload'; fraction: number }

// Deja el tramo elegido subido y listo para publicar. Llamarla desde un toque (ver shrinkVideo).
export const prepareVideo = async (
  file: File,
  src: string,
  start: number,
  end: number,
  onStep: (s: PrepareStep) => void,
  signal: AbortSignal
): Promise<PreparedVideo> => {
  let blob: Blob = file
  let type = mediaType(file.type, file.name)
  let clip = { start, end }
  if (file.size > SHRINK_OVER) {
    try {
      const small = await shrinkVideo(src, start, Math.min(end, start + MAX_CLIP_SECONDS), (fraction) => onStep({ step: 'shrink', fraction }), signal)
      if (small.blob.size < file.size) {
        blob = small.blob
        type = mediaType(small.blob.type)
        clip = { start: 0, end: small.duration }
      }
    } catch (e) {
      // Si no se pudo achicar pero entra igual, se sube como esta
      if (signal.aborted || file.size > MAX_MEDIA_BYTES) throw e
    }
  }
  if (!type) throw new Error('Ese formato de video no se puede subir')
  if (blob.size > MAX_MEDIA_BYTES) throw new Error('El video es demasiado pesado. Recortalo un poco más.')
  if (blob === file) blob = await stripVideoMetadata(file)
  onStep({ step: 'upload', fraction: 0 })
  const url = await uploadMedia(blob, type, (fraction) => onStep({ step: 'upload', fraction }), signal)
  return { url, ...clip }
}

export const audioDuration = async (src: string) => {
  const el = new Audio()
  el.preload = 'metadata'
  el.src = src
  await once(el, 'loadedmetadata', 20_000).catch(() => {
    throw new Error('No se pudo abrir esa canción. Probá con un MP3 o M4A.')
  })
  return realDuration(el)
}
