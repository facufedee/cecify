'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { Loader2 } from 'lucide-react'

const TRIGGER = 64 // cuanto hay que bajar para que actualice
const MAX = 96

// Tirar hacia abajo estando arriba de todo actualiza la lista. `indicator` va primero dentro de la lista con scroll.
// Los eventos van a mano porque hay que frenar el rebote del navegador: passive: false.
export function usePullToRefresh(boxRef: RefObject<HTMLElement | null>, onRefresh: () => Promise<unknown>, enabled = true) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const refresh = useRef(onRefresh)
  useEffect(() => {
    refresh.current = onRefresh
  }, [onRefresh])

  useEffect(() => {
    const box = boxRef.current
    if (!box || !enabled) return
    let start: { x: number; y: number } | null = null
    let pulling = false
    let distance = 0
    let running = false

    const stop = () => {
      start = null
      pulling = false
      distance = 0
      setPull(0)
    }
    const onStart = (e: TouchEvent) => {
      if (running) return
      if (e.touches.length !== 1) return stop() // dos dedos: zoom de una foto
      start = box.scrollTop <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    }
    const onMove = (e: TouchEvent) => {
      if (!start || running) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (!pulling) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        // Para arriba es scroll y para el costado es un carrusel
        if (dy <= 0 || Math.abs(dx) > dy) {
          start = null
          return
        }
        pulling = true
      }
      if (e.cancelable) e.preventDefault()
      distance = Math.min(MAX, Math.max(0, dy / 2))
      setPull(distance)
    }
    const onEnd = () => {
      if (running) return
      const go = pulling && distance >= TRIGGER
      stop()
      if (!go) return
      running = true
      setBusy(true)
      void refresh.current().catch(() => {}).finally(() => {
        running = false
        setBusy(false)
      })
    }

    box.addEventListener('touchstart', onStart, { passive: true })
    box.addEventListener('touchmove', onMove, { passive: false })
    box.addEventListener('touchend', onEnd)
    box.addEventListener('touchcancel', stop)
    return () => {
      box.removeEventListener('touchstart', onStart)
      box.removeEventListener('touchmove', onMove)
      box.removeEventListener('touchend', onEnd)
      box.removeEventListener('touchcancel', stop)
    }
  }, [boxRef, enabled])

  const height = busy ? 48 : pull
  return (
    <div role="status" className="flex items-center justify-center overflow-hidden" style={{ height, transition: pull ? undefined : 'height 200ms' }}>
      {height > 0 && (
        <Loader2
          size={24}
          aria-hidden
          className={`text-ig-muted ${busy ? 'animate-spin' : ''}`}
          style={busy ? undefined : { opacity: Math.min(1, pull / TRIGGER), transform: `rotate(${pull * 4}deg)` }}
        />
      )}
      {busy && <span className="sr-only">Actualizando</span>}
    </div>
  )
}
