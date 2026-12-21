import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { getAuthor, toggleCommentLike } from '@/lib/db'
import { emitTo } from '@/lib/realtime'
import { rateLimit } from '@/lib/rate-limit'
import { UUID_RE } from '@/lib/validators'

// Alterna el "me gusta" del usuario en el comentario y devuelve el estado real
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Comentario inválido' }, { status: 400 })

  const limit = rateLimit(`comment-like:${auth.userId}`, 60, 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Vas muy rápido, esperá unos segundos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  try {
    const result = await toggleCommentLike(auth.userId, id)
    if (!result) return Response.json({ error: 'Comentario no encontrado' }, { status: 404 })

    // Mismo evento que el me gusta en una foto: el servidor de sockets solo entrega los que conoce
    if (result.liked && result.authorId !== auth.userId) {
      after(async () => {
        const me = await getAuthor(auth.userId, auth.userId)
        await emitTo(result.authorId, 'photo:liked', { photoId: result.photoId, name: me?.name ?? 'Alguien', kind: 'comment' })
      })
    }

    return Response.json({ liked: result.liked, likesCount: result.likesCount })
  } catch (error) {
    console.error('comments/like error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
