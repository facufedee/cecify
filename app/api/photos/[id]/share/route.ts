import { after } from 'next/server'
import { getAuth, unauthorized } from '@/lib/api-auth'
import { getUserContext, listPhotos, sendMessage, sharePhotoToStory, startConversation, type ChatMessage } from '@/lib/db'
import { notifyMessages } from '@/lib/message-notify'
import { rateLimit } from '@/lib/rate-limit'
import { SHARE_MAX_PEOPLE, SHARE_TEXT_MAX, SHARED_TEXT } from '@/lib/share'
import { isUuid } from '@/lib/validators'

// { userIds?, story?, text? }: manda la publicacion por mensaje a esas personas y/o la pone en mi historia.
// El texto va como un mensaje aparte, y en la historia como epigrafe. Devuelve { sent, story }: a cuantos les llego.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const limit = rateLimit(`photo-share:${auth.userId}`, 20, 10 * 60_000)
  if (!limit.ok) {
    return Response.json(
      { error: 'Estás compartiendo muy seguido, esperá unos minutos' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Foto inválida' }, { status: 400 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body inválido' }, { status: 400 })
  }
  const { userIds = [], story = false, text: rawText } = (body ?? {}) as Record<string, unknown>
  if (!Array.isArray(userIds) || !userIds.every(isUuid)) return Response.json({ error: 'Personas inválidas' }, { status: 400 })
  const people = [...new Set(userIds as string[])]
  if (people.length > SHARE_MAX_PEOPLE) {
    return Response.json({ error: `Podés elegir hasta ${SHARE_MAX_PEOPLE} personas` }, { status: 400 })
  }
  if (people.length === 0 && story !== true) return Response.json({ error: 'Elegí con quién compartirla' }, { status: 400 })
  const text = typeof rawText === 'string' ? rawText.trim() : ''
  if (text.length > SHARE_TEXT_MAX) {
    return Response.json({ error: `El texto admite hasta ${SHARE_TEXT_MAX} caracteres` }, { status: 400 })
  }

  try {
    const [photo] = await listPhotos(auth.userId, { photo: id, limit: 1 })
    if (!photo) return Response.json({ error: 'Esta publicación ya no está disponible' }, { status: 404 })

    const inStory = story === true && (await sharePhotoToStory(auth.userId, id, text))
    const delivered: (ChatMessage & { toUserId: string })[][] = []
    for (const person of people) {
      const conversation = await startConversation(auth.userId, person)
      const shared = conversation && (await sendMessage(auth.userId, conversation, SHARED_TEXT, { sharedPhoto: id }))
      if (!shared) continue // se bloquearon o se fue mientras se elegia
      const note = text ? await sendMessage(auth.userId, conversation, text) : null
      delivered.push(note ? [shared, note] : [shared])
    }
    if (!inStory && delivered.length === 0) return Response.json({ error: 'No se pudo compartir' }, { status: 409 })

    after(async () => {
      const fromName = (await getUserContext(auth.userId))?.profile?.name ?? 'Alguien'
      await Promise.allSettled(delivered.map((messages) => notifyMessages(messages, fromName)))
    })
    return Response.json({ sent: delivered.length, story: inStory })
  } catch (error) {
    console.error('photos/share error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
