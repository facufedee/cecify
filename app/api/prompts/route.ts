import { getAuth, unauthorized } from '@/lib/api-auth'
import { listPhotoPrompts } from '@/lib/db'

// Las consignas de fotos del casamiento, la mas nueva primero
export async function GET(req: Request) {
  const auth = await getAuth(req)
  if (!auth) return unauthorized()
  try {
    return Response.json({ prompts: await listPhotoPrompts(auth.userId) })
  } catch (error) {
    console.error('prompts error:', error)
    return Response.json({ error: 'Error del servidor' }, { status: 500 })
  }
}
