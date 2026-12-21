'use client'

import { useEffect, type RefObject } from 'react'
import { pinchOf, pinchTransform, type Pinch } from '@/lib/pinch'

const RETURN_MS = 220
const BACKDROP_MAX = 0.75

const readPinch = (t: TouchList): Pinch =>
  pinchOf({ x: t[0].clientX, y: t[0].clientY }, { x: t[1].clientX, y: t[1].clientY })

// Zoom de las fotos del muro: abrir dos dedos sobre la foto la agranda y al soltar vuelve sola a su tamaño.
// Se agranda una copia puesta sobre toda la pantalla, porque la lista con scroll recortaria la original.
// Los eventos van a mano (no con onTouch* de React) porque hace falta poder frenar el scroll: passive: false.
export function usePinchZoom(boxRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = boxRef.current
    if (!box) return

    let active: { start: Pinch; origin: DOMRect; layer: HTMLDivElement; copy: HTMLImageElement; img: HTMLImageElement } | null = null
    let returning = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const clear = () => {
      clearTimeout(timer)
      if (active) {
        active.img.style.visibility = ''
        active.layer.remove()
      }
      active = null
      returning = false
    }

    const onStart = (e: TouchEvent) => {
      if (e.targetTouches.length !== 2 || (active && !returning)) return
      const img = box.querySelector('img')
      if (!img?.complete || !img.naturalWidth) return
      if (e.cancelable) e.preventDefault()
      clear()

      const origin = img.getBoundingClientRect()
      const layer = document.createElement('div')
      layer.setAttribute('aria-hidden', 'true')
      layer.style.cssText = 'position:fixed;inset:0;z-index:100;overflow:hidden;pointer-events:none;background:rgba(0,0,0,0)'
      const copy = document.createElement('img')
      copy.alt = ''
      copy.decoding = 'sync'
      copy.src = img.currentSrc || img.src
      copy.style.cssText = `position:absolute;left:${origin.left}px;top:${origin.top}px;width:${origin.width}px;height:${origin.height}px;max-width:none;object-fit:contain;transform-origin:0 0;will-change:transform`
      layer.append(copy)
      document.body.append(layer)

      const current = { start: readPinch(e.targetTouches), origin, layer, copy, img }
      active = current
      // La original se oculta recien cuando la copia esta lista, para que no parpadee
      copy.decode().then(
        () => {
          if (active === current) img.style.visibility = 'hidden'
        },
        () => {},
      )
    }

    const onMove = (e: TouchEvent) => {
      if (!active || returning || e.targetTouches.length < 2) return
      if (e.cancelable) e.preventDefault()
      const { scale, x, y } = pinchTransform(active.origin, active.start, readPinch(e.targetTouches))
      active.copy.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      active.layer.style.backgroundColor = `rgba(0,0,0,${Math.min(BACKDROP_MAX, scale - 1)})`
    }

    const onEnd = (e: TouchEvent) => {
      if (!active || returning || e.targetTouches.length >= 2) return
      if (e.cancelable) e.preventDefault() // que soltar no cuente como toque (doble toque = me gusta)
      returning = true
      active.copy.style.transition = `transform ${RETURN_MS}ms ease-out`
      active.layer.style.transition = `background-color ${RETURN_MS}ms ease-out`
      active.copy.style.transform = 'none'
      active.layer.style.backgroundColor = 'rgba(0,0,0,0)'
      timer = setTimeout(clear, RETURN_MS)
    }

    box.addEventListener('touchstart', onStart, { passive: false })
    box.addEventListener('touchmove', onMove, { passive: false })
    box.addEventListener('touchend', onEnd, { passive: false })
    box.addEventListener('touchcancel', onEnd)
    return () => {
      box.removeEventListener('touchstart', onStart)
      box.removeEventListener('touchmove', onMove)
      box.removeEventListener('touchend', onEnd)
      box.removeEventListener('touchcancel', onEnd)
      clear()
    }
  }, [boxRef])
}
