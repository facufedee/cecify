import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>

let db: Db
let ana: string
let bru: string
let caro: string
let zoe: string // de otro casamiento

const tag = (userId: string, x = 0.5, y = 0.25) => ({ userId, x, y })
const post = async (user: string, tags: unknown[]) =>
  (await q<Row>(db, `select * from create_photo(p_user => $1, p_url => '/f.jpg', p_caption => '', p_tags => $2)`, [user, tags]))[0].new_photo_id as string
const tagsOf = (viewer: string, photo: string) => q<Row>(db, 'select * from list_photo_tags($1, $2)', [viewer, [photo]])
const tagged = async (viewer: string, target: string) =>
  (await q<Row>(db, 'select * from list_tagged_photos($1, $2)', [viewer, target])).map((r) => r.photo_id)
const story = async (user: string, mentions: unknown[]) =>
  (await q<Row>(db, `select * from create_story(p_user => $1, p_url => '/h.jpg', p_caption => 'hola', p_mentions => $2)`, [user, mentions]))[0].new_story_id as string
const mentions = async (viewer: string, author: string, id: string) =>
  (await q<Row>(db, 'select * from list_story_mentions($1, $2)', [viewer, author])).filter((m) => m.story_id === id).map((m) => m.tag_user)
const stories = (viewer: string, author: string) => q<Row>(db, 'select * from list_stories($1, $2)', [viewer, author])
const reshare = (user: string, id: string) => q<Row>(db, 'select * from reshare_story($1, $2)', [user, id])
const rings = async (viewer: string) => (await q<Row>(db, 'select * from list_story_rings($1)', [viewer])).map((r) => r.author_id)
const notices = async (user: string) => (await q<Row>(db, 'select * from list_notifications($1)', [user])).map((n) => n.notification_key)
const block = (a: string, b: string) => q(db, 'insert into blocks (blocker_id, blocked_id) values ($1, $2)', [a, b])
const unblock = () => q(db, 'delete from blocks')

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru, caro] = [await createUser(db, 'Ana'), await createUser(db, 'Bru'), await createUser(db, 'Caro')]
  zoe = await createUser(db, 'Zoe', (await createWedding(db, 'Eva', 'Leo', 'eva.leo')).id)
})
afterAll(async () => {
  await db.close()
})

describe('etiquetas en publicaciones', () => {
  it('guarda a quien y donde, y le avisa', async () => {
    const id = await post(ana, [tag(bru)])
    expect(await tagsOf(caro, id)).toEqual([{ photo_id: id, tag_user: bru, tag_name: 'Bru', tag_x: 0.5, tag_y: 0.25 }])
    expect(await tagged(caro, bru)).toEqual([id])
    expect(await notices(bru)).toContain(`pt:${id}`)
    expect(await notices(caro)).not.toContain(`pt:${id}`)
  })

  it('ignora repetidos, a uno mismo y a alguien de otro casamiento', async () => {
    const id = await post(ana, [tag(bru), tag(bru, 0.1, 0.1), tag(ana), tag(zoe)])
    expect((await tagsOf(ana, id)).map((t) => t.tag_user)).toEqual([bru])
    expect(await tagsOf(zoe, id)).toEqual([])
    expect(await tagged(zoe, bru)).toEqual([])
  })

  it('una posicion fuera de la foto no se guarda', async () => {
    await expect(post(ana, [tag(bru, 1.5)])).rejects.toThrow()
  })

  it('con un bloqueo no se puede etiquetar, y las que habia dejan de verse', async () => {
    const id = await post(ana, [tag(bru), tag(caro)])
    await block(bru, ana)
    expect(await tagsOf(caro, await post(ana, [tag(bru)]))).toEqual([])
    expect((await tagsOf(caro, id)).map((t) => t.tag_user)).toEqual([caro])
    expect(await tagged(caro, bru)).toEqual([])
    expect(await notices(bru)).not.toContain(`pt:${id}`)
    await unblock()
  })

  it('cada uno puede quitarse, y solo a si mismo', async () => {
    const id = await post(ana, [tag(bru), tag(caro)])
    expect(await q(db, 'select * from remove_photo_tag($1, $2)', [bru, id])).toHaveLength(1)
    expect(await q(db, 'select * from remove_photo_tag($1, $2)', [bru, id])).toHaveLength(0)
    expect((await tagsOf(ana, id)).map((t) => t.tag_user)).toEqual([caro])
    expect(await notices(bru)).not.toContain(`pt:${id}`)
  })
})

describe('menciones en historias', () => {
  it('se ven, avisan, y solo la persona mencionada la puede sumar a la suya', async () => {
    const id = await story(ana, [tag(bru), tag(zoe)])
    expect(await mentions(caro, ana, id)).toEqual([bru])
    expect(await notices(bru)).toContain(`sm:${id}`)

    expect(await reshare(caro, id)).toEqual([])
    const [first] = await reshare(bru, id)
    expect(await reshare(bru, id)).toEqual([first]) // repetirlo no la duplica

    const mine = await stories(caro, bru)
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ story_id: first.new_story_id, photo_url: '/h.jpg', origin_author: ana, origin_name: 'Ana', origin_caption: 'hola' })
    expect((await stories(bru, ana)).find((s) => s.story_id === id)).toMatchObject({ reshared_by_me: true, origin_author: null, origin_name: null })
    expect((await stories(caro, ana)).find((s) => s.story_id === id)!.reshared_by_me).toBe(false)
  })

  it('quien tiene un bloqueo con la autora original no la ve', async () => {
    await block(caro, ana)
    expect(await stories(caro, bru)).toEqual([])
    expect(await rings(caro)).not.toContain(bru)
    await unblock()
    expect(await rings(caro)).toContain(bru)
  })

  it('no se puede sumar una vencida ni con un bloqueo', async () => {
    const id = await story(ana, [tag(caro)])
    await block(ana, caro)
    expect(await reshare(caro, id)).toEqual([])
    await unblock()
    await q(db, `update stories set expires_at = now() - interval '1 minute' where id = $1`, [id])
    expect(await reshare(caro, id)).toEqual([])
  })

  it('al borrar la original se va tambien la que la sumaba', async () => {
    const id = await story(caro, [tag(ana)])
    await reshare(ana, id)
    const before = (await stories(bru, ana)).length
    await q(db, 'select * from delete_story($1, $2)', [caro, id])
    expect(await stories(bru, ana)).toHaveLength(before - 1)
  })
})
