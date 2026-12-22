'use client'

import { useEffect, type RefObject } from 'react'
import { NO_ZOOM, pinchOfAll, pinchTransform, type Pinch, type Zoom } from '@/lib/pinch'

const RETURN_MS = 220
const BACKDROP_MAX = 0.75

const readPinch = (touches: Touch[]): Pinch => pinchOfAll(touches.map((t) => ({ x: t.clientX, y: t.clientY })))

// Zoom de las fotos (muro, perfil y chat): abrir dos dedos sobre la foto la agranda. Mientras quede un dedo apoyado
// sigue agrandada y ese dedo la mueve; al soltar todos vuelve sola a su tamaño.
// Se agranda una copia puesta sobre toda la pantalla, porque la lista con scroll recortaria la original.
// Los eventos van a mano (no con onTouch* de React) porque hace falta poder frenar el scroll: passive: false.
export function usePinchZoom(boxRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = boxRef.current
    if (!box) return

    // start y from: los dedos y la foto cuando se apoyo o levanto el ultimo dedo; zoom: como esta ahora
    let active: {
      start: Pinch
      from: Zoom
      zoom: Zoom
      origin: DOMRect
      layer: HTMLDivElement
      copy: HTMLImageElement
      img: HTMLImageElement
    } | null = null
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

    // Los dedos sobre la foto, aunque alguno haya caido en algo que esta encima (una etiqueta)
    const fingers = (e: TouchEvent) => Array.from(e.touches).filter((t) => t.target instanceof Node && box.contains(t.target))

    // Cambio la cantidad de dedos: se sigue desde como quedo la foto
    const rebase = (touches: Touch[]) => {
      if (!active) return
      active.start = readPinch(touches)
      active.from = active.zoom
    }

    const onStart = (e: TouchEvent) => {
      const touches = fingers(e)
      if (active && !returning) {
        if (e.cancelable) e.preventDefault()
        return rebase(touches)
      }
      if (touches.length !== 2) return
      // Con varias fotos (carrusel), la que esta bajo los dedos
      const img = touches.map((t) => (t.target instanceof Element ? t.target.closest('img') : null)).find(Boolean) ?? box.querySelector('img')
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

      const current = { start: readPinch(touches), from: NO_ZOOM, zoom: NO_ZOOM, origin, layer, copy, img }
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
      if (!active || returning) return
      const touches = fingers(e)
      if (touches.length === 0) return
      if (e.cancelable) e.preventDefault()
      active.zoom = pinchTransform(active.origin, active.start, readPinch(touches), active.from)
      const { scale, x, y } = active.zoom
      active.copy.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      active.layer.style.backgroundColor = `rgba(0,0,0,${Math.min(BACKDROP_MAX, scale - 1)})`
    }

    const onEnd = (e: TouchEvent) => {
      if (!active || returning) return
      if (e.cancelable) e.preventDefault() // que soltar no cuente como toque (doble toque = me gusta)
      const touches = fingers(e)
      if (touches.length > 0) return rebase(touches)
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
