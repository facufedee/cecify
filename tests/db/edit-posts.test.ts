import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>

let db: Db
let ana: string
let bru: string
let caro: string
let zoe: string // de otro casamiento

const tag = (userId: string, x = 0.5) => ({ userId, x, y: 0.5 })
const post = async (caption: string, tags: unknown[] = [], mentions: string[] = []) =>
  (await q<Row>(db, `select * from create_photo(p_user => $1, p_url => '/f.jpg', p_caption => $2, p_tags => $3, p_mentions => $4)`, [ana, caption, tags, mentions]))[0]
    .new_photo_id as string
const edit = (user: string, id: string, caption: string, tags: unknown[] = [], mentions: string[] = []) =>
  q<Row>(db, 'select * from update_photo($1, $2, $3, $4, $5)', [user, id, caption, tags, mentions])
const caption = async (id: string) => (await q<Row>(db, 'select caption from photos where id = $1', [id]))[0].caption
const tagsOf = async (id: string) => (await q<Row>(db, 'select * from list_photo_tags($1, $2)', [caro, [id]])).map((t) => t.tag_user)
const mentionsOf = (viewer: string, id: string) => q<Row>(db, 'select * from list_photo_mentions($1, $2)', [viewer, [id]])
const notices = async (user: string) => (await q<Row>(db, 'select * from list_notifications($1)', [user])).map((n) => n.notification_key)

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru, caro] = [await createUser(db, 'Ana'), await createUser(db, 'Bru'), await createUser(db, 'Caro')]
  zoe = await createUser(db, 'Zoe', (await createWedding(db, 'Eva', 'Leo', 'eva.leo')).id)
})
afterAll(async () => {
  await db.close()
})

describe('mencionar en el texto', () => {
  it('guarda a quien figura con @, y le avisa', async () => {
    const id = await post('con @Bru y Caro', [], [bru, caro, zoe, ana])
    expect(await mentionsOf(caro, id)).toEqual([{ photo_id: id, mention_user: bru, mention_label: 'Bru' }])
    expect(await notices(bru)).toContain(`cm:${id}`)
    expect(await notices(caro)).not.toContain(`cm:${id}`)
    expect(await mentionsOf(zoe, id)).toEqual([])
  })

  it('etiquetado y mencionado en la misma: un solo aviso', async () => {
    const id = await post('@Bru', [tag(bru)], [bru])
    const keys = await notices(bru)
    expect(keys).toContain(`pt:${id}`)
    expect(keys).not.toContain(`cm:${id}`)
  })

  it('con un bloqueo no se ve ni avisa', async () => {
    const id = await post('@Bru', [], [bru])
    await q(db, 'insert into blocks (blocker_id, blocked_id) values ($1, $2)', [bru, ana])
    expect(await mentionsOf(caro, id)).toEqual([])
    expect(await mentionsOf(caro, await post('@Bru', [], [bru]))).toEqual([])
    expect(await notices(bru)).not.toContain(`cm:${id}`)
    await q(db, 'delete from blocks')
  })
})

describe('editar', () => {
  it('cambia el texto y las etiquetas, y devuelve solo a los nuevos', async () => {
    const id = await post('hola @Bru', [tag(bru)], [bru])
    expect(await edit(ana, id, ' chau @Bru @Caro ', [tag(bru, 0.1), tag(caro)], [bru, caro])).toEqual([{ out_tagged: [caro], out_mentioned: [caro] }])
    expect(await caption(id)).toBe('chau @Bru @Caro')
    expect(await tagsOf(id)).toEqual([bru, caro])
    expect((await q<Row>(db, 'select x from photo_tags where photo_id = $1 and user_id = $2', [id, bru]))[0].x).toBeCloseTo(0.1)
    expect(await edit(ana, id, '', [], [])).toEqual([{ out_tagged: [], out_mentioned: [] }])
    expect(await caption(id)).toBeNull()
    expect(await tagsOf(id)).toEqual([])
    expect(await mentionsOf(caro, id)).toEqual([])
  })

  it('solo la puede editar quien la publico', async () => {
    const id = await post('mia', [tag(bru)])
    expect(await edit(bru, id, 'tuya')).toEqual([])
    expect(await caption(id)).toBe('mia')
    expect(await tagsOf(id)).toEqual([bru])
  })

  it('si la persona cambio su nombre, la mencion escrita antes sigue', async () => {
    const id = await post('@Caro', [], [caro])
    await q(db, `update profiles set name = 'Carolina' where user_id = $1`, [caro])
    await edit(ana, id, 'con @Caro hoy', [], [caro])
    expect((await mentionsOf(bru, id)).map((m) => m.mention_label)).toEqual(['Caro'])
  })
})
