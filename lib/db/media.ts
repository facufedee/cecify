// Videos y musica de las publicaciones, y la biblioteca de canciones del casamiento
import { callFn } from '@/lib/db/core'
import type { Clip, LibrarySong, ReelVideo, SongUse } from '@/lib/media'

export type PhotoMedia = { video: ReelVideo | null; song: SongUse | null }
export const NO_MEDIA: PhotoMedia = { video: null, song: null }

export const listPhotoMedia = async (userId: string, photoIds: string[]): Promise<Map<string, PhotoMedia>> => {
  const rows = await callFn<{
    photo_id: string
    video_url: string | null
    clip: Clip | null
    song_id: string | null
    song_title: string | null
    song_artist: string | null
    song_url: string | null
    song_duration: number | null
    song_start: number
  }>('list_photo_media', { p_user: userId, p_photos: photoIds })
  return new Map(
    rows.map((r) => [
      r.photo_id,
      {
        video: r.video_url && r.clip ? { ...r.clip, url: r.video_url } : null,
        song:
          r.song_id && r.song_url
            ? { id: r.song_id, title: r.song_title ?? '', artist: r.song_artist, url: r.song_url, duration: r.song_duration ?? 0, start: r.song_start }
            : null,
      },
    ])
  )
}

export const listSongs = async (userId: string): Promise<LibrarySong[]> => {
  const rows = await callFn<{
    song_id: string
    title: string
    artist: string | null
    audio_url: string
    duration: number
    uses: number
    mine: boolean
  }>('list_songs', { p_user: userId })
  return rows.map((r) => ({ id: r.song_id, title: r.title, artist: r.artist, url: r.audio_url, duration: r.duration, uses: r.uses, mine: r.mine }))
}

export const createSong = async (userId: string, song: { title: string; artist: string; url: string; duration: number }): Promise<LibrarySong> => {
  const [r] = await callFn<{ new_song_id: string }>('create_song', {
    p_user: userId,
    p_title: song.title,
    p_artist: song.artist,
    p_url: song.url,
    p_duration: song.duration,
  })
  return { id: r.new_song_id, title: song.title, artist: song.artist || null, url: song.url, duration: song.duration, uses: 0, mine: true }
}

// Devuelve la url del archivo, o null si no existe o no la puede borrar
export const deleteSong = async (userId: string, songId: string) => {
  const [r] = await callFn<{ deleted_url: string }>('delete_song', { p_user: userId, p_song: songId })
  return r?.deleted_url ?? null
}
