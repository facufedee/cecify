import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>

let db: Db
let ana: string
let bru: string
let caro: string // autora de la publicacion
let zoe: string // de otro casamiento
let conv: string
let photo: string

const post = async (user: string, url: string) =>
  (await q<{ new_photo_id: string }>(db, `select * from create_photo($1, $2, '')`, [user, url]))[0].new_photo_id
const share = async (from: string, id: string) =>
  (await q<Row>(db, `select * from send_message(p_from => $1, p_conversation => $2, p_content => 'compartida', p_shared => $3)`, [from, conv, id]))[0]
const last = async (user: string) => (await q<Row>(db, 'select * from get_messages($1, $2)', [user, conv])).at(-1)!
const toStory = (user: string, id: string, text = '') => q<Row>(db, 'select * from share_photo_to_story($1, $2, $3)', [user, id, text])
const stories = (user: string, author: string) => q<Row>(db, 'select * from list_stories($1, $2)', [user, author])
const rings = async (user: string) => (await q<Row>(db, 'select * from list_story_rings($1)', [user])).map((r) => r.author_id)
const block = (a: string, b: string) => q(db, 'insert into blocks (blocker_id, blocked_id) values ($1, $2)', [a, b])
const unblock = () => q(db, 'delete from blocks')

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru, caro] = [await createUser(db, 'Ana'), await createUser(db, 'Bru'), await createUser(db, 'Caro')]
  const other = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  zoe = await createUser(db, 'Zoe', other.id)
  conv = (await q<{ out_id: string }>(db, 'select * from start_conversation($1, $2)', [ana, bru]))[0].out_id
  photo = await post(caro, '/caro.jpg')
})
afterAll(async () => {
  await db.close()
})

describe('por mensaje', () => {
  const card = () => ({ shared_photo: photo, shared_url: '/caro.jpg', shared_author: caro, shared_name: 'Caro', shared_avatar: '/av-Caro.jpg' })

  it('llega con la foto y quien la subio, al enviarla y al leerla', async () => {
    expect(await share(ana, photo)).toMatchObject({ msg_to: bru, ...card() })
    expect(await last(bru)).toMatchObject(card())
  })

  it('un mensaje comun no trae ninguna', async () => {
    await q(db, `select * from send_message($1, $2, 'hola')`, [ana, conv])
    expect(await last(bru)).toMatchObject({ msg_content: 'hola', shared_photo: null, shared_name: null })
  })

  it('no se puede compartir una de otro casamiento', async () => {
    expect((await share(ana, await post(zoe, '/zoe.jpg'))).shared_photo).toBeNull()
  })

  it('quien tiene un bloqueo con la autora no la ve, ni en vivo ni despues', async () => {
    await block(bru, caro)
    expect((await share(ana, photo)).shared_photo).toBeNull()
    expect((await last(bru)).shared_photo).toBeNull()
    expect((await last(ana)).shared_photo).toBe(photo)
    await unblock()
  })
})

describe('en la historia', () => {
  it('la ven los demas, con su autora y el texto', async () => {
    expect(await toStory(ana, photo, ' mirá ')).toHaveLength(1)
    const [s] = await stories(bru, ana)
    expect(s).toMatchObject({ photo_url: '/caro.jpg', caption: 'mirá', shared_photo: photo, shared_author: caro, shared_name: 'Caro' })
    expect(await rings(bru)).toContain(ana)
    expect(await stories(zoe, ana)).toEqual([])
  })

  it('una comun no trae publicacion', async () => {
    await q(db, `select * from create_story($1, '/h.jpg', '')`, [bru])
    expect((await stories(ana, bru))[0]).toMatchObject({ shared_photo: null, shared_name: null })
  })

  it('no se puede con una de otro casamiento ni de alguien con quien hay un bloqueo', async () => {
    expect(await toStory(zoe, photo)).toEqual([])
    await block(caro, bru)
    expect(await toStory(bru, photo)).toEqual([])
    expect(await stories(bru, ana)).toEqual([])
    expect(await rings(bru)).not.toContain(ana)
    await unblock()
  })
})

it('al borrar la publicacion, el mensaje queda sin ella y la historia desaparece', async () => {
  await share(ana, photo)
  expect(await q(db, 'select * from delete_photo($1, $2)', [caro, photo])).toHaveLength(1)
  expect(await last(bru)).toMatchObject({ msg_content: 'compartida', shared_photo: null })
  expect(await stories(bru, ana)).toEqual([])
})
