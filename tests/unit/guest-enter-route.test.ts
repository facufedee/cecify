import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// auth.ts lee JWT_SECRET al cargarse: hay que fijarlo antes de importar nada
vi.hoisted(() => {
  process.env.JWT_SECRET = 'secreto-de-prueba'
})

vi.mock('@/lib/db', () => ({ guestPinForLogin: vi.fn(), guestRegister: vi.fn(), guestPinAttempt: vi.fn() }))

import { POST } from '@/app/api/auth/guest/enter/route'
import { verifyToken } from '@/lib/auth'
import { guestPinAttempt, guestPinForLogin, guestRegister } from '@/lib/db'
import { hashPassword, verifyPassword } from '@/lib/password'

const GUEST = '11111111-1111-4111-8111-111111111111'
const CODE = 'ABC234'
const session = { userId: 'u1', role: 'guest' as const, sessionVersion: 1 }

const forLogin = vi.mocked(guestPinForLogin)
const register = vi.mocked(guestRegister)
const attempt = vi.mocked(guestPinAttempt)

// Una IP distinta por test: el limite por IP no se cruza entre casos
const request = (ip: string, body: unknown = { guestId: GUEST, code: CODE }) =>
  new Request('http://localhost/api/auth/guest/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  })

describe('POST /api/auth/guest/enter', () => {
  beforeEach(() => {
    forLogin.mockReset()
    register.mockReset()
    attempt.mockReset()
    vi.stubEnv('GUEST_SHARED_PIN', '1234')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('sin GUEST_SHARED_PIN no existe y no toca la base', async () => {
    vi.stubEnv('GUEST_SHARED_PIN', '')
    const res = await POST(request('10.0.0.1'))
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_AVAILABLE' })
    expect(forLogin).not.toHaveBeenCalled()
    expect(register).not.toHaveBeenCalled()
    expect(attempt).not.toHaveBeenCalled()
  })

  it('con un PIN invalido en la variable tampoco existe', async () => {
    vi.stubEnv('GUEST_SHARED_PIN', '12a4')
    const res = await POST(request('10.0.0.2'))
    expect(res.status).toBe(404)
    expect(forLogin).not.toHaveBeenCalled()
  })

  it('nombre sin registrar: lo registra con el PIN compartido y entra', async () => {
    forLogin.mockResolvedValue(null)
    register.mockResolvedValue({ status: 'ok', ...session })
    const res = await POST(request('10.0.0.3'))
    expect(res.status).toBe(200)
    const { token } = await res.json()
    expect(verifyToken(token)).toMatchObject({ userId: 'u1' })
    expect(register).toHaveBeenCalledTimes(1)
    const [guestId, hash, code] = register.mock.calls[0]
    expect(guestId).toBe(GUEST)
    expect(code).toBe(CODE)
    expect(await verifyPassword('1234', hash)).toBe(true)
  })

  it('registro cerrado: 403 CLOSED', async () => {
    forLogin.mockResolvedValue(null)
    register.mockResolvedValue({ status: 'closed' })
    const res = await POST(request('10.0.0.4'))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'CLOSED' })
  })

  it('nombre ya registrado con el PIN compartido: entra', async () => {
    forLogin.mockResolvedValue({ hash: await hashPassword('1234'), lockedUntil: null })
    attempt.mockResolvedValue({ status: 'ok', ...session })
    const res = await POST(request('10.0.0.5'))
    expect(res.status).toBe(200)
    expect(verifyToken((await res.json()).token)).toMatchObject({ userId: 'u1' })
    expect(attempt).toHaveBeenCalledWith(GUEST, true, CODE)
    expect(register).not.toHaveBeenCalled()
  })

  it('nombre con su propio PIN: 409 OWN_PIN sin gastarle intentos', async () => {
    forLogin.mockResolvedValue({ hash: await hashPassword('9876'), lockedUntil: null })
    const res = await POST(request('10.0.0.6'))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'OWN_PIN' })
    expect(attempt).not.toHaveBeenCalled()
  })

  it('carrera: si otro lo registro recien, entra por el login', async () => {
    forLogin.mockResolvedValueOnce(null).mockResolvedValueOnce({ hash: await hashPassword('1234'), lockedUntil: null })
    register.mockResolvedValue({ status: 'taken' })
    attempt.mockResolvedValue({ status: 'ok', ...session })
    const res = await POST(request('10.0.0.7'))
    expect(res.status).toBe(200)
    expect(attempt).toHaveBeenCalledTimes(1)
  })

  it('sin codigo valido: 400 WEDDING_CODE', async () => {
    const res = await POST(request('10.0.0.8', { guestId: GUEST, code: 'XX' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'WEDDING_CODE' })
  })
})
