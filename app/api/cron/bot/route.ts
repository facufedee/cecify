import { publishBotPost } from '@/lib/bot-publish'
import { cronDenied } from '@/lib/cron-auth'
import { listBotWeddings } from '@/lib/db'

// El bot de la fiesta (Vercel Cron, una vez por dia, ver vercel.json). Corre todos los dias pero publica cada dos
// o tres: eso lo decide lib/bot.ts. Correrlo dos veces el mismo dia no publica de nuevo.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const denied = cronDenied(req, 'bot')
  if (denied) return denied

  try {
    let published = 0
    let failed = 0
    for (const wedding of await listBotWeddings()) {
      try {
        if (await publishBotPost(wedding)) published++
      } catch (error) {
        failed++ // que falle uno no frena a los demas
        console.error('[bot] no se pudo publicar:', error)
      }
    }
    return Response.json({ ok: failed === 0, published, failed }, { status: failed ? 500 : 200 })
  } catch (error) {
    console.error('[bot] error:', error)
    return Response.json({ ok: false }, { status: 503 })
  }
}
