// Que publica el bot de la fiesta y cuando. Sin dependencias, para poder probarlo.
// El dibujo esta en lib/bot-image.tsx y la publicacion en lib/bot-publish.ts.

export const BOT = { name: 'Lovi 🤖', avatar: '/icons/bot-fiesta.svg' }

export type BotInput = {
  partnerA: string
  partnerB: string
  eventAt: string
  venue: string | null
  address: string | null
  posts: number
  lastPostAt: string | null
  photos: number
}

// 'launched': una consigna que lanzo un organizador, fuera de turno
export type BotKind = 'countdown' | 'couple' | 'prompt' | 'venue' | 'date' | 'question' | 'eve' | 'today' | 'thanks' | 'launched'
// big: lo que se lee grande en la imagen; small: el renglon de abajo (sin emojis: la fuente no los trae)
// prompt: la consigna de fotos que se abre con esta publicacion
export type BotPost = { kind: BotKind; big: string; small: string; caption: string; prompt?: string }

// La fiesta es en Argentina: los dias se cuentan en su hora, no en la del servidor
const TZ = 'America/Argentina/Buenos_Aires'
const DAY_MS = 86_400_000
const dayNumber = (d: Date) => Date.parse(d.toLocaleDateString('en-CA', { timeZone: TZ })) / DAY_MS

export const daysUntil = (eventAt: string, now: Date) => dayNumber(new Date(eventAt)) - dayNumber(now)

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const ROTATION: BotKind[] = ['countdown', 'couple', 'prompt', 'venue', 'question', 'couple', 'date']

// Bromas de pie de foto: livianas y ciertas para cualquier pareja
const COUPLE: { small: string; caption: (names: string) => string }[] = [
  { small: 'Modo casamiento: activado', caption: (n) => `${n}, modo casamiento activado 💍 ¿Quién se suma a la previa?` },
  { small: 'Se busca: por exceso de amor', caption: (n) => `Se busca a ${n} por exceso de amor 🚨 Recompensa: una porción extra de torta.` },
  { small: 'Practicando la cara para las fotos', caption: (n) => `${n} practicando la cara para las 800 fotos de esa noche 📸 ¿Del 1 al 10?` },
  { small: 'Dijeron que sí. Los dos.', caption: (n) => `Pie de foto a cargo de ustedes 👇 El mejor comentario para ${n} se gana mi respeto de robot 🤖` },
  { small: 'Tranquilos, todo bajo control', caption: (n) => `${n} diciendo que está todo bajo control 😅 Nosotros les creemos.` },
  { small: 'Foto sin filtro. Creemos.', caption: (n) => `Foto sin filtro de ${n}. Bueno, eso dijeron 🤳` },
  { small: 'Eligiendo la torta, seguro', caption: (n) => `${n} probando tortas por séptima vez "para estar seguros" 🍰 Un sacrificio enorme.` },
  { small: 'Contando invitados otra vez', caption: (n) => `${n} contando invitados otra vez 🧮 Si confirmaste y no vas, ellos lo saben. Yo también.` },
  { small: 'Título para esta foto, por favor', caption: (n) => `Ponele título a esta foto de ${n} 👇 Se aceptan títulos de película, de tango y de cumbia.` },
  { small: 'Próximamente, en la pista', caption: (n) => `Próximamente en la pista: ${n} 🕺💃 Entradas agotadas.` },
]

const QUESTIONS: { big: string; caption: string }[] = [
  { big: '¿Qué tema no puede faltar?', caption: '🎶 Encuesta seria: ¿qué tema NO puede faltar en la pista? Los leo en los comentarios.' },
  { big: '¿Team mesa dulce o team barra?', caption: '🍰🍹 Hay que elegir un bando: ¿mesa dulce o barra? Comenten sin miedo.' },
  { big: '¿Quién llora primero?', caption: '😭 Se abren las apuestas: ¿quién llora primero en la ceremonia? Prohibido apostar por uno mismo.' },
  { big: '¿Ya tenés el look?', caption: '👗👔 ¿Ya tenés el look? Si la respuesta es "me falta todo", acá no juzgamos. Bueno, un poquito.' },
  { big: '¿Quién cierra la pista?', caption: '🕺 ¿Quién se queda hasta el último tema? Etiquetalo en los comentarios así no se puede arrepentir.' },
  { big: '¿Un consejo para los novios?', caption: '💌 Dejales un consejo a los novios. Valen los románticos, los prácticos y los malísimos.' },
]

// Consignas para antes de la fiesta: se responden con fotos que cualquiera ya tiene en el celular
const PROMPTS = [
  'Tu foto más vieja con los novios',
  'Tu mejor paso de baile',
  'El look que estás pensando ponerte',
  'Una foto tuya en otro casamiento',
  'Tu compañía para la fiesta',
  'Tu mascota lista para la ocasión',
]
const TODAY_PROMPT = 'Una foto con alguien que conociste hoy'

// La publicacion que abre una consigna (la del bot o la que escribe un organizador)
export const promptPost = (text: string, kind: 'prompt' | 'launched' = 'launched'): BotPost => ({
  kind,
  big: text,
  small: 'Subí la tuya al muro',
  caption: `📸 Consigna: ${text}.\nTocá «Participar» arriba del muro y subí la tuya. Quiero verlas todas 👀`,
  prompt: text,
})

const COUNTDOWN = [
  'Vayan estirando, que la pista no perdona 🕺',
  'Los zapatos nuevos se ablandan ANTES, después no digan que no avisé 👠',
  'Es un buen momento para ensayar el pasito prohibido 💃',
  'El traje no se prueba el día anterior. Hablo por experiencia ajena 👔',
]

const inDays = (n: number) => (n === 1 ? 'Falta 1 día' : `Faltan ${n} días`)

const compose = (w: BotInput, kind: BotKind, now: Date): BotPost => {
  const names = `${w.partnerA} y ${w.partnerB}`
  const left = daysUntil(w.eventAt, now)
  const when = `${capital(longDate(w.eventAt))} a las ${clock(w.eventAt)}`
  const place = w.venue ? `${w.venue}${w.address ? ` (${w.address})` : ''}` : ''
  // Cada vez que se repite un tipo usa el texto siguiente (la foto de los novios sale dos veces por vuelta)
  const round = Math.floor(w.posts / ROTATION.length)
  const turn = kind === 'couple' ? round * 2 + (w.posts % ROTATION.length > 2 ? 1 : 0) : round
  const pick = <T>(list: T[]) => list[turn % list.length]

  switch (kind) {
    case 'couple': {
      const c = pick(COUPLE)
      return { kind, big: names, small: c.small, caption: `${c.caption(names)}\n${inDays(left)} ⏳` }
    }
    case 'venue':
      return { kind, big: w.venue ?? '', small: w.address || when, caption: `📍 ¿Dónde es? En ${place}.\n${when}. Guardate la ubicación, que a la vuelta nadie se acuerda.` }
    case 'date':
      return { kind, big: capital(longDate(w.eventAt)), small: `A las ${clock(w.eventAt)}`, caption: `📅 Agendá: ${when}${place ? `, en ${place}` : ''}.\nLlegar tarde es solo para los novios.` }
    case 'prompt':
      return promptPost(pick(PROMPTS), 'prompt')
    case 'question': {
      const q = pick(QUESTIONS)
      return { kind, big: q.big, small: 'Contestá en los comentarios', caption: q.caption }
    }
    case 'eve':
      return { kind, big: '¡Es mañana!', small: names, caption: `🚨 ¡ES MAÑANA! ${when}${place ? `, en ${place}` : ''}.\nCelular cargado, zapatos cómodos y a dormir temprano (o intentarlo).` }
    case 'today':
      return { kind, big: '¡Es hoy!', small: names, caption: `💍 ¡LLEGÓ EL DÍA! Hoy se casan ${names}.\nNos vemos a las ${clock(w.eventAt)}${place ? ` en ${place}` : ''}. Suban todas las fotos acá 📸\nConsigna de hoy: ${TODAY_PROMPT.toLowerCase()} 👀`, prompt: TODAY_PROMPT }
    case 'thanks':
      return { kind, big: '¡Qué fiesta!', small: 'Subí tus fotos al muro', caption: `🥹 ¡Vivan ${names}! Gracias por tanto baile.\nSi te quedaron fotos en el celular, este es el momento de subirlas 📸` }
    default:
      return { kind: 'countdown', big: inDays(left), small: `para el casamiento de ${names}`, caption: `⏳ ${inDays(left)} para el casamiento de ${names}.\n${pick(COUNTDOWN)}` }
  }
}

const CAPTION_MAX = 300 // lo que admite un epigrafe del muro

export const buildPost = (w: BotInput, kind: BotKind, now: Date): BotPost => {
  const post = compose(w, kind, now)
  if (post.caption.length <= CAPTION_MAX) return post
  return { ...post, caption: `${post.caption.slice(0, CAPTION_MAX - 1).trimEnd()}…` }
}

// Que toca publicar hoy, o null si no toca. Cada dos dias y cada tres, alternando; el dia anterior, el dia de la
// boda y el siguiente publica siempre. Despues se calla. `force` = "Publicar ahora": no mira cuando fue la ultima.
export const nextPost = (w: BotInput, now: Date, force = false): BotPost | null => {
  const left = daysUntil(w.eventAt, now)
  if (left < -1) return null

  const since = w.lastPostAt ? dayNumber(now) - dayNumber(new Date(w.lastPostAt)) : Infinity
  if (!force && since < 1) return null

  if (left === -1) return buildPost(w, 'thanks', now)
  if (left === 0) return buildPost(w, 'today', now)
  if (left === 1) return buildPost(w, 'eve', now)
  if (!force && since < (w.posts % 2 === 0 ? 3 : 2)) return null

  // Si no hay con que hacer la que toca (sin fotos o sin lugar cargado), va la siguiente
  const usable = (k: BotKind) => (k === 'couple' ? w.photos > 0 : k === 'venue' ? Boolean(w.venue) : true)
  for (let i = 0; i < ROTATION.length; i++) {
    const kind = ROTATION[(w.posts + i) % ROTATION.length]
    if (usable(kind)) return buildPost(w, kind, now)
  }
  return null
}
