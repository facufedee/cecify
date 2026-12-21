import { describe, expect, it } from 'vitest'
import { defaultFilter, filterGuests, filterLabels, type GuestCard } from '@/lib/guest-directory'

const guest = (name: string, side: GuestCard['side']): GuestCard => ({ userId: name, name, photo: '', side })
const GUESTS = [guest('Ana Pérez', 'bride'), guest('Bruno', 'groom'), guest('Caro', 'both'), guest('Dani', null)]
const names = (list: GuestCard[]) => list.map((g) => g.name)

describe('filterGuests', () => {
  it('cada lado incluye a los que vienen de parte de los dos', () => {
    expect(names(filterGuests(GUESTS, 'bride'))).toEqual(['Ana Pérez', 'Caro'])
    expect(names(filterGuests(GUESTS, 'groom'))).toEqual(['Bruno', 'Caro'])
  })

  it('"Todos" incluye a quien no tiene lado cargado', () => {
    expect(filterGuests(GUESTS, 'all')).toHaveLength(4)
  })

  it('busca por nombre sin acentos ni mayusculas, dentro del lado elegido', () => {
    expect(names(filterGuests(GUESTS, 'all', ' PEREZ ana '))).toEqual(['Ana Pérez'])
    expect(filterGuests(GUESTS, 'groom', 'ana')).toEqual([])
  })
})

describe('filtro inicial y etiquetas', () => {
  it('abre en el lado de quien mira', () => {
    expect([defaultFilter('bride'), defaultFilter('groom'), defaultFilter('both'), defaultFilter(null)]).toEqual([
      'bride', 'groom', 'all', 'all',
    ])
  })

  it('usa los nombres de la pareja y, mientras cargan, textos neutros', () => {
    expect(filterLabels({ partnerA: 'Cecilia', partnerB: 'Lucas' })).toEqual({
      all: 'Todos', bride: 'De Cecilia', groom: 'De Lucas',
    })
    expect(filterLabels(null)).toEqual({ all: 'Todos', bride: 'De la novia', groom: 'Del novio' })
  })
})
