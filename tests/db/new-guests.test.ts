import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDb, createUser, createWedding, migratedWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>
let db: Db
let ana: string
let bru: string
let other: string

const count = async (user: string) => (await q<Row>(db, 'select * from count_new_guests($1)', [user]))[0].out_count
const fresh = async (user: string) =>
  (await q<Row>(db, 'select * from list_guests($1)', [user])).filter((g) => g.out_new).map((g) => g.out_name)

beforeAll(async () => {
  db = await createDb()
  bru = await createUser(db, 'Bru')
  ana = await createUser(db, 'Ana')
  other = (await createWedding(db, 'Eva', 'Leo', 'eva.leo')).id
})
afterAll(async () => {
  await db.close()
})

it('quien ya estaba no es nuevo; quien entra despues si, hasta mirar la lista', async () => {
  expect(await count(ana)).toBe(0)
  const caro = await createUser(db, 'Caro', (await migratedWedding(db)).id)
  await createUser(db, 'Zoe', other)
  expect(await fresh(ana)).toEqual(['Caro'])
  expect(await count(ana)).toBe(1)
  expect(await count(caro)).toBe(0)

  await q(db, 'select * from mark_guests_seen($1)', [ana])
  expect(await count(ana)).toBe(0)
  expect(await count(bru)).toBe(2) // para Bru, Ana y Caro siguen siendo nuevas
})

it('el chat dice cuando estuvo la otra persona por ultima vez', async () => {
  await q(db, 'select * from start_conversation($1, $2)', [ana, bru])
  const seen = async () => (await q<Row>(db, 'select * from list_conversations($1)', [ana]))[0]
  expect(await seen()).toMatchObject({ other_online: false, other_last_seen: null })
  await q(db, `update users set last_seen_at = now() - interval '3 hours' where id = $1`, [bru])
  const row = await seen()
  expect(row.other_online).toBe(false)
  expect(Date.now() - new Date(row.other_last_seen).getTime()).toBeGreaterThan(2.9 * 3_600_000)
})
