// Etiquetas en las publicaciones y menciones en las historias. Sin imports de servidor.
import { isUuid } from '@/lib/validators'

// x, y = donde va, como fraccion (0 a 1) del ancho y del alto: de la foto, o de la pantalla en las historias
export type TagInput = { userId: string; x: number; y: number }
export type Tag = TagInput & { name: string }

export const MAX_TAGS = 20
export const MAX_MENTIONS = 10

// En una historia las menciones quedan lejos del encabezado, del texto y de la barra para responder
export const MENTION_AREA = { left: 0.05, right: 0.95, top: 0.14, bottom: 0.56 }

const between = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export const clampMention = (x: number, y: number) => ({
  x: between(x, MENTION_AREA.left, MENTION_AREA.right),
  y: between(y, MENTION_AREA.top, MENTION_AREA.bottom),
})

// Lo que manda el cliente. undefined = nadie; null = mal formado o demasiadas.
export const parseTags = (raw: unknown, max: number): TagInput[] | null => {
  if (raw === undefined) return []
  if (!Array.isArray(raw) || raw.length > max) return null
  const tags: TagInput[] = []
  for (const item of raw) {
    const { userId, x, y } = (item ?? {}) as Record<string, unknown>
    if (!isUuid(userId) || typeof x !== 'number' || typeof y !== 'number') return null
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null
    tags.push({ userId, x, y })
  }
  return tags
}

export const toTagInputs = (tags: Tag[]): TagInput[] => tags.map(({ userId, x, y }) => ({ userId, x, y }))
