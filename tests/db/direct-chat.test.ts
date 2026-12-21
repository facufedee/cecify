import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

let db: Db
let ana: string
let bru: string
let caro: string
let foreign: string

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru, caro] = [await createUser(db, 'Ana'), await createUser(db, 'Bru'), await createUser(db, 'Caro')]
  const other = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  foreign = await createUser(db, 'Zoe', other.id)
  await q(db, `update profiles set side = 'bride' where user_id = $1`, [ana])
})
afterAll(async () => {
  await db.close()
})

const start = async (from: string, to: string) =>
  (await q<{ out_id: string }>(db, 'select * from start_conversation($1, $2)', [from, to]))[0]?.out_id
const send = (from: string, conv: string, text: string) =>
  q(db, 'select * from send_message($1, $2, $3)', [from, conv, text])
const conversations = (user: string) => q<Record<string, any>>(db, 'select * from list_conversations($1)', [user])
const guests = (user: string) => q<Record<string, any>>(db, 'select * from list_guests($1)', [user])

describe('list_guests', () => {
  it('trae a los demas invitados del casamiento, en orden y con su lado', async () => {
    expect((await guests(bru)).map((g) => [g.out_name, g.out_side])).toEqual([['Ana', 'bride'], ['Caro', null]])
  })

  it('incluye a quien eligio solo compartir momentos', async () => {
    await q(db, 'update profiles set wants_match = false where user_id = $1', [caro])
    expect((await guests(ana)).map((g) => g.out_name)).toContain('Caro')
    await q(db, 'update profiles set wants_match = true where user_id = $1', [caro])
  })
})

describe('start_conversation', () => {
  it('abre un chat sin match, una sola vez por par y sin importar quien empieza', async () => {
    const conv = await start(ana, bru)
    expect(conv).toBeTruthy()
    expect(await start(bru, ana)).toBe(conv)
    expect(await send(ana, conv, 'hola')).toHaveLength(1)
    expect((await q<{ out_count: number }>(db, 'select * from unread_total($1)', [bru]))[0].out_count).toBe(1)
  })

  it('sin match no muestra el contacto de la otra persona', async () => {
    const [row] = await conversations(bru)
    expect(row).toMatchObject({ other_name: 'Ana', match_id: null, other_contact: null, last_content: 'hola' })
  })

  it('no abre nada con uno mismo ni con alguien de otro casamiento', async () => {
    expect(await start(ana, ana)).toBeUndefined()
    expect(await start(ana, foreign)).toBeUndefined()
    expect(await conversations(foreign)).toEqual([])
  })

  it('si despues hay match, sigue la misma conversacion y aparece el contacto', async () => {
    const conv = await start(ana, bru)
    await q(db, `select * from record_swipe($1, $2, 'like')`, [ana, bru])
    const [m] = await q<{ match_row_id: string }>(db, `select * from record_swipe($1, $2, 'like')`, [bru, ana])
    expect(await q(db, 'select * from conversation_for_match($1)', [m.match_row_id])).toEqual([{ out_id: conv }])
    const [row] = await conversations(ana)
    expect(row).toMatchObject({ conversation_id: conv, match_id: m.match_row_id, last_content: 'hola' })
    expect(row.other_contact.instagram).toBe('ig_Bru')
  })

  it('con un match ya hecho devuelve su conversacion', async () => {
    const [row] = await conversations(ana)
    expect(await start(ana, bru)).toBe(row.conversation_id)
  })
})

describe('bloqueos y cuentas eliminadas', () => {
  it('bloquear borra el chat sin match, saca a la persona de la lista e impide abrir otro (en los dos sentidos)', async () => {
    const conv = await start(ana, caro)
    await send(ana, conv, 'hola Caro')
    await q(db, 'select * from block_user($1, $2)', [caro, ana])
    expect(await q(db, 'select 1 from conversations where id = $1', [conv])).toEqual([])
    expect(await start(ana, caro)).toBeUndefined()
    expect(await start(caro, ana)).toBeUndefined()
    expect((await guests(ana)).map((g) => g.out_name)).toEqual(['Bru'])
    expect((await guests(caro)).map((g) => g.out_name)).toEqual(['Bru'])
  })

  it('eliminar una cuenta con un chat sin match borra tambien el chat', async () => {
    const conv = await start(bru, caro)
    await send(bru, conv, 'hola')
    await q(db, 'delete from users where id = $1', [caro])
    expect(await q(db, 'select 1 from conversations where id = $1', [conv])).toEqual([])
  })
})
