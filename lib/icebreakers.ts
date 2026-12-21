// Tres frases para arrancar un chat vacio, segun lo que tienen en comun. Sin dependencias de servidor.
import { daysUntil } from '@/lib/bot'

export type IcebreakerInfo = {
  common: string[] // intereses en comun
  mySide: string | null
  otherSide: string | null
  couple: 'me' | 'other' | null // uno de los dos se casa
  partnerA: string
  partnerB: string
  eventAt: string | null
}

const BY_INTEREST: Record<string, string> = {
  Música: 'A los dos nos gusta la música, ¿qué tema pedirías sí o sí? 🎶',
  Baile: 'A los dos nos gusta bailar, ¿abrimos la pista? 💃',
  Viajes: 'A los dos nos gusta viajar, ¿cuál fue tu mejor viaje? ✈️',
  'Cine y series': '¿Qué serie estás viendo? Acepto recomendaciones 🍿',
  Deportes: '¿Qué deporte hacés? ¿O sos de los que miran? ⚽',
  Gastronomía: '¿Vas por la entrada, el asado o la mesa dulce? 🍰',
  Vino: '¿Tinto o blanco? De esto depende todo 🍷',
  Fotografía: 'A los dos nos gusta la fotografía, ¿sacamos la mejor de la noche? 📸',
  Lectura: '¿Qué estás leyendo? Busco libro nuevo 📚',
  Gaming: '¿A qué estás jugando? 🎮',
  Naturaleza: '¿Playa, montaña o bosque? 🌲',
  Arte: 'A los dos nos gusta el arte, ¿qué te gusta más? 🎨',
  Mascotas: '¿Tenés mascota? Quiero foto 🐶',
  Tecnología: '¿Qué app no puede faltar en tu celular? Esta no vale 📱',
  Fitness: '¿Entrenás? La pista cuenta como cardio 💪',
  Idiomas: '¿Qué idiomas hablás? 🌎',
}

const pick = <T>(list: T[], seed: string) => {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return list[h % list.length]
}

// `seed` (el id del chat) hace que cada chat muestre otro interes, pero siempre el mismo al volver a entrar
export const icebreakers = (i: IcebreakerInfo, seed: string, now = new Date()): string[] => {
  const left = i.eventAt ? daysUntil(i.eventAt, now) : null
  const after = left !== null && left < 0

  if (i.couple === 'other') {
    return after
      ? ['¡Qué fiesta! Gracias por invitarme 🥹', '¿Cómo están después de tanto baile? 😅', '¡Que sean muy felices! 💍']
      : ['¡Felicitaciones! 🥂', '¿Cómo van esos nervios? 😅', '¿Qué tema no puede faltar en la pista? 🎶']
  }
  if (i.couple === 'me') {
    return after
      ? ['¡Gracias por venir! 🥹', '¿Te quedaron fotos? Subilas al muro 📸', '¿Cuál fue tu momento preferido?']
      : ['¡Qué bueno que vengas! 🎉', '¿Qué tema querés que suene sí o sí? 🎶', '¿Listo el look? 👀']
  }

  const names: Record<string, string> = { bride: i.partnerA, groom: i.partnerB }
  const mine = i.mySide ? names[i.mySide] : undefined
  const known = i.common.filter((c) => BY_INTEREST[c])
  const out: string[] = []

  if (known.length) out.push(BY_INTEREST[pick(known, seed)])
  if (mine && i.mySide === i.otherSide) out.push(`Los dos somos del lado de ${mine}, ¿cómo no nos cruzamos antes? 🤔`)
  else if (mine) out.push(`Yo soy del lado de ${mine}, ¿y vos de dónde los conocés?`)
  else out.push('¿De dónde conocés a los novios?')

  if (left === 0) out.push('¿En qué mesa estás? 👋', '¿Ya bailaste hoy? 💃')
  else if (after) out.push('¿Sobreviviste a la fiesta? 😅', '¿Cuál fue tu momento preferido de la noche?')
  else out.push('¿Ya sabés qué te vas a poner? 👀', '¿Sos de los que bailan o de los que miran? 🕺')
  return out.slice(0, 3)
}
