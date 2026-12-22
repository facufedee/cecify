export type Point = { x: number; y: number }
export type Pinch = { mid: Point; dist: number }

export const PINCH_MAX_SCALE = 4

export const pinchOf = (a: Point, b: Point): Pinch => ({
  mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
})

export type Zoom = { scale: number; x: number; y: number }
export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 }

// Uno o mas dedos. Con uno solo no hay distancia que cambie: mueve la foto sin agrandarla.
export const pinchOfAll = (points: Point[]) => pinchOf(points[0], points[1] ?? points[0])

// Escala y desplazamiento (con origen en la esquina superior izquierda de la foto) para que el punto que
// quedo entre los dedos al empezar los siga mientras se abren o se mueven. Nunca achica la foto.
// `from` = como estaba la foto al empezar (al apoyar o levantar un dedo se sigue desde ahi, sin saltos).
export function pinchTransform(origin: Point, start: Pinch, now: Pinch, from: Zoom = NO_ZOOM): Zoom {
  const scale = Math.min(PINCH_MAX_SCALE, Math.max(1, (from.scale * now.dist) / start.dist))
  const k = scale / from.scale
  return {
    scale,
    x: now.mid.x - origin.x - k * (start.mid.x - origin.x - from.x),
    y: now.mid.y - origin.y - k * (start.mid.y - origin.y - from.y),
  }
}
