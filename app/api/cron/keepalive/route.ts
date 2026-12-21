import { createHash, timingSafeEqual } from 'node:crypto'
import { weddingByCode } from '@/lib/db'

// Ping diario (Vercel Cron, ver vercel.json): el plan gratis de Supabase pausa el proyecto tras unos 7 dias
// sin actividad. Hace una consulta minima (un codigo que no existe): no lee datos de nadie ni cambia nada.
// Vercel manda `Authorization: Bearer <CRON_SECRET>`; en produccion, sin CRON_SECRET se rechaza.
export const dynamic = 'force-dynamic'

const digest = (s: string) => createHash('sha256').update(s).digest()

const authorized = (req: Request, secret: string) =>
  timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[keepalive] falta CRON_SECRET en produccion: se rechaza la solicitud')
      return Response.json({ ok: false }, { status: 503 })
    }
  } else if (!authorized(req, secret)) {
    return Response.json({ ok: false }, { status: 401 })
  }

  try {
    await weddingByCode('KEEPALIVE')
    return Response.json({ ok: true })
  } catch (e) {
    console.error('[keepalive] la base no respondio:', e instanceof Error ? e.message : e)
    return Response.json({ ok: false }, { status: 503 })
  }
}
