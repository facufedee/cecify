import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, migratedWedding, q, wait, type Db } from '../helpers/db'

let db: Db
let ana: string // duena de la foto
let bob: string
let cai: string
let eva: string // de otro casamiento
let photo: string

const call = <T = Record<string, any>>(sql: string, params: unknown[] = []) => q<T>(db, sql, params)
const comment = (user: string, text: string, replyTo: string | null = null, p = photo) =>
  call('select * from add_comment($1, $2, $3, $4)', [user, p, text, replyTo])
const comments = (viewer: string) => call('select * from list_comments($1, $2)', [viewer, photo])
const likeComment = (user: string, id: string) => call('select * from toggle_comment_like($1, $2)', [user, id])
const likePhoto = (user: string) => call('select * from toggle_photo_like($1, $2)', [user, photo])
const list = (user: string) => call('select * from list_notifications($1)', [user])
const fresh = async (user: string) => (await call<{ total: number }>('select * from count_new_notifications($1)', [user]))[0].total
const block = (a: string, b: string) => call('select * from block_user($1, $2)', [a, b])

beforeAll(async () => {
  db = await createDb()
  const A = await migratedWedding(db)
  const B = await createWedding(db, 'Marta', 'Pedro', 'marta-pedro')
  ;[ana, bob, cai] = [await createUser(db, 'Ana', A.id), await createUser(db, 'Bob', A.id), await createUser(db, 'Cai', A.id)]
  eva = await createUser(db, 'Eva', B.id)
})
beforeEach(async () => {
  await call('delete from photos')
  await call('delete from stories')
  await call('delete from blocks')
  ;[{ id: photo }] = await call(`insert into photos (user_id, photo_url) values ($1, '/a.jpg') returning id`, [ana])
})
afterAll(async () => {
  await db.close()
})

describe('respuestas a comentarios', () => {
  it('quedan en el hilo y dicen a quien avisar', async () => {
    const [root] = await comment(bob, 'linda')
    expect(root).toMatchObject({ out_parent: null, out_reply_to: null })
    const [reply] = await comment(ana, 'gracias', root.comment_id)
    expect(reply).toMatchObject({ out_parent: root.comment_id, out_reply_to: bob, out_reply_to_name: null })
  })

  it('responder a una respuesta sigue en el mismo hilo y nombra a la persona', async () => {
    const [root] = await comment(bob, 'linda')
    const [r1] = await comment(ana, 'gracias', root.comment_id)
    const [r2] = await comment(cai, 'de nada', r1.comment_id)
    expect(r2).toMatchObject({ out_parent: root.comment_id, out_reply_to: ana, out_reply_to_name: 'Ana' })
    expect((await comments(bob)).map((c) => [c.body, c.parent_id, c.reply_to_name])).toEqual([
      ['linda', null, null],
      ['gracias', root.comment_id, null],
      ['de nada', root.comment_id, 'Ana'],
    ])
  })

  it('no se puede responder a un comentario de otra foto, inexistente, ni con un bloqueo', async () => {
    const [{ id: other }] = await call(`insert into photos (user_id, photo_url) values ($1, '/b.jpg') returning id`, [ana])
    const [far] = await comment(bob, 'otra', null, other)
    expect(await comment(cai, 'x', far.comment_id)).toHaveLength(0)
    expect(await comment(cai, 'x', '00000000-0000-0000-0000-000000000000')).toHaveLength(0)
    const [root] = await comment(bob, 'linda')
    await block(bob, cai)
    expect(await comment(cai, 'x', root.comment_id)).toHaveLength(0)
  })

  it('el hilo de alguien bloqueado no se ve; al borrar el principal se borran las respuestas', async () => {
    const [root] = await comment(bob, 'linda')
    await comment(ana, 'gracias', root.comment_id)
    await block(cai, bob)
    expect(await comments(cai)).toHaveLength(0)
    expect(await comments(ana)).toHaveLength(2)
    await call('delete from photo_comments where id = $1', [root.comment_id])
    expect(await comments(ana)).toHaveLength(0)
  })

  it('sin p_reply_to sigue andando como antes (app vieja)', async () => {
    expect(await call('select * from add_comment(p_user => $1, p_photo => $2, p_content => $3)', [bob, photo, 'hola'])).toHaveLength(1)
  })
})

describe('me gusta en comentarios', () => {
  it('se pone y se saca, y la lista muestra el total y si es mio', async () => {
    const [c] = await comment(bob, 'linda')
    expect((await likeComment(ana, c.comment_id))[0]).toMatchObject({ liked: true, total: 1, comment_author: bob, comment_photo: photo })
    expect((await likeComment(cai, c.comment_id))[0]).toMatchObject({ liked: true, total: 2 })
    expect((await comments(ana))[0]).toMatchObject({ likes_count: 2, liked_by_me: true })
    expect((await comments(bob))[0]).toMatchObject({ likes_count: 2, liked_by_me: false })
    expect((await likeComment(ana, c.comment_id))[0]).toMatchObject({ liked: false, total: 1 })
  })

  it('no con un bloqueo (con quien comento o con el dueno de la foto) ni desde otro casamiento', async () => {
    const [c] = await comment(bob, 'linda')
    expect(await likeComment(eva, c.comment_id)).toHaveLength(0)
    await block(ana, cai)
    expect(await likeComment(cai, c.comment_id)).toHaveLength(0)
    await block(bob, ana)
    expect(await likeComment(ana, c.comment_id)).toHaveLength(0)
  })
})

describe('notificaciones', () => {
  it('cada hecho le llega a quien corresponde, una sola vez', async () => {
    await likePhoto(bob)
    const [root] = await comment(bob, 'linda')
    await comment(ana, 'gracias', root.comment_id)
    await likeComment(ana, root.comment_id)
    expect((await list(ana)).map((n) => n.kind).sort()).toEqual(['comment', 'photo_like'])
    expect((await list(bob)).map((n) => n.kind).sort()).toEqual(['comment_like', 'reply'])
    expect(await list(cai)).toEqual([])
    // Bob le responde a Ana en la foto de Ana: sale como respuesta, no ademas como comentario
    const reply = (await comments(ana)).find((c) => c.body === 'gracias')!
    await comment(bob, 'de nada', reply.comment_id)
    expect((await list(ana)).filter((n) => n.body === 'de nada').map((n) => n.kind)).toEqual(['reply'])
  })

  it('lo propio no avisa', async () => {
    await likePhoto(ana)
    const [c] = await comment(ana, 'yo')
    await comment(ana, 'yo otra vez', c.comment_id)
    await likeComment(ana, c.comment_id)
    expect(await list(ana)).toEqual([])
  })

  it('los me gusta de una foto se juntan, con la persona mas reciente; al sacarlos desaparecen', async () => {
    await likePhoto(bob)
    await wait(5)
    await likePhoto(cai)
    expect(await list(ana)).toMatchObject([{ kind: 'photo_like', actor_name: 'Cai', actors_count: 2, photo_id: photo, image_url: '/a.jpg' }])
    expect(await fresh(ana)).toBe(1)
    await likePhoto(cai)
    expect(await list(ana)).toMatchObject([{ actor_name: 'Bob', actors_count: 1 }])
    await likePhoto(bob)
    expect(await list(ana)).toEqual([])
  })

  it('incluye las respuestas a mis historias', async () => {
    const [{ id }] = await call(`insert into stories (user_id, photo_url) values ($1, '/s.jpg') returning id`, [ana])
    await call('select * from add_story_reply($1, $2, $3)', [bob, id, 'genial'])
    expect(await list(ana)).toMatchObject([{ kind: 'story_reply', body: 'genial', image_url: '/s.jpg', photo_id: null }])
  })

  it('un bloqueo las oculta, tambien si es con el dueno de la foto', async () => {
    const [c] = await comment(bob, 'linda')
    await likeComment(cai, c.comment_id)
    expect(await list(bob)).toHaveLength(1)
    await block(ana, bob)
    expect(await list(bob)).toEqual([])
    expect(await list(ana)).toEqual([])
    expect(await fresh(ana)).toBe(0)
  })

  it('marcar como vistas apaga lo mostrado; lo que llega despues vuelve a contar', async () => {
    await likePhoto(bob)
    const [n] = await list(ana)
    expect(n.is_new).toBe(true)
    // Como lo hace la app: la fecha viaja sin microsegundos
    const until = new Date(n.created_at).toISOString()
    await wait(5)
    await comment(cai, 'despues')
    await call('select * from mark_notifications_seen($1, $2)', [ana, until])
    expect((await list(ana)).map((x) => [x.kind, x.is_new])).toEqual([
      ['comment', true],
      ['photo_like', false],
    ])
    expect(await fresh(ana)).toBe(1)
  })

  it('la fecha de visto no va al futuro ni retrocede', async () => {
    await call('select * from mark_notifications_seen($1, $2)', [ana, '2999-01-01'])
    await wait(5)
    await likePhoto(bob)
    expect(await fresh(ana)).toBe(1)
    await call('select * from mark_notifications_seen($1, NOW())', [ana])
    await call('select * from mark_notifications_seen($1, $2)', [ana, '2000-01-01'])
    expect(await fresh(ana)).toBe(0)
  })
})
