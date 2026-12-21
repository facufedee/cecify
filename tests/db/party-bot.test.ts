import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

let db: Db
let w: { id: string; owner: string }
let other: { id: string; owner: string }
let guest: string

beforeAll(async () => {
  db = await createDb()
  w = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  other = await createWedding(db, 'Ada', 'Teo', 'ada.teo')
  guest = await createUser(db, 'Ana', w.id)
})
afterAll(async () => {
  await db.close()
})

const setParty = (actor: string, at: string | null, bot: boolean) =>
  q<{ out_ok: boolean }>(db, 'select * from admin_set_party($1, $2, $3, $4, $5)', [actor, at, ' Salón ', '', bot])
const start = (kind: string, expected: number, wedding = w.id) =>
  q<Record<string, any>>(db, 'select * from bot_start_post($1, $2, $3, $4, $5)', [wedding, kind, expected, 'Lovi', '/bot.svg'])
const finish = (post: string) => q<{ out_photo: string }>(db, `select * from bot_finish_post($1, '/u/b.jpg', 'Faltan 3 días')`, [post])
const active = async () => (await q<Record<string, any>>(db, 'select * from bot_weddings()')).map((r) => r.out_wedding)

describe('panel', () => {
  it('un invitado no ve ni cambia nada', async () => {
    expect((await setParty(guest, '2027-03-20T21:00:00Z', true))[0].out_ok).toBe(false)
    expect(await q(db, 'select * from admin_get_party($1)', [guest])).toEqual([])
    expect(await q(db, `select * from admin_add_bot_photo($1, '/x.jpg')`, [guest])).toEqual([])
    expect(await active()).toEqual([])
  })

  it('guarda los datos; sin fecha el bot no se puede prender', async () => {
    await expect(setParty(w.owner, null, true)).rejects.toThrow()
    await setParty(w.owner, '2027-03-20T21:00:00Z', true)
    const [p] = await q<Record<string, any>>(db, 'select * from admin_get_party($1)', [w.owner])
    expect(p).toMatchObject({ out_venue: 'Salón', out_address: null, out_bot_enabled: true, out_last_post: null })
    expect(await active()).toEqual([w.id])
  })

  it('las fotos son de cada casamiento', async () => {
    const [p] = await q<{ out_id: string }>(db, `select * from admin_add_bot_photo($1, '/n1.jpg')`, [w.owner])
    await q(db, `select * from admin_add_bot_photo($1, '/n2.jpg')`, [w.owner])
    expect(await q(db, 'select * from admin_list_bot_photos($1)', [other.owner])).toEqual([])
    expect(await q(db, 'select * from admin_delete_bot_photo($1, $2)', [other.owner, p.out_id])).toEqual([])
    expect(await q(db, 'select * from admin_list_bot_photos($1)', [w.owner])).toHaveLength(2)
  })
})

describe('publicar', () => {
  it('dos corridas a la vez publican una sola; si falla se puede reintentar', async () => {
    const [post] = await start('countdown', 0)
    expect(await start('countdown', 0)).toEqual([])
    await q(db, 'select * from bot_cancel_post($1)', [post.out_post])
    const [again] = await start('countdown', 0)
    expect(await finish(again.out_post)).toHaveLength(1)
    expect(await finish(again.out_post)).toEqual([])
    const wall = await q<Record<string, any>>(db, 'select * from list_photos(p_user => $1)', [guest])
    expect(wall).toHaveLength(1)
    expect(wall[0]).toMatchObject({ author_name: 'Lovi', author_photo: '/bot.svg', caption: 'Faltan 3 días' })
  })

  it('va rotando las fotos de los novios', async () => {
    const [a] = await start('couple', 1)
    const [b] = await start('couple', 2)
    const [c] = await start('couple', 3)
    expect([a.out_photo, b.out_photo, c.out_photo]).toEqual(['/n1.jpg', '/n2.jpg', '/n1.jpg'])
  })

  it('el bot no es un invitado: no esta en la lista ni en las metricas, y no se le escribe', async () => {
    const [bot] = await q<{ id: string }>(db, 'select id from users where wedding_id = $1 and is_bot', [w.id])
    expect(await q(db, 'select * from list_guests($1)', [guest])).toEqual([])
    expect(await q(db, 'select * from start_conversation($1, $2)', [guest, bot.id])).toEqual([])
    expect((await q<Record<string, any>>(db, 'select * from admin_stats($1)', [w.owner]))[0].profiles_total).toBe(1)
  })

  it('"Publicar ahora" sirve con el bot apagado, pero la corrida diaria no lo toma', async () => {
    await setParty(w.owner, '2027-03-20T21:00:00Z', false)
    expect(await active()).toEqual([])
    expect(await q(db, 'select * from bot_weddings($1)', [w.id])).toHaveLength(1)
    expect(await q(db, 'select * from bot_weddings($1)', [other.id])).toEqual([])
  })
})
