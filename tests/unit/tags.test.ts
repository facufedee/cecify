import { describe, expect, it } from 'vitest'
import { clampMention, MENTION_AREA, parseTags } from '@/lib/tags'

const userId = '11111111-1111-4111-8111-111111111111'

describe('parseTags', () => {
  it('sin etiquetas es una lista vacia', () => {
    expect(parseTags(undefined, 5)).toEqual([])
    expect(parseTags([], 5)).toEqual([])
  })

  it('deja solo a la persona y la posicion', () => {
    expect(parseTags([{ userId, x: 0, y: 1, name: 'Ana' }], 5)).toEqual([{ userId, x: 0, y: 1 }])
  })

  it.each([
    ['no es una lista', { userId }],
    ['persona invalida', [{ userId: 'x', x: 0, y: 0 }]],
    ['sin posicion', [{ userId }]],
    ['fuera de la foto', [{ userId, x: 1.1, y: 0 }]],
    ['no es un numero', [{ userId, x: NaN, y: 0 }]],
    ['nula', [null]],
    ['demasiadas', Array(6).fill({ userId, x: 0, y: 0 })],
  ])('rechaza: %s', (_name, raw) => {
    expect(parseTags(raw, 5)).toBeNull()
  })
})

it('las menciones no quedan bajo el encabezado ni la barra para responder', () => {
  expect(clampMention(-1, 2)).toEqual({ x: MENTION_AREA.left, y: MENTION_AREA.bottom })
  expect(clampMention(0.5, 0.4)).toEqual({ x: 0.5, y: 0.4 })
})
