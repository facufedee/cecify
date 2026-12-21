import { expect, it } from 'vitest'
import { formatLastSeen } from '@/lib/format'
import { keepNew, type GuestCard } from '@/lib/guest-directory'

it('ultima vez en linea', () => {
  const now = new Date(2027, 2, 20, 15, 0)
  const ago = (min: number) => formatLastSeen(new Date(now.getTime() - min * 60_000).toISOString(), now)
  expect(ago(0)).toBe('Últ. vez hace 1 min')
  expect(ago(59)).toBe('Últ. vez hace 59 min')
  expect(ago(120)).toContain('Últ. vez hoy')
  expect(ago(20 * 60)).toContain('Últ. vez ayer')
  expect(ago(5 * 24 * 60)).toMatch(/^Últ\. vez el 15/)
})

it('quien figuraba como nuevo lo sigue siendo al recargar la lista', () => {
  const g = (userId: string, isNew: boolean): GuestCard => ({ userId, name: userId, photo: '', side: null, online: false, isNew })
  expect(keepNew([g('a', true), g('b', false)], [g('a', false), g('b', false), g('c', true)]).map((x) => x.isNew)).toEqual([true, false, true])
  expect(keepNew(null, [g('a', false)])[0].isNew).toBe(false)
})
