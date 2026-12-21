// Compartir publicaciones del muro. Sin imports de servidor.
import type { GuestCard } from '@/lib/guest-directory'

// La publicacion original, para dibujar la tarjeta en el chat o en la historia
export type SharedPost = { photoId: string; photoUrl: string; authorId: string; authorName: string; authorPhoto: string }

export type SharedRow = {
  shared_photo: string | null
  shared_url: string | null
  shared_author: string | null
  shared_name: string | null
  shared_avatar: string | null
}

export const toShared = (r: SharedRow): SharedPost | null =>
  r.shared_photo
    ? {
        photoId: r.shared_photo,
        photoUrl: r.shared_url!,
        authorId: r.shared_author!,
        authorName: r.shared_name!,
        authorPhoto: r.shared_avatar ?? '',
      }
    : null

// Texto del mensaje que lleva la publicacion: es lo que se lee en el listado, los avisos y las respuestas
export const SHARED_TEXT = '📤 Publicación compartida'

export const SHARE_MAX_PEOPLE = 20
export const SHARE_TEXT_MAX = 150

// A quien mandarla: primero con quienes ya se habla (la charla mas reciente antes) y despues el resto
export const shareOrder = <T extends Pick<GuestCard, 'userId'>>(guests: T[], recentIds: string[]): T[] => {
  const rank = new Map(recentIds.map((id, i) => [id, i]))
  const of = (g: T) => rank.get(g.userId) ?? recentIds.length
  return [...guests].sort((a, b) => of(a) - of(b))
}
