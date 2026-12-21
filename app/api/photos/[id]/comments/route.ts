import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { addComment, listComments } from '@/lib/db'
import { sendPush } from '@/lib/push-server'
import { emitTo } from '@/lib/realtime'
import { rateLimit } from '@/lib/rate-limit'
import { isUuid, UUID_RE } from '@/lib/validators'

const COMMENT_MAX = 300

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  try {
    return Response.json({ comments: await listComments(auth.userId, id) })
  } catch (error) {
    console.error('photos/comments list error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const { id } = await params
  if (!UUID_RE.test(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  const limit = rateLimit(`photo-comment:${auth.userId}`, 20, 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Estás comentando muy rápido, esperá unos segundos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }

  const content = typeof (body as { content?: unknown })?.content === 'string' ? (body as { content: string }).content.trim() : ''
  if (!content) return Response.json({ error: 'El comentario está vacío' }, { status: 400 })
  if (content.length > COMMENT_MAX) {
    return Response.json({ error: `Máximo ${COMMENT_MAX} caracteres` }, { status: 400 })
  }

  const replyTo = (body as { replyTo?: unknown }).replyTo ?? undefined
  if (replyTo !== undefined && !isUuid(replyTo)) {
    return Response.json({ error: 'Comentario inválido' }, { status: 400 })
  }

  try {
    const comment = await addComment(auth.userId, id, content, replyTo)
    if (!comment) {
      return Response.json({ error: replyTo ? 'El comentario ya no está disponible' : 'Foto no encontrada' }, { status: 404 })
    }

    // Avisa a quien se le respondio y al dueno de la foto: una vez a cada uno, y nunca a quien escribe
    const { photoOwnerId, replyToUserId, ...publicComment } = comment
    const notify = async (userId: string, kind: 'reply' | 'comment') => {
      await emitTo(userId, 'photo:commented', { photoId: id, name: comment.authorName, preview: content.slice(0, 80), kind })
      await sendPush(userId, {
        title: comment.authorName,
        body: `${kind === 'reply' ? 'Respondió tu comentario' : 'Comentó tu foto'}: ${content}`,
        url: `/photos/p/${id}?comments=1`,
        tag: `${kind}-${id}`,
      })
    }
    const toReplied = replyToUserId && replyToUserId !== auth.userId ? replyToUserId : null
    const toOwner = photoOwnerId !== auth.userId && photoOwnerId !== toReplied ? photoOwnerId : null
    after(async () => {
      if (toReplied) await notify(toReplied, 'reply')
      if (toOwner) await notify(toOwner, 'comment')
    })

    return Response.json({ comment: publicComment })
  } catch (error) {
    console.error('photos/comments create error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
