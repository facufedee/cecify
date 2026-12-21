import { expect, it } from 'vitest'
import { shareOrder, toShared } from '@/lib/share'

it('primero con quienes ya se habla, en el orden de las charlas; el resto como venia', () => {
  const g = ['a', 'b', 'c', 'd'].map((userId) => ({ userId }))
  expect(shareOrder(g, ['c', 'x', 'b']).map((x) => x.userId)).toEqual(['c', 'b', 'a', 'd'])
  expect(shareOrder(g, []).map((x) => x.userId)).toEqual(['a', 'b', 'c', 'd'])
})

it('sin publicacion (o borrada) no hay tarjeta', () => {
  expect(toShared({ shared_photo: null, shared_url: null, shared_author: null, shared_name: null, shared_avatar: null })).toBeNull()
})
