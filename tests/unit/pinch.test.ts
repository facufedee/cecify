import { describe, expect, it } from 'vitest'
import { PINCH_MAX_SCALE, pinchOf, pinchOfAll, pinchTransform } from '@/lib/pinch'

const origin = { x: 0, y: 100 }
const start = pinchOf({ x: 100, y: 200 }, { x: 200, y: 200 })

describe('zoom con dos dedos', () => {
  it('sin mover los dedos la foto queda en su lugar', () => {
    expect(pinchTransform(origin, start, start)).toEqual({ scale: 1, x: 0, y: 0 })
  })

  it('al abrir los dedos agranda y el punto entre ellos no se corre', () => {
    const t = pinchTransform(origin, start, pinchOf({ x: 50, y: 200 }, { x: 250, y: 200 }))
    expect(t.scale).toBe(2)
    // El punto (150, 200) de la pantalla sigue mostrando la misma parte de la foto
    expect(origin.x + t.x + t.scale * (150 - origin.x)).toBe(150)
    expect(origin.y + t.y + t.scale * (200 - origin.y)).toBe(200)
  })

  it('mover los dos dedos juntos arrastra la foto', () => {
    expect(pinchTransform(origin, start, pinchOf({ x: 130, y: 180 }, { x: 230, y: 180 }))).toEqual({ scale: 1, x: 30, y: -20 })
  })

  it('no achica por debajo del tamaño original ni pasa del maximo', () => {
    expect(pinchTransform(origin, start, pinchOf({ x: 140, y: 200 }, { x: 160, y: 200 })).scale).toBe(1)
    expect(pinchTransform(origin, start, pinchOf({ x: -900, y: 200 }, { x: 900, y: 200 })).scale).toBe(PINCH_MAX_SCALE)
  })

  it('al levantar un dedo la foto sigue igual, y el que queda la mueve sin cambiar el tamaño', () => {
    const zoomed = pinchTransform(origin, start, pinchOf({ x: 50, y: 200 }, { x: 250, y: 200 }))
    const one = pinchOfAll([{ x: 250, y: 200 }])
    expect(pinchTransform(origin, one, one, zoomed)).toEqual(zoomed)
    expect(pinchTransform(origin, one, pinchOfAll([{ x: 220, y: 240 }]), zoomed)).toEqual({ scale: 2, x: zoomed.x - 30, y: zoomed.y + 40 })
  })

  it('al volver a apoyar el segundo dedo sigue agrandando desde donde estaba', () => {
    const zoomed = { scale: 2, x: -40, y: -60 }
    const again = pinchOf({ x: 100, y: 200 }, { x: 200, y: 200 })
    expect(pinchTransform(origin, again, again, zoomed)).toEqual(zoomed)
    expect(pinchTransform(origin, again, pinchOf({ x: 75, y: 200 }, { x: 225, y: 200 }), zoomed).scale).toBe(3)
  })

  it('dos dedos en el mismo punto no dividen por cero', () => {
    const same = pinchOf({ x: 5, y: 5 }, { x: 5, y: 5 })
    expect(Number.isFinite(pinchTransform(origin, same, start).scale)).toBe(true)
  })
})
