import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>

let db: Db
let w: { id: string; owner: string }
let other: { id: string; owner: string }
let ana: string
let leo: string
let eva: string
let foreign: string
let conv: string
let conv2: string

const open = async (a: string, b: string) => (await q<{ out_id: string }>(db, 'select * from start_conversation($1, $2)', [a, b]))[0].out_id
const send = async (from: string, c: string, text: string, reply: string | null = null) =>
  (await q<Row>(db, 'select * from send_message($1, $2, $3, NULL, $4)', [from, c, text, reply]))[0]
const react = (user: string, message: string, emoji: string | null) =>
  q<Row>(db, 'select * from react_message($1, $2, $3)', [user, message, emoji])
const reactions = async (user: string, c = conv) =>
  (await q<Row>(db, 'select * from list_message_reactions($1, $2)', [user, c])).map((r) => [r.out_user, r.out_emoji])

beforeAll(async () => {
  db = await createDb()
  w = await createWedding(db, 'Eva', 'Leo', 'eva.leo')
  other = await createWedding(db, 'Ada', 'Teo', 'ada.teo')
  ana = await createUser(db, 'Ana', w.id)
  leo = await createUser(db, 'Leo', w.id)
  eva = await createUser(db, 'Eva', w.id)
  foreign = await createUser(db, 'Bea', other.id)
  conv = await open(ana, leo)
  conv2 = await open(ana, eva)
})
afterAll(async () => {
  await db.close()
})

describe('responder', () => {
  it('el mensaje trae a que responde, al enviarlo y al leerlo', async () => {
    const first = await send(ana, conv, 'hola')
    const answer = await send(leo, conv, 'buenas', first.msg_id)
    expect(answer).toMatchObject({ reply_id: first.msg_id, reply_from: ana, reply_content: 'hola' })
    const list = await q<Row>(db, 'select * from get_messages($1, $2)', [ana, conv])
    expect(list.map((m) => [m.msg_content, m.reply_content])).toEqual([['hola', null], ['buenas', 'hola']])
  })

  it('no se puede citar un mensaje de otro chat', async () => {
    const secret = await send(ana, conv2, 'secreto')
    expect((await send(leo, conv, 'a ver', secret.msg_id)).reply_id).toBeNull()
  })

  it('si se borra el original, la respuesta queda sin la cita', async () => {
    const first = await send(ana, conv, 'me arrepiento')
    const answer = await send(leo, conv, 'tarde', first.msg_id)
    await q(db, 'update messages set deleted_at = now() where id = $1', [first.msg_id])
    const list = await q<Row>(db, 'select * from get_messages($1, $2)', [leo, conv])
    expect(list.find((m) => m.msg_id === answer.msg_id)!.reply_content).toBeNull()
  })
})

describe('reaccionar', () => {
  it('una por persona: otra la reemplaza y null la saca', async () => {
    const m = (await send(ana, conv, 'chiste')).msg_id
    expect((await react(leo, m, '😂'))[0]).toMatchObject({ out_conversation: conv, out_other: ana, out_author: ana })
    await react(leo, m, '❤️')
    await react(ana, m, '🔥')
    expect(new Set(await reactions(ana))).toEqual(new Set([[leo, '❤️'], [ana, '🔥']]))
    await react(ana, m, null)
    expect(await reactions(leo)).toEqual([[leo, '❤️']])
  })

  it('quien no esta en el chat no reacciona ni ve las reacciones', async () => {
    const m = (await send(ana, conv, 'privado')).msg_id
    expect(await react(eva, m, '❤️')).toEqual([])
    expect(await react(foreign, m, '❤️')).toEqual([])
    expect(await reactions(eva)).toEqual([])
  })
})

describe('romper el hielo', () => {
  const info = async (user: string, c: string) => (await q<Row>(db, 'select * from icebreaker_info($1, $2)', [user, c]))[0]

  it('los intereses en comun solo se dicen si hay match', async () => {
    expect((await info(ana, conv)).out_common).toEqual([])
    const [m] = await q<{ id: string }>(
      db,
      'insert into matches (user1_id, user2_id) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid)) returning id',
      [ana, leo]
    )
    await q(db, 'update conversations set match_id = $1 where id = $2', [m.id, conv])
    expect((await info(ana, conv)).out_common).toEqual(['Baile'])
  })

  it('sabe si uno de los dos se casa; de un chat ajeno no dice nada', async () => {
    await q(db, `select * from admin_set_couple($1, $2, 'novia', NULL, 'novio')`, [w.owner, eva])
    expect((await info(ana, conv2)).out_couple).toBe('other')
    expect((await info(eva, conv2)).out_couple).toBe('me')
    expect((await info(ana, conv)).out_couple).toBeNull()
    expect(await info(foreign, conv)).toBeUndefined()
  })
})

describe('consignas', () => {
  const prompts = (user: string) => q<Row>(db, 'select * from list_photo_prompts($1)', [user])
  const post = async (user: string, prompt: string | null) =>
    (await q<{ new_photo_id: string }>(db, `select * from create_photo($1, '/x.jpg', '', $2)`, [user, prompt]))[0].new_photo_id
  let prompt: string

  it('la abre la publicacion del bot, y solo la ve ese casamiento', async () => {
    const [s] = await q<Row>(db, `select * from bot_start_post($1, 'launched', 0, 'Lovi', '/b.svg')`, [w.id])
    expect(await q(db, `select * from bot_finish_post($1, '/bot.jpg', 'Consigna', 'Tu mejor paso')`, [s.out_post])).toHaveLength(1)
    expect(await q(db, `select * from bot_finish_post($1, '/bot.jpg', 'Consigna', 'Tu mejor paso')`, [s.out_post])).toEqual([])
    const list = await prompts(ana)
    expect(list.map((p) => [p.out_body, p.out_photos])).toEqual([['Tu mejor paso', 0]])
    prompt = list[0].out_id
    expect(await prompts(foreign)).toEqual([])
  })

  it('junta las fotos que responden, sin la del bot', async () => {
    const mine = await post(ana, prompt)
    await post(ana, null)
    expect((await prompts(leo))[0].out_photos).toBe(1)
    const list = await q<Row>(db, 'select * from list_photos(p_user => $1, p_prompt => $2)', [leo, prompt])
    expect(list.map((p) => [p.photo_id, p.prompt_body])).toEqual([[mine, 'Tu mejor paso']])
    const wall = await q<Row>(db, `select * from list_photos_shuffled($1, 'x')`, [leo])
    expect(wall.filter((p) => p.prompt_id === prompt)).toHaveLength(2)
  })

  it('una foto de otro casamiento no se puede sumar', async () => {
    const id = await post(foreign, prompt)
    expect((await q<Row>(db, 'select prompt_id from photos where id = $1', [id]))[0].prompt_id).toBeNull()
  })

  it('una consigna lanzada a mano no atrasa al bot', async () => {
    await q(db, `select * from admin_set_party($1, '2027-03-20T21:00:00Z', '', '', true)`, [w.owner])
    expect((await q<Row>(db, 'select * from bot_weddings($1)', [w.id]))[0]).toMatchObject({ out_posts: 1, out_last_post: null })
  })

  it('solo la cierra un organizador de ese casamiento, y las fotos quedan', async () => {
    const close = (actor: string) => q(db, 'select * from admin_delete_prompt($1, $2)', [actor, prompt])
    expect(await close(ana)).toEqual([])
    expect(await close(other.owner)).toEqual([])
    const before = (await q(db, 'select * from list_photos(p_user => $1)', [ana])).length
    expect(await close(w.owner)).toHaveLength(1)
    expect(await prompts(ana)).toEqual([])
    expect(await q(db, 'select * from list_photos(p_user => $1)', [ana])).toHaveLength(before)
  })
})
