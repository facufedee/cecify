export type Point = { x: number; y: number }
export type Pinch = { mid: Point; dist: number }

export const PINCH_MAX_SCALE = 4

export const pinchOf = (a: Point, b: Point): Pinch => ({
  mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
})

// Escala y desplazamiento (con origen en la esquina superior izquierda de la foto) para que el punto que
// quedo entre los dedos al empezar los siga mientras se abren o se mueven. Nunca achica la foto.
export function pinchTransform(origin: Point, start: Pinch, now: Pinch) {
  const scale = Math.min(PINCH_MAX_SCALE, Math.max(1, now.dist / start.dist))
  return {
    scale,
    x: now.mid.x - origin.x - scale * (start.mid.x - origin.x),
    y: now.mid.y - origin.y - scale * (start.mid.y - origin.y),
  }
}
