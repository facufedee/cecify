import { describe, expect, it } from 'vitest'
import { mediaType, parseMedia, songPosition } from '@/lib/media'
import { stripVideoMetadata } from '@/lib/mp4'

const video = { url: '/v.mp4', start: 2, end: 12, speed: 1.5, filter: 'mono', texts: [{ text: ' hola ', x: 0.5, y: 0.2, color: '#ffffff', box: true }], originalSound: false }
const id = '11111111-1111-4111-8111-111111111111'

describe('parseMedia', () => {
  it('acepta un video editado, con o sin musica, y una foto comun', () => {
    expect(parseMedia(video, { id, start: 30 })).toEqual({ video: { ...video, texts: [{ ...video.texts[0], text: 'hola' }] }, song: { id, start: 30 } })
    expect(parseMedia(undefined, undefined)).toEqual({ video: null, song: null })
  })

  it.each([
    ['sin url', { url: undefined }],
    ['al reves', { start: 12, end: 2 }],
    ['demasiado largo', { end: 200 }],
    ['velocidad inventada', { speed: 9 }],
    ['filtro inventado', { filter: 'url(x)' }],
    ['color inventado', { texts: [{ ...video.texts[0], color: 'red;x' }] }],
    ['texto fuera de la pantalla', { texts: [{ ...video.texts[0], x: 2 }] }],
    ['demasiados textos', { texts: Array(6).fill(video.texts[0]) }],
    ['no es un numero', { start: Number.NaN }],
  ])('rechaza un video %s', (_name, change) => {
    expect(parseMedia({ ...video, ...change }, undefined)).toBeNull()
  })

  it('rechaza una cancion mal formada', () => {
    expect(parseMedia(undefined, { id: 'x', start: 0 })).toBeNull()
    expect(parseMedia(undefined, { id, start: -1 })).toBeNull()
  })
})

it('la cancion arranca donde se eligio y vuelve ahi al terminar', () => {
  const song = { start: 50, duration: 60 }
  expect(songPosition(song, 3)).toBe(53)
  expect(songPosition(song, 12)).toBe(52)
})

it('reconoce los formatos aunque el celular mande otro nombre, o ninguno', () => {
  expect(mediaType('audio/x-m4a')).toBe('audio/mp4')
  expect(mediaType('video/webm;codecs=vp9')).toBe('video/webm')
  expect(mediaType('', 'IMG_1.MOV')).toBe('video/quicktime')
  expect(mediaType('text/html', 'x.html')).toBeNull()
})

describe('stripVideoMetadata', () => {
  const enc = new TextEncoder()
  const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((p) => [...p]))
  const box = (type: string, ...body: Uint8Array[]) => {
    const content = join(...body)
    const head = new Uint8Array(8)
    new DataView(head.buffer).setUint32(0, 8 + content.length)
    head.set(enc.encode(type), 4)
    return join(head, content)
  }
  const hdlr = (kind: string) => box('mdia', box('hdlr', new Uint8Array(8), enc.encode(kind), new Uint8Array(12)))
  const GPS = enc.encode('+34.6037-058.3816/')

  it('borra la ubicacion sin mover ni tocar la imagen', async () => {
    const frames = enc.encode('CUADROS-meta-udta')
    const file = join(
      box('ftyp', enc.encode('qt  ')),
      box('mdat', frames),
      box('moov', box('mvhd', enc.encode('HEAD')), box('trak', hdlr('vide'), box('udta', GPS)), box('trak', hdlr('meta'), box('edts', GPS)), box('udta', GPS), box('meta', GPS))
    )
    const out = new Uint8Array(await (await stripVideoMetadata(new Blob([file], { type: 'video/quicktime' }))).arrayBuffer())
    const text = new TextDecoder('latin1').decode(out)
    expect(out.length).toBe(file.length)
    expect(text).not.toContain('+34.6037')
    expect(text).toContain('CUADROS-meta-udta')
    expect(text).toContain('HEAD')
    expect(text).toContain('vide')
  })

  it('no toca lo que no es un MP4', async () => {
    const blob = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8])])
    expect(await stripVideoMetadata(blob)).toBe(blob)
  })
})
