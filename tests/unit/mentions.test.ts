import { describe, expect, it } from 'vitest'
import type { GuestCard } from '@/lib/guest-directory'
import { mentionedIds, mentionQuery, parseMentions, splitMentions, suggestGuests, uniqueNames } from '@/lib/mentions'

const guest = (userId: string, name: string): GuestCard => ({ userId, name, photo: '', side: null, online: false, isNew: false })
const people = [{ userId: 'a', name: 'Ana' }, { userId: 'am', name: 'Ana María' }]

describe('splitMentions', () => {
  it('separa las menciones y no pierde texto', () => {
    const text = 'Con @Ana, y @Ana María!'
    const parts = splitMentions(text, people)
    expect(parts).toEqual([{ text: 'Con ' }, { text: '@Ana', userId: 'a' }, { text: ', y ' }, { text: '@Ana María', userId: 'am' }, { text: '!' }])
    expect(parts.map((p) => p.text).join('')).toBe(text)
  })

  it('ni parte de otra palabra, ni un mail, ni alguien que no esta', () => {
    for (const text of ['@Anabel', 'yo@Ana', '@Leo', 'Ana']) expect(splitMentions(text, people)).toEqual([{ text }])
  })

  it('mentionedIds no repite; con nombres iguales gana el primero', () => {
    expect(mentionedIds('@Ana @Ana', [...people, { userId: 'a2', name: 'Ana' }])).toEqual(['a'])
  })
})

it('uniqueNames deja afuera los nombres repetidos', () => {
  expect(uniqueNames([guest('1', 'Ana'), guest('2', 'Ana '), guest('3', 'Leo')])).toEqual([{ userId: '3', name: 'Leo' }])
})

describe('mientras se escribe', () => {
  it('mentionQuery lee lo que hay entre el @ y el cursor', () => {
    expect(mentionQuery('hola @', 6)).toEqual({ at: 5, query: '' })
    expect(mentionQuery('hola @Ana M chau', 11)).toEqual({ at: 5, query: 'Ana M' })
    for (const [text, caret] of [['hola', 4], ['a@b', 3], ['@ ana', 5], ['@ana\nx', 6], ['@ana', 0]] as const) expect(mentionQuery(text, caret)).toBeNull()
  })

  it('suggestGuests busca sin acentos y deja de ofrecer cuando el nombre ya termino', () => {
    const guests = [guest('1', 'Ana'), guest('2', 'Ana María'), guest('3', 'José Mariani')]
    const ids = (query: string) => suggestGuests(guests, query).map((g) => g.userId)
    expect(ids('')).toEqual(['1', '2', '3'])
    expect(ids('mari')).toEqual(['2', '3'])
    expect(ids('jose')).toEqual(['3'])
    expect(ids('ana ')).toEqual(['2'])
    expect(ids('Ana y todos')).toEqual([])
  })
})

it('parseMentions', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  expect(parseMentions(undefined)).toEqual([])
  expect(parseMentions([id])).toEqual([id])
  for (const bad of ['x', ['x'], [null], Array(21).fill(id)]) expect(parseMentions(bad)).toBeNull()
})
