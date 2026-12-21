import { createHash, timingSafeEqual } from 'node:crypto'

// Para las rutas de Vercel Cron (ver vercel.json). Vercel manda `Authorization: Bearer <CRON_SECRET>`.
// En produccion, sin CRON_SECRET se rechaza; en desarrollo se puede probar a mano. null = puede pasar.
const digest = (s: string) => createHash('sha256').update(s).digest()

export const cronDenied = (req: Request, label: string): Response | null => {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) {
    if (process.env.NODE_ENV !== 'production') return null
    console.error(`[${label}] falta CRON_SECRET en produccion: se rechaza la solicitud`)
    return Response.json({ ok: false }, { status: 503 })
  }
  const ok = timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))
  return ok ? null : Response.json({ ok: false }, { status: 401 })
}
