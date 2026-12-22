import { getAuth, unauthorized } from '@/lib/api-auth'
import { reshareStory } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { isUuid } from '@/lib/validators'

// Suma a mi historia una donde me mencionaron
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const limit = rateLimit(`story-reshare:${auth.userId}`, 20, 10 * 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Estás publicando muy seguido, esperá unos minutos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Historia inválida' }, { status: 400 })

  try {
    if (!(await reshareStory(auth.userId, id))) {
      return Response.json({ error: 'Esta historia ya no se puede compartir' }, { status: 404 })
    }
    return Response.json({ ok: true })
  } catch (error) {
    console.error('stories/reshare error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
