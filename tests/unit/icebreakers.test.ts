import { describe, expect, it } from 'vitest'
import { promptPost } from '@/lib/bot'
import { applyReaction, groupReactions, isReaction, REACTIONS, type Reaction } from '@/lib/chat'
import { icebreakers, type IcebreakerInfo } from '@/lib/icebreakers'
import { INTERESTS } from '@/lib/profile-schema'
import { currentPrompt, PARTY_PROMPTS, PROMPT_MAX } from '@/lib/prompts'

const base: IcebreakerInfo = {
  common: [], mySide: null, otherSide: null, couple: null, partnerA: 'Eva', partnerB: 'Leo', eventAt: '2027-03-21T00:00:00.000Z',
}
const at = (day: string) => new Date(`2027-03-${day}T18:00:00Z`)

describe('rompehielos', () => {
  it('siempre son tres y distintas, con cualquier interes', () => {
    for (const common of [[], ...INTERESTS.map((i) => [i])]) {
      const out = icebreakers({ ...base, common }, 'x', at('01'))
      expect(new Set(out).size, common.join()).toBe(3)
    }
  })

  it('todos los intereses tienen su frase', () => {
    const generic = icebreakers(base, 'x', at('01'))
    for (const i of INTERESTS) expect(generic, i).not.toContain(icebreakers({ ...base, common: [i] }, 'x', at('01'))[0])
  })

  it('usa el lado de cada uno', () => {
    expect(icebreakers({ ...base, mySide: 'bride', otherSide: 'bride' }, 'x', at('01'))[0]).toContain('Los dos somos del lado de Eva')
    expect(icebreakers({ ...base, mySide: 'groom', otherSide: 'bride' }, 'x', at('01'))[0]).toContain('Yo soy del lado de Leo')
    expect(icebreakers({ ...base, mySide: 'both', otherSide: 'both' }, 'x', at('01'))[0]).toBe('¿De dónde conocés a los novios?')
  })

  it('no habla de la fiesta como si ya fuera antes de tiempo, y cambia ese dia y despues', () => {
    const [before, today, after] = [at('01'), at('20'), at('25')].map((d) => icebreakers(base, 'x', d).join())
    expect(before).toContain('poner')
    expect(today).toContain('mesa')
    expect(after).toContain('Sobreviviste')
  })

  it('a los novios no les pregunta de donde conocen a los novios', () => {
    for (const couple of ['me', 'other'] as const) {
      expect(icebreakers({ ...base, couple }, 'x', at('01')).join()).not.toContain('novios')
    }
  })
})

describe('reacciones', () => {
  it('reemplaza la propia, no toca la ajena y agrupa las iguales', () => {
    let all: Reaction[] = [{ messageId: 'm', userId: 'b', emoji: '🔥' }]
    all = applyReaction(all, { messageId: 'm', userId: 'a', emoji: '😂' })
    all = applyReaction(all, { messageId: 'm', userId: 'a', emoji: '🔥' })
    expect(groupReactions(all, 'm')).toEqual([{ emoji: '🔥', count: 2 }])
    expect(applyReaction(all, { messageId: 'm', userId: 'a', emoji: null })).toHaveLength(1)
  })

  it('solo valen las de la lista', () => {
    expect(REACTIONS.every(isReaction)).toBe(true)
    expect(isReaction('💩')).toBe(false)
    expect(isReaction(null)).toBe(false)
  })
})

describe('consignas', () => {
  it('el muro ofrece la ultima, salvo que sea vieja', () => {
    const now = Date.parse('2027-03-20T00:00:00Z')
    expect(currentPrompt([{ createdAt: '2027-03-15T00:00:00Z' }], now)).not.toBeNull()
    expect(currentPrompt([{ createdAt: '2027-03-01T00:00:00Z' }], now)).toBeNull()
    expect(currentPrompt([], now)).toBeNull()
  })

  it('la mas larga entra en el epigrafe del muro', () => {
    expect(promptPost('x'.repeat(PROMPT_MAX)).caption.length).toBeLessThanOrEqual(300)
    expect(PARTY_PROMPTS.every((p) => p.length <= PROMPT_MAX)).toBe(true)
  })
})
