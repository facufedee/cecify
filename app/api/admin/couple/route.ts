import { adminOnly, badRequest, serverError } from '@/lib/admin-api'
import { isCoupleLabel, type CoupleLabel } from '@/lib/couple'
import { adminListPeople, adminSetCouple, weddingCouple } from '@/lib/db'
import { isUuid } from '@/lib/validators'

// Los novios elegidos y todos los que se pueden elegir (quienes ya tienen perfil)
export async function GET(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor
  try {
    const [couple, people] = await Promise.all([weddingCouple(actor.userId), adminListPeople(actor.userId)])
    return Response.json({ couple, people })
  } catch (error) {
    return serverError('admin/couple', error)
  }
}

const parse = (v: unknown): { userId: string | null; label: CoupleLabel } | null => {
  const { userId, label } = (v ?? {}) as { userId?: unknown; label?: unknown }
  if (!isCoupleLabel(label)) return null
  if (userId === null) return { userId, label }
  return isUuid(userId) ? { userId, label } : null
}

// { a: { userId, label }, b: { userId, label } }. userId null = sin elegir.
export async function PUT(req: Request) {
  const actor = await adminOnly(req)
  if (actor instanceof Response) return actor

  const body = (await req.json().catch(() => null)) as { a?: unknown; b?: unknown } | null
  const a = parse(body?.a)
  const b = parse(body?.b)
  if (!a || !b) return badRequest('Elegí a los novios de la lista')
  if (a.userId && a.userId === b.userId) return badRequest('Elegí a dos personas distintas')

  try {
    const status = await adminSetCouple(actor.userId, a, b)
    if (status === 'forbidden') return badRequest('No tenés permiso para esto', 403)
    if (status === 'invalid') return badRequest('Elegí a los novios de la lista')
    return Response.json({ couple: await weddingCouple(actor.userId) })
  } catch (error) {
    return serverError('admin/couple/put', error)
  }
}
