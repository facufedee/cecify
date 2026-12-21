// Reglas de la pantalla de invitados que no dependen de la pantalla (para poder probarlas). Sin imports de servidor.
import type { CoupleNames, Side } from '@/lib/profile-schema'

export type GuestCard = { userId: string; name: string; photo: string; side: Side | null }

export const SIDE_FILTERS = ['all', 'bride', 'groom'] as const
export type SideFilter = (typeof SIDE_FILTERS)[number]

// Se abre en el lado de quien mira; "de los dos" o sin dato ve a todos
export const defaultFilter = (mySide: Side | null): SideFilter =>
  mySide === 'bride' || mySide === 'groom' ? mySide : 'all'

export const filterLabels = (names: CoupleNames | null): Record<SideFilter, string> => ({
  all: 'Todos',
  bride: `De ${names?.partnerA.trim() || 'la novia'}`,
  groom: names?.partnerB.trim() ? `De ${names.partnerB.trim()}` : 'Del novio',
})

// Sin acentos ni mayusculas
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

// Quien viene de parte de los dos aparece en ambos lados; quien no tiene lado cargado, solo en "Todos"
export const filterGuests = (guests: GuestCard[], filter: SideFilter, query = ''): GuestCard[] => {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return guests.filter((g) => {
    if (filter !== 'all' && g.side !== filter && g.side !== 'both') return false
    const name = plain(g.name)
    return words.every((w) => name.includes(w))
  })
}
