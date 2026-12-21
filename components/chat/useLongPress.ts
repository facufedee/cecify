'use client'

import { useCallback, useEffect, useRef } from 'react'

const HOLD_MS = 420
const MOVE_PX = 10

// Mantener apretado (o clic derecho) sobre un elemento de una lista. Uso: <div {...press(item)}>
export function useLongPress<T>(onHold: (item: T) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef({ x: 0, y: 0 })
  const held = useRef(false)

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])
  useEffect(() => cancel, [cancel])

  return useCallback(
    (item: T) => ({
      onPointerDown: (e: React.PointerEvent) => {
        held.current = false
        if (e.button !== 0) return
        start.current = { x: e.clientX, y: e.clientY }
        cancel()
        timer.current = setTimeout(() => {
          held.current = true
          onHold(item)
        }, HOLD_MS)
      },
      // Si el dedo se mueve esta bajando por la charla, no eligiendo un mensaje
      onPointerMove: (e: React.PointerEvent) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) cancel()
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault()
        cancel()
        if (held.current) return // en Android llega ademas del toque largo
        held.current = true
        onHold(item)
      },
      // Al soltar despues de mantener apretado, que no se abra tambien la foto
      onClickCapture: (e: React.MouseEvent) => {
        if (!held.current) return
        held.current = false
        e.preventDefault()
        e.stopPropagation()
      },
    }),
    [cancel, onHold]
  )
}
