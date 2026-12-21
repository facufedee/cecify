import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

let db: Db
let ana: string
let bru: string
let zoe: string
let conv: string

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru] = [await createUser(db, 'Ana'), await createUser(db, 'Bru')]
  const other = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  zoe = await createUser(db, 'Zoe', other.id)
  conv = (await q<{ out_id: string }>(db, 'select * from start_conversation($1, $2)', [ana, bru]))[0].out_id
})
afterAll(async () => {
  await db.close()
})

const list = async (user: string) => (await q<Record<string, any>>(db, 'select * from list_conversations($1)', [user]))[0]
const touch = async (user: string) => (await q<{ touched: boolean }>(db, 'select * from touch_presence($1)', [user]))[0].touched

describe('en linea', () => {
  it('nadie lo esta hasta que abre la app; despues lo ven en el chat y en la lista de invitados', async () => {
    expect((await list(ana)).other_online).toBe(false)
    expect(await touch(bru)).toBe(true)
    expect((await list(ana)).other_online).toBe(true)
    expect((await list(bru)).other_online).toBe(false)
    const [g] = await q<Record<string, any>>(db, 'select * from list_guests($1)', [ana])
    expect(g).toMatchObject({ out_name: 'Bru', out_online: true })
  })

  it('no reescribe si aviso recien, y pasado un rato sin avisar deja de estar en linea', async () => {
    expect(await touch(bru)).toBe(false)
    await q(db, `update users set last_seen_at = now() - interval '2 minutes' where id = $1`, [bru])
    expect((await list(ana)).other_online).toBe(false)
    expect(await touch(bru)).toBe(true)
  })
})

describe('fotos en el chat', () => {
  it('se manda una foto sola, llega con el mensaje y aparece en el listado', async () => {
    const [m] = await q<Record<string, any>>(db, 'select * from send_message($1, $2, $3, $4)', [ana, conv, '', '/u/f.jpg'])
    expect(m).toMatchObject({ msg_to: bru, msg_content: '', msg_image: '/u/f.jpg' })
    const [got] = await q<Record<string, any>>(db, 'select * from get_messages($1, $2)', [bru, conv])
    expect(got).toMatchObject({ msg_content: '', msg_image: '/u/f.jpg' })
    expect(await list(bru)).toMatchObject({ last_content: '', last_image: '/u/f.jpg', unread_count: 1 })
  })

  it('sin texto ni foto se rechaza', async () => {
    await expect(q(db, 'select * from send_message($1, $2, $3)', [ana, conv, ''])).rejects.toThrow()
  })

  it('el listado dice si el ultimo mensaje ya se leyo', async () => {
    expect((await list(ana)).last_is_read).toBe(false)
    await q(db, 'select * from mark_read($1, $2)', [bru, conv])
    expect((await list(ana)).last_is_read).toBe(true)
  })
})

describe('muro al azar', () => {
  const page = (user: string, seed: string, after: string | null = null, limit = 4) =>
    q<Record<string, any>>(db, 'select * from list_photos_shuffled($1, $2, $3, $4)', [user, seed, after, limit])
  const all = async (user: string, seed: string) => {
    const ids: string[] = []
    for (let after: string | null = null; ; ) {
      const rows = await page(user, seed, after)
      if (rows.length === 0) return ids
      ids.push(...rows.map((r) => r.photo_id))
      after = rows.at(-1)!.sort_key
    }
  }

  beforeAll(async () => {
    for (let i = 0; i < 11; i++) {
      await q(db, `insert into photos (user_id, photo_url, created_at) values ($1, $2, now() - interval '1 day')`, [bru, `/u/${i}.jpg`])
    }
    await q(db, `insert into photos (user_id, photo_url) values ($1, '/u/z.jpg')`, [zoe])
  })

  it('paginando salen todas, una sola vez, y solo las del casamiento', async () => {
    const ids = await all(ana, 'uno')
    expect(ids).toHaveLength(11)
    expect(new Set(ids).size).toBe(11)
  })

  it('la misma semilla repite el orden y otra lo cambia', async () => {
    expect(await all(ana, 'uno')).toEqual(await all(ana, 'uno'))
    expect(await all(ana, 'uno')).not.toEqual(await all(ana, 'dos'))
  })

  it('lo que uno acaba de publicar va primero para uno, no para los demas', async () => {
    const [p] = await q<{ new_photo_id: string }>(db, `select * from create_photo($1, '/u/ana.jpg', '')`, [ana])
    for (const seed of ['uno', 'dos', 'tres']) expect((await all(ana, seed))[0]).toBe(p.new_photo_id)
    const firsts = await Promise.all(['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'].map(async (s) => (await all(bru, s))[0]))
    expect(new Set(firsts).size).toBeGreaterThan(1)
  })

  it('no muestra las de alguien con un bloqueo', async () => {
    await q(db, 'select * from block_user($1, $2)', [ana, bru])
    expect(await all(ana, 'uno')).toHaveLength(1)
  })
})
