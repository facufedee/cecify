import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { buildPost, daysUntil, nextPost, type BotInput, type BotKind } from '@/lib/bot'
import { renderPost } from '@/lib/bot-image'

const EVENT = '2027-03-21T00:00:00.000Z' // sabado 20/3 a las 21 en Argentina
const DAY = 86_400_000
const base: BotInput = {
  partnerA: 'Eva', partnerB: 'Leo', eventAt: EVENT, venue: 'Salón Azul', address: 'Ruta 8 km 50', posts: 0, lastPostAt: null, photos: 3,
}
const noon = (daysLeft: number) => new Date(Date.parse('2027-03-20T15:00:00.000Z') - daysLeft * DAY)

// Corre el bot todos los dias desde `from` dias antes y anota que publico
const simulate = (from: number, over: Partial<BotInput> = {}) => {
  const w = { ...base, ...over }
  const out: { left: number; kind: BotKind; caption: string }[] = []
  for (let left = from; left >= -5; left--) {
    const now = noon(left)
    const post = nextPost(w, now)
    if (!post) continue
    out.push({ left, kind: post.kind, caption: post.caption })
    w.posts++
    w.lastPostAt = now.toISOString()
  }
  return out
}

describe('cuando publica', () => {
  it('cuenta los dias en la hora de Argentina', () => {
    expect(daysUntil(EVENT, new Date('2027-03-21T01:00:00Z'))).toBe(0)
    expect(daysUntil(EVENT, new Date('2027-03-20T02:00:00Z'))).toBe(1)
  })

  it('cada dos o tres dias, y siempre el dia anterior, el de la boda y el siguiente; despues se calla', () => {
    const posts = simulate(60)
    const gaps = posts.slice(1).map((p, i) => posts[i].left - p.left)
    expect(new Set(gaps.slice(0, -4))).toEqual(new Set([2, 3]))
    expect(posts.slice(-3).map((p) => [p.left, p.kind])).toEqual([[1, 'eve'], [0, 'today'], [-1, 'thanks']])
  })

  it('dos veces el mismo dia no repite, salvo "Publicar ahora"', () => {
    const w = { ...base, posts: 1, lastPostAt: noon(30).toISOString() }
    expect(nextPost(w, noon(30))).toBeNull()
    expect(nextPost(w, noon(30), true)).not.toBeNull()
    expect(nextPost(w, noon(-3), true)).toBeNull()
  })
})

describe('que publica', () => {
  it('sin fotos ni lugar usa lo demas', () => {
    const kinds = new Set(simulate(60, { photos: 0, venue: null, address: null }).map((p) => p.kind))
    expect(kinds.has('couple')).toBe(false)
    expect(kinds.has('venue')).toBe(false)
    expect(kinds.has('question')).toBe(true)
  })

  it('no repite pie de foto de los novios en dos meses', () => {
    const couple = simulate(60).filter((p) => p.kind === 'couple').map((p) => p.caption.split('\n')[0])
    expect(couple.length).toBeGreaterThan(3)
    expect(new Set(couple).size).toBe(couple.length)
  })

  it('da la fecha, la hora y el lugar bien, y entra en el muro aun con los datos mas largos', () => {
    expect(buildPost(base, 'venue', noon(10)).caption).toContain('Salón Azul (Ruta 8 km 50)')
    expect(buildPost(base, 'date', noon(10)).caption).toMatch(/Sábado, 20 de marzo a las 21:00/)
    expect(buildPost(base, 'countdown', noon(10)).big).toBe('Faltan 10 días')
    const long = { ...base, partnerA: 'A'.repeat(60), partnerB: 'B'.repeat(60), venue: 'V'.repeat(100), address: 'D'.repeat(160) }
    for (const kind of ['countdown', 'couple', 'venue', 'date', 'question', 'eve', 'today', 'thanks'] as const) {
      expect(buildPost(long, kind, noon(10)).caption.length, kind).toBeLessThanOrEqual(300)
    }
  })
})

describe('la imagen', () => {
  it('sale un JPEG vertical, con y sin foto', async () => {
    const photo = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#88aacc' } }).jpeg().toBuffer()
    for (const img of [await renderPost(buildPost(base, 'countdown', noon(10)), 0), await renderPost(buildPost(base, 'couple', noon(10)), 1, photo)]) {
      expect(await sharp(img).metadata()).toMatchObject({ format: 'jpeg', width: 1080, height: 1350 })
    }
  })
})
