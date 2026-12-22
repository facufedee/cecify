import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, createWedding, q, type Db } from '../helpers/db'

type Row = Record<string, any>

let db: Db
let ana: string
let bru: string
let zoe: string // de otro casamiento
let song: string

const CLIP = { start: 1, end: 9, speed: 1, filter: 'none', texts: [], originalSound: true }
const post = async (user: string, video: string | null, songId: string | null = null) =>
  (
    await q<Row>(db, `select * from create_media_photo($1, '/tapa.jpg', 'hola', null, $2, '{}', $3, $4, $5, 12.5)`, [
      user,
      [{ userId: bru, x: 0.5, y: 0.5 }],
      video,
      video ? CLIP : null,
      songId,
    ])
  )[0].new_photo_id as string
const media = (viewer: string, id: string) => q<Row>(db, 'select * from list_photo_media($1, $2)', [viewer, [id]])
const reels = async (viewer: string, args = '') => (await q<Row>(db, `select * from list_reels(p_user => $1${args})`, [viewer])).map((r) => r.photo_id)
const newSong = async (user: string, title: string) =>
  (await q<Row>(db, `select * from create_song($1, $2, '', '/a.mp3', 200)`, [user, title]))[0].new_song_id as string
const songs = (viewer: string) => q<Row>(db, 'select * from list_songs($1)', [viewer])
const block = (a: string, b: string) => q(db, 'insert into blocks (blocker_id, blocked_id) values ($1, $2)', [a, b])

beforeAll(async () => {
  db = await createDb()
  ;[ana, bru] = [await createUser(db, 'Ana'), await createUser(db, 'Bru')]
  zoe = await createUser(db, 'Zoe', (await createWedding(db, 'Eva', 'Leo', 'eva.leo')).id)
  song = await newSong(ana, ' Vals ')
})
afterAll(async () => {
  await db.close()
})

describe('reels', () => {
  it('guarda el video, su edicion y la musica, y es una publicacion como las demas', async () => {
    const id = await post(ana, '/v.mp4', song)
    expect(await media(bru, id)).toEqual([
      { photo_id: id, video_url: '/v.mp4', clip: CLIP, song_id: song, song_title: 'Vals', song_artist: null, song_url: '/a.mp3', song_duration: 200, song_start: 12.5 },
    ])
    const [photo] = await q<Row>(db, 'select * from list_photos(p_user => $1, p_photo => $2)', [bru, id])
    expect(photo).toMatchObject({ photo_url: '/tapa.jpg', caption: 'hola', author_id: ana })
    expect(await q(db, 'select * from list_photo_tags($1, $2)', [ana, [id]])).toHaveLength(1)
  })

  it('la lista trae solo videos, los nuevos primero, y se puede filtrar por cancion', async () => {
    const plain = await post(bru, '/v2.mp4')
    const photo = await post(bru, null, song)
    const list = await reels(ana)
    expect(list[0]).toBe(plain)
    expect(list).not.toContain(photo)
    const withSong = await reels(ana, `, p_song => '${song}'`)
    expect(withSong).toHaveLength(1)
    expect(withSong).not.toContain(plain)
    const [{ created_at }] = await q<Row>(db, 'select created_at::text from photos where id = $1', [plain])
    expect(await reels(ana, `, p_before => '${created_at}'`)).toEqual(list.slice(1))
  })

  it('no se ven desde otro casamiento ni con un bloqueo', async () => {
    const id = await post(ana, '/v3.mp4', song)
    expect(await media(zoe, id)).toEqual([])
    expect(await reels(zoe)).toEqual([])
    await block(bru, ana)
    expect(await media(bru, id)).toEqual([])
    expect(await reels(bru)).not.toContain(id)
    expect(await songs(bru)).toEqual([])
    await q(db, 'delete from blocks')
  })
})

describe('musica', () => {
  it('es de cada casamiento: la de otro no se ve ni se puede usar', async () => {
    const theirs = await newSong(zoe, 'Ajena')
    expect((await songs(ana)).map((s) => s.title)).toEqual(['Vals'])
    const id = await post(ana, '/v4.mp4', theirs)
    expect((await media(ana, id))[0].song_id).toBeNull()
  })

  it('solo la borra quien la subio, y la publicacion queda sin musica', async () => {
    const mine = await newSong(ana, 'Otra')
    const id = await post(bru, '/v5.mp4', mine)
    expect((await songs(bru)).find((s) => s.song_id === mine)).toMatchObject({ uses: 1, mine: false })
    expect(await q(db, 'select * from delete_song($1, $2)', [bru, mine])).toEqual([])
    expect(await q(db, 'select * from delete_song($1, $2)', [ana, mine])).toEqual([{ deleted_url: '/a.mp3' }])
    expect((await media(bru, id))[0]).toMatchObject({ video_url: '/v5.mp4', song_id: null })
  })
})

it('solo un organizador ve el video desde el panel', async () => {
  const id = await post(ana, '/v6.mp4')
  expect(await q(db, 'select * from admin_photo_media($1, $2)', [bru, id])).toEqual([])
  await q(db, `update users set role = 'admin' where id = $1`, [bru])
  expect((await q<Row>(db, 'select * from admin_photo_media($1, $2)', [bru, id]))[0].video_url).toBe('/v6.mp4')
})
