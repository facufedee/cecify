'use client'

import { useEffect, type RefObject } from 'react'
import { setVisible, useSound } from '@/lib/sound'

// true mientras esta publicacion es la que tiene que reproducirse: a la vista, la ultima en aparecer y sin nada encima
export function useOnScreen(ref: RefObject<HTMLElement | null>, id: string, enabled: boolean) {
  const active = useSound((s) => s.holds === 0 && s.visible.at(-1) === id)
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    const observer = new IntersectionObserver(([entry]) => setVisible(id, entry.isIntersecting), { threshold: 0.6 })
    observer.observe(el)
    return () => {
      observer.disconnect()
      setVisible(id, false)
    }
  }, [ref, id, enabled])
  return enabled && active
}
