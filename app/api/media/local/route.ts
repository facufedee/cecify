import { getAuth, unauthorized } from '@/lib/api-auth'
import { saveLocalMedia } from '@/lib/storage'

// Solo desarrollo con LOCAL_DB=1: recibe el archivo como lo haria la direccion firmada de Supabase
export async function PUT(req: Request) {
  if (process.env.LOCAL_DB !== '1' || process.env.NODE_ENV === 'production') return new Response(null, { status: 404 })

  const auth = await getAuth(req)
  if (!auth) return unauthorized()

  const file = (await req.formData()).get('')
  if (!(file instanceof File)) return Response.json({ error: 'Falta el archivo' }, { status: 400 })
  const saved = await saveLocalMedia(auth.userId, new URL(req.url).searchParams.get('file') ?? '', Buffer.from(await file.arrayBuffer()))
  return saved ? Response.json({ ok: true }) : Response.json({ error: 'Archivo inválido' }, { status: 400 })
}
