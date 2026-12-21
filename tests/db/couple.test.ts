import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { coupleFirst, coupleLabelOf, type CoupleMember } from '@/lib/couple'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

let db: Db
let w: { id: string; owner: string }
let other: { id: string; owner: string }
let eva: string
let leo: string
let foreign: string

beforeAll(async () => {
  db = await createDb()
  w = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  other = await createWedding(db, 'Ada', 'Teo', 'ada.teo')
  eva = await createUser(db, 'Eva', w.id)
  leo = await createUser(db, 'Leo', w.id)
  foreign = await createUser(db, 'Ana', other.id)
})
afterAll(async () => {
  await db.close()
})

const set = async (actor: string, a: string | null, b: string | null, la = 'novia', lb = 'novio') =>
  (await q<{ out_status: string }>(db, 'select * from admin_set_couple($1, $2, $3, $4, $5)', [actor, a, la, b, lb]))[0].out_status
const couple = (user: string) => q<Record<string, any>>(db, 'select * from wedding_couple($1)', [user])

describe('novios', () => {
  it('un invitado no puede ponerse la insignia ni ver la lista para elegir', async () => {
    expect(await set(eva, eva, null)).toBe('forbidden')
    expect(await q(db, 'select * from admin_list_people($1)', [eva])).toEqual([])
    expect(await couple(eva)).toEqual([])
  })

  it('no se puede elegir a alguien de otro casamiento ni dos veces a la misma persona', async () => {
    expect(await set(w.owner, foreign, null)).toBe('invalid')
    expect(await set(w.owner, eva, eva)).toBe('invalid')
    expect(await couple(eva)).toEqual([])
  })

  it('los ven los invitados de ese casamiento y nadie mas', async () => {
    expect(await set(w.owner, eva, leo)).toBe('ok')
    expect((await couple(leo)).map((r) => [r.out_partner, r.out_user, r.out_label])).toEqual([
      ['a', eva, 'novia'],
      ['b', leo, 'novio'],
    ])
    expect(await couple(foreign)).toEqual([])
  })

  it('pueden ser dos novias, y si se borra una cuenta se va su insignia', async () => {
    expect(await set(w.owner, eva, leo, 'novia', 'novia')).toBe('ok')
    await q(db, 'delete from users where id = $1', [leo])
    expect((await couple(eva)).map((r) => r.out_user)).toEqual([eva])
  })
})

describe('insignia', () => {
  const members: CoupleMember[] = [{ partner: 'a', userId: 'u1', profileId: 'p1', label: 'novia' }]

  it('sirve el id de usuario o el de perfil; el resto no lleva nada', () => {
    expect(coupleLabelOf(members, 'u1')).toBe('Novia')
    expect(coupleLabelOf(members, 'p1')).toBe('Novia')
    expect(coupleLabelOf(members, 'u2')).toBeNull()
    expect(coupleLabelOf(undefined, 'u1')).toBeNull()
    expect(coupleLabelOf(members, undefined)).toBeNull()
  })

  it('los novios van primero y el resto no cambia de orden', () => {
    const people = ['u3', 'u2', 'u1'].map((userId) => ({ userId }))
    expect(coupleFirst(people, members).map((p) => p.userId)).toEqual(['u1', 'u3', 'u2'])
    expect(coupleFirst(people, undefined)).toEqual(people)
  })
})
