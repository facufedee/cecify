import type { AppNotification } from '@/lib/db'

type Parts = { before: string; name: string; after: string }

// Texto en tres partes para poder resaltar el nombre: "A" **Ana** "y 2 personas más les gustó tu foto"
export const notificationText = (n: Pick<AppNotification, 'kind' | 'actorName' | 'actorsCount' | 'body'>): Parts => {
  const quote = n.body ? `: ${n.body}` : ''
  const others = n.actorsCount - 1
  const liked = others > 0 ? `y ${others === 1 ? '1 persona' : `${others} personas`} más les gustó` : 'le gustó'
  switch (n.kind) {
    case 'photo_like':
      return { before: 'A', name: n.actorName, after: `${liked} tu foto` }
    case 'comment_like':
      return { before: 'A', name: n.actorName, after: `${liked} tu comentario${quote}` }
    case 'comment':
      return { before: '', name: n.actorName, after: `comentó tu foto${quote}` }
    case 'reply':
      return { before: '', name: n.actorName, after: `respondió tu comentario${quote}` }
    case 'story_reply':
      return { before: '', name: n.actorName, after: `respondió a tu historia${quote}` }
  }
}

// Las de historias llevan al perfil propio, desde donde se abre la historia si sigue vigente
export const notificationHref = (n: Pick<AppNotification, 'kind' | 'photoId'>) => {
  if (!n.photoId) return '/profile'
  return `/photos/p/${n.photoId}${n.kind === 'photo_like' ? '' : '?comments=1'}`
}
