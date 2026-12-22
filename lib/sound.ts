'use client'

import { create } from 'zustand'

// El sonido de los videos y la musica del muro. Arranca apagado (los navegadores no dejan sonar nada antes de un
// toque) y vale para toda la app hasta cerrarla. `visible` = publicaciones a la vista: suena la ultima.
// `holds` = pantallas que tapan el muro (p. ej. una historia abierta): mientras haya alguna, no se reproduce nada.
type SoundState = { on: boolean; visible: string[]; holds: number }
export const useSound = create<SoundState>(() => ({ on: false, visible: [], holds: 0 }))

export const setVisible = (id: string, visible: boolean) =>
  useSound.setState((s) => ({ visible: visible ? [...s.visible.filter((v) => v !== id), id] : s.visible.filter((v) => v !== id) }))

export const holdMedia = () => {
  useSound.setState((s) => ({ holds: s.holds + 1 }))
  return () => useSound.setState((s) => ({ holds: s.holds - 1 }))
}

// ---- Musica ----

// Un solo reproductor para toda la app: en iPhone, el que sono una vez con un toque queda habilitado para seguir solo
let player: HTMLAudioElement | null = null
let owner: unknown = null

// Una decima de segundo de silencio (WAV de 8 bits a 8 kHz), para habilitar el reproductor en el primer toque
const silence = () => {
  const samples = 800
  const view = new DataView(new ArrayBuffer(44 + samples))
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, 8000, true)
  view.setUint32(28, 8000, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  for (let i = 0; i < samples; i++) view.setUint8(44 + i, 128)
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }))
}

const getPlayer = () => (player ??= new Audio())

// Suena `url` en el segundo `at`. Se llama seguido, para que la musica acompañe al video sin correrse.
export const syncSong = (who: unknown, url: string, at: number) => {
  const el = getPlayer()
  owner = who
  if (el.getAttribute('src') !== url) {
    el.src = url
    el.currentTime = at
  } else if (!el.seeking && el.readyState >= 2 && Math.abs(el.currentTime - at) > 0.4) el.currentTime = at
  if (el.paused) el.play().catch(() => {}) // sin permiso o cortado por otro: se reintenta en el proximo aviso
}

// Solo la corta quien la puso: al pasar de un video a otro, el nuevo puede arrancar antes de que termine el anterior
export const stopSong = (who: unknown) => {
  if (owner !== who) return
  owner = null
  player?.pause()
}

// Tiene que llamarse desde un toque
export const setSound = (on: boolean) => {
  if (on && !player) {
    const el = getPlayer()
    el.src = silence()
    el.play().catch(() => {})
  }
  useSound.setState({ on })
}
