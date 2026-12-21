import { cronDenied } from '@/lib/cron-auth'
import { weddingByCode } from '@/lib/db'

// Ping diario (Vercel Cron, ver vercel.json): el plan gratis de Supabase pausa el proyecto tras unos 7 dias
// sin actividad. Hace una consulta minima (un codigo que no existe): no lee datos de nadie ni cambia nada.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const denied = cronDenied(req, 'keepalive')
  if (denied) return denied

  try {
    await weddingByCode('KEEPALIVE')
    return Response.json({ ok: true })
  } catch (e) {
    console.error('[keepalive] la base no respondio:', e instanceof Error ? e.message : e)
    return Response.json({ ok: false }, { status: 503 })
  }
}
