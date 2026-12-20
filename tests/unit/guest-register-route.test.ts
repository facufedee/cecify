import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/captcha', () => ({ verifyCaptcha: vi.fn() }))
vi.mock('@/lib/db', () => ({ guestRegister: vi.fn() }))

import { POST } from '@/app/api/auth/guest/register/route'
import { verifyCaptcha } from '@/lib/captcha'
import { guestRegister } from '@/lib/db'

const GUEST_ID = '11111111-1111-4111-8111-111111111111'

const request = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/auth/guest/register', {
    method: 'POST',
    // IP fija: el limite por IP (60 por minuto) no se alcanza con estos pocos pedidos
    headers: { 'x-forwarded-for': '10.0.0.1' },
    body: JSON.stringify(body),
  })

describe('POST /api/auth/guest/register', () => {
  beforeEach(() => {
    vi.mocked(verifyCaptcha).mockReset()
    vi.mocked(guestRegister).mockReset()
  })

  it('rechaza sin captcha valido y no registra', async () => {
    vi.mocked(verifyCaptcha).mockResolvedValue(false)
    const res = await POST(request({ guestId: GUEST_ID, pin: '1234', captcha: 'malo' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'CAPTCHA' })
    expect(guestRegister).not.toHaveBeenCalled()
  })

  it('con captcha valido pasa al registro en la base', async () => {
    vi.mocked(verifyCaptcha).mockResolvedValue(true)
    vi.mocked(guestRegister).mockResolvedValue({ status: 'closed' } as Awaited<ReturnType<typeof guestRegister>>)
    const res = await POST(request({ guestId: GUEST_ID, pin: '1234', captcha: 'ok' }))
    expect(verifyCaptcha).toHaveBeenCalledWith('ok', '10.0.0.1')
    expect(guestRegister).toHaveBeenCalledOnce()
    expect(res.status).toBe(403)
  })
})
