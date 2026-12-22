import { describe, expect, it } from 'vitest'
import { notificationHref, notificationText } from '@/lib/notification-text'
import type { AppNotification } from '@/lib/db'

const href = (n: Partial<AppNotification>) => notificationHref({ key: 'k', actorId: 'ana', photoId: null, kind: 'photo_like', ...n })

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
    expect(href({ kind: 'photo_like', photoId: 'x' })).toBe('/photos/p/x')
    expect(href({ kind: 'reply', photoId: 'x' })).toBe('/photos/p/x?comments=1')
    expect(href({ kind: 'story_reply' })).toBe('/profile')
  })

  it('etiquetas y menciones: llevan a la foto y a la historia', () => {
    expect(text('photo_tag')).toBe('Ana te etiquetó en una publicación')
    expect(text('photo_mention', 1, 'hola @Bru')).toBe('Ana te mencionó en una publicación: hola @Bru')
    expect(href({ kind: 'photo_mention', photoId: 'x' })).toBe('/photos/p/x')
    expect(text('story_mention')).toBe('Ana te mencionó en su historia')
    expect(href({ kind: 'photo_tag', photoId: 'x' })).toBe('/photos/p/x')
    expect(href({ kind: 'story_mention', key: 'sm:h1' })).toBe('/photos/u/ana?story=h1')
  })
})
