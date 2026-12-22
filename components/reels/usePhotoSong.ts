'use client'

import { useEffect } from 'react'
import { usePageVisible } from '@/components/reels/ReelPlayer'
import { songPosition, type SongUse } from '@/lib/media'
import { stopSong, syncSong, useSound } from '@/lib/sound'

const LOOP = 30 // segundos de cancion que suenan con una foto

// La musica de una foto: suena mientras esta a la vista
export function usePhotoSong(song: SongUse | null, active: boolean) {
  const sound = useSound((s) => s.on)
  const visible = usePageVisible()
  const on = sound && visible && active
  const { url, start, duration } = song ?? {}
  useEffect(() => {
    if (!on || url === undefined || start === undefined || duration === undefined) return
    const who = {}
    const from = Date.now()
    const tick = () => syncSong(who, url, songPosition({ start, duration }, ((Date.now() - from) / 1000) % LOOP))
    tick()
    const timer = setInterval(tick, 500)
    return () => {
      clearInterval(timer)
      stopSong(who)
    }
  }, [on, url, start, duration])
}
