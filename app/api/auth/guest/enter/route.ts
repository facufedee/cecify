import { generateToken } from '@/lib/auth'
import { guestPinAttempt, guestPinForLogin, guestRegister } from '@/lib/db'
import { hashPassword, verifyPassword } from '@/lib/password'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { sharedGuestPin } from '@/lib/shared-pin'
import { isUuid } from '@/lib/validators'
import { parseWeddingCode } from '@/lib/wedding-code'

const fail = (error: string, status: number, code?: string) => Response.json({ error, ...(code ? { code } : {}) }, { status })

const untilText = (d: Date) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })

const locked = (until: Date) => fail(`Demasiados intentos con este nombre. Probá de nuevo a las ${untilText(until)}.`, 423, 'LOCKED')
const ownPin = () => fail('Este nombre ya tiene su propio PIN. Pedile a los novios que lo reinicien.', 409, 'OWN_PIN')

// POC: entrar sin PIN, solo eligiendo el nombre: { guestId, code? }. Existe solo con GUEST_SHARED_PIN.
// Por detras todos usan ese PIN: la primera vez registra el nombre (con el registro habilitado), despues inicia sesion.
// Riesgo aceptado para la prueba: cualquiera con el link puede entrar como cualquier invitado.
export async function POST(req: Request) {
  const pin = sharedGuestPin()
  if (pin === null) return fail('No disponible', 404, 'NOT_AVAILABLE')

  if (!rateLimit(`guest-enter:ip:${getClientIp(req)}`, 60, 10 * 60_000).ok) return fail('Demasiados intentos, esperá unos minutos', 429)

  const body = (await req.json().catch(() => null)) as { guestId?: unknown; code?: unknown } | null
  const code = parseWeddingCode(body?.code)
  if (code === null) return fail('El código del casamiento no es válido', 400, 'WEDDING_CODE')
  if (!isUuid(body?.guestId)) return fail('Elegí tu nombre de la lista', 400)
  const guestId = body.guestId as string

  try {
    let stored = await guestPinForLogin(guestId, code)
    if (!stored) {
      const result = await guestRegister(guestId, await hashPassword(pin), code)
      switch (result.status) {
        case 'ok':
          return Response.json({ token: generateToken(result.userId, result.role, { version: result.sessionVersion }) })
        case 'closed':
          return fail('El registro está momentáneamente inhabilitado.', 403, 'CLOSED')
        case 'taken':
          // Se registro recien (desde otro celular): sigue como login, una sola vez
          stored = await guestPinForLogin(guestId, code)
          if (!stored) return fail('No encontramos ese nombre en la lista', 404)
          break
        default:
          return fail('No encontramos ese nombre en la lista', 404)
      }
    }

    if (stored.lockedUntil && stored.lockedUntil > new Date()) return locked(stored.lockedUntil)
    // Un PIN propio (de antes de la POC) no cuenta como intento fallido: no le gasta intentos ni lo traba
    if (!(await verifyPassword(pin, stored.hash))) return ownPin()

    const result = await guestPinAttempt(guestId, true, code)
    switch (result.status) {
      case 'ok':
        return Response.json({ token: generateToken(result.userId, result.role, { version: result.sessionVersion }) })
      case 'wrong':
        return ownPin()
      case 'locked':
        return locked(result.until)
      default:
        return fail('Este nombre todavía no se registró', 404, 'NOT_REGISTERED')
    }
  } catch (error) {
    console.error('guest enter error:', error)
    return fail('Error del servidor', 500)
  }
}
