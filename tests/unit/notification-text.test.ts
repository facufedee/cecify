import { describe, expect, it } from 'vitest'
import { notificationHref, notificationText } from '@/lib/notification-text'
import type { AppNotification } from '@/lib/db'

const text = (kind: AppNotification['kind'], actorsCount = 1, body: string | null = null) => {
  const { before, name, after } = notificationText({ kind, actorName: 'Ana', actorsCount, body })
  return [before, name, after].filter(Boolean).join(' ')
}

describe('notificaciones', () => {
  it('me gusta: una, dos o mas personas', () => {
    expect(text('photo_like')).toBe('A Ana le gustó tu foto')
    expect(text('photo_like', 2)).toBe('A Ana y 1 persona más les gustó tu foto')
    expect(text('comment_like', 4, 'linda')).toBe('A Ana y 3 personas más les gustó tu comentario: linda')
  })

  it('comentarios y respuestas muestran el texto', () => {
    expect(text('comment', 1, 'linda')).toBe('Ana comentó tu foto: linda')
    expect(text('reply', 1, 'gracias')).toBe('Ana respondió tu comentario: gracias')
    expect(text('story_reply', 1, '😍')).toBe('Ana respondió a tu historia: 😍')
  })

  it('llevan a la foto (con los comentarios abiertos si corresponde) o al perfil', () => {
    expect(notificationHref({ kind: 'photo_like', photoId: 'x' })).toBe('/photos/p/x')
    expect(notificationHref({ kind: 'reply', photoId: 'x' })).toBe('/photos/p/x?comments=1')
    expect(notificationHref({ kind: 'story_reply', photoId: null })).toBe('/profile')
  })
})
