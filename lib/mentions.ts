// Mencionar invitados con @ en el texto de una publicacion. Sin imports de servidor.
import { isUuid } from '@/lib/validators'
import type { GuestCard } from '@/lib/guest-directory'

export type Mention = { userId: string; name: string } // name: como esta escrito despues del @
export const MAX_CAPTION_MENTIONS = 20

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c)
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export type CaptionPart = { text: string; userId?: string }

// Parte el texto en tramos comunes y menciones ("@Ana"). Con nombres que empiezan igual gana el mas largo
// ("@Ana María" no es "@Ana"), y con dos iguales, el primero de la lista.
export const splitMentions = (text: string, people: Mention[]): CaptionPart[] => {
  const sorted = people.filter((p) => p.name).sort((a, b) => b.name.length - a.name.length)
  const parts: CaptionPart[] = []
  let from = 0
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    if (at < from || isWordChar(text[at - 1])) continue // un mail no es una mencion
    const person = sorted.find((p) => text.startsWith(p.name, at + 1) && !isWordChar(text[at + 1 + p.name.length]))
    if (!person) continue
    if (at > from) parts.push({ text: text.slice(from, at) })
    from = at + 1 + person.name.length
    parts.push({ text: text.slice(at, from), userId: person.userId })
  }
  if (from < text.length) parts.push({ text: text.slice(from) })
  return parts
}

export const mentionedIds = (text: string, people: Mention[]) => [
  ...new Set(splitMentions(text, people).flatMap((p) => (p.userId ? [p.userId] : []))),
]

// Los que se pueden mencionar escribiendo el nombre entero, sin elegirlos de la lista: los que no se repiten
export const uniqueNames = (guests: GuestCard[]): Mention[] => {
  const count = new Map<string, number>()
  for (const g of guests) count.set(g.name.trim(), (count.get(g.name.trim()) ?? 0) + 1)
  return guests.filter((g) => count.get(g.name.trim()) === 1).map((g) => ({ userId: g.userId, name: g.name.trim() }))
}

// Lo que se esta escribiendo despues de un @, justo antes del cursor. null = no se esta mencionando a nadie.
export const mentionQuery = (text: string, caret: number): { at: number; query: string } | null => {
  const at = text.lastIndexOf('@', caret - 1)
  if (at === -1 || caret === 0 || isWordChar(text[at - 1])) return null
  const query = text.slice(at + 1, caret)
  return query.length > 40 || /^\s|\n/.test(query) ? null : { at, query }
}

// Por cualquier palabra del nombre; despues de un espacio, solo quien se llame como lo escrito hasta ahi
export const suggestGuests = (guests: GuestCard[], query: string, max = 5) => {
  const q = plain(query)
  return guests
    .filter((g) => (/\s/.test(q) ? plain(g.name).startsWith(q) : plain(g.name).split(/\s+/).some((w) => w.startsWith(q))))
    .slice(0, max)
}

// Lo que manda el cliente: los ids de los mencionados. null = mal formado o demasiados.
export const parseMentions = (raw: unknown): string[] | null => {
  if (raw === undefined) return []
  return Array.isArray(raw) && raw.length <= MAX_CAPTION_MENTIONS && raw.every(isUuid) ? raw : null
}
