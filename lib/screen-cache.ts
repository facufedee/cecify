'use client'

// Lo ultimo que mostro cada pantalla, para que al volver aparezca al instante mientras se actualiza por detras.
// Vive solo en memoria (nunca en disco: el celular se puede compartir) y va atado a la cuenta: si entra otra persona
// no ve lo de la anterior.
import { getSessionUserId } from '@/lib/client-auth'

let owner: string | null = null
const screens = new Map<string, { data: unknown; at: number }>()

const own = () => {
  const user = getSessionUserId()
  if (user !== owner) {
    screens.clear()
    owner = user
  }
  return user !== null
}

export const readScreen = <T>(name: string, maxAgeMs = Infinity): T | null => {
  const hit = own() ? screens.get(name) : undefined
  return hit && Date.now() - hit.at <= maxAgeMs ? (hit.data as T) : null
}

export const saveScreen = <T>(name: string, data: T) => {
  if (own()) screens.set(name, { data, at: Date.now() })
}

// Cambia lo guardado, si hay (no lo rejuvenece)
export const updateScreen = <T>(name: string, change: (data: T) => T) => {
  const hit = own() ? screens.get(name) : undefined
  if (hit) hit.data = change(hit.data as T)
}

// Al bloquear o desbloquear a alguien cambia lo que se ve en todas las pantallas
export const forgetScreens = () => screens.clear()
