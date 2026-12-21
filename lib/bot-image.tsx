// Dibuja la imagen de cada publicacion del bot (JPEG 1080x1350). Solo servidor.
// Fondo y foto con sharp; el texto con ImageResponse, que trae su propia fuente (en Vercel no hay fuentes del
// sistema y un <text> de SVG saldria en blanco). Por eso el texto va sin emojis.
import { ImageResponse } from 'next/og'
import sharp, { type OverlayOptions } from 'sharp'
import type { BotPost } from '@/lib/bot'

const W = 1080
const H = 1350
const PHOTO = { left: 110, top: 100, w: 860, h: 860 }

const THEMES = [
  { bg: ['#4A7C59', '#2F5540'], ink: '#ffffff', dots: ['#F5EFE0', '#E8B4A0', '#E9C46A'] },
  { bg: ['#F5EFE0', '#E8D9C4'], ink: '#2F5540', dots: ['#4A7C59', '#D98C74', '#E9C46A'] },
  { bg: ['#B7684A', '#8A4660'], ink: '#ffffff', dots: ['#F5EFE0', '#F2B8A2', '#E9C46A'] },
]

const HEART = 'M0 -6 C-6 -18 -24 -14 -24 0 C-24 14 -8 22 0 32 C8 22 24 14 24 0 C24 -14 6 -18 0 -6 Z'

// Papelitos y corazones. Con foto quedan por los bordes: la foto los tapa.
const background = (theme: (typeof THEMES)[number], seed: number, withPhoto: boolean) => {
  let s = 4321 + seed * 977
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const confetti = Array.from({ length: 70 }, (_, i) => {
    // Lejos del texto: con foto va abajo, sin foto va en el centro
    const y = withPhoto ? rnd() * 960 : i % 2 ? rnd() * 330 : H - rnd() * 330
    const at = `translate(${(rnd() * W).toFixed(0)} ${y.toFixed(0)}) rotate(${(rnd() * 360).toFixed(0)})`
    const fill = theme.dots[Math.floor(rnd() * theme.dots.length)]
    return i % 7 === 0
      ? `<path d="${HEART}" transform="${at} scale(${(0.7 + rnd()).toFixed(2)})" fill="${fill}"/>`
      : `<rect width="${(12 + rnd() * 16).toFixed(0)}" height="${(8 + rnd() * 8).toFixed(0)}" rx="3" transform="${at}" fill="${fill}" fill-opacity=".85"/>`
  }).join('')
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${theme.bg[0]}"/><stop offset="1" stop-color="${theme.bg[1]}"/>
      </linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#g)"/>${confetti}
    </svg>`
  )
}

const textLayer = async (post: BotPost, ink: string, withPhoto: boolean) => {
  const big = post.big.length > 34 ? 92 : post.big.length > 12 ? 116 : 148
  const res = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          color: ink,
          paddingTop: withPhoto ? 960 : 0,
          paddingBottom: withPhoto ? 60 : 0,
          paddingLeft: 90,
          paddingRight: 90,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', fontSize: withPhoto ? 60 : big, lineHeight: 1.1 }}>
          {withPhoto ? post.small : post.big}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', fontSize: withPhoto ? 40 : 50, lineHeight: 1.25, marginTop: withPhoto ? 20 : 40 }}>
          {withPhoto ? post.big : post.small}
        </div>
      </div>
    ),
    { width: W, height: H }
  )
  return Buffer.from(await res.arrayBuffer())
}

// `photo`: la foto de los novios, para las de tipo 'couple'. No se retoca: solo se encuadra en un marco blanco.
export const renderPost = async (post: BotPost, seed: number, photo?: Buffer): Promise<Buffer> => {
  const theme = THEMES[seed % THEMES.length]
  const layers: OverlayOptions[] = []
  if (photo) {
    const framed = await sharp(photo)
      .rotate()
      .resize({ width: PHOTO.w - 60, height: PHOTO.h - 60, fit: 'cover', position: 'attention' })
      .extend({ top: 30, bottom: 30, left: 30, right: 30, background: '#ffffff' })
      .toBuffer()
    layers.push({ input: framed, left: PHOTO.left, top: PHOTO.top })
  }
  layers.push({ input: await textLayer(post, theme.ink, Boolean(photo)), left: 0, top: 0 })
  return sharp(background(theme, seed, Boolean(photo))).composite(layers).jpeg({ quality: 84, progressive: true }).toBuffer()
}
