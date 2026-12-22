import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetScreens, readScreen, saveScreen, updateScreen } from '@/lib/screen-cache'

let token: string | null = null
const login = (userId: string) => {
  token = `x.${btoa(JSON.stringify({ userId }))}.x`
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', { getItem: () => token })
  login('ana')
  forgetScreens()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('screen-cache', () => {
  it('recuerda lo ultimo y lo vence', () => {
    saveScreen('wall', { n: 1 })
    updateScreen<{ n: number }>('wall', (w) => ({ n: w.n + 1 }))
    expect(readScreen('wall', 1000)).toEqual({ n: 2 })
    vi.advanceTimersByTime(1001)
    expect(readScreen('wall', 1000)).toBeNull()
  })

  it('otra cuenta no ve lo de la anterior, ni al volver', () => {
    saveScreen('guests', ['x'])
    login('beto')
    expect(readScreen('guests')).toBeNull()
    login('ana')
    expect(readScreen('guests')).toBeNull()
  })

  it('sin sesion no guarda nada', () => {
    token = null
    saveScreen('guests', ['x'])
    expect(readScreen('guests')).toBeNull()
  })
})
