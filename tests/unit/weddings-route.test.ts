import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ createWedding: vi.fn(), weddingByCode: vi.fn() }))

import { POST } from '@/app/api/weddings/route'
import { GET as byCode } from '@/app/api/weddings/by-code/route'
import { weddingByCode } from '@/lib/db'

const request = () =>
  new Request('http://localhost/api/weddings', {
    method: 'POST',
    body: JSON.stringify({ partnerA: 'Ana', partnerB: 'Beto', username: 'anabeto', password: 'clave-segura-123' }),
  })

describe('POST /api/weddings', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('sin WEDDING_SIGNUP_ENABLED no deja crear casamientos', async () => {
    vi.stubEnv('WEDDING_SIGNUP_ENABLED', '')
    const res = await POST(request())
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'SIGNUP_DISABLED' })
  })
})

describe('GET /api/weddings/by-code', () => {
  afterEach(() => vi.unstubAllEnvs())

  const lookup = (ip: string) =>
    byCode(new Request('http://localhost/api/weddings/by-code?code=ABC234', { headers: { 'x-forwarded-for': ip } }))

  it('avisa si se entra sin PIN, sin mandar el PIN', async () => {
    vi.mocked(weddingByCode).mockResolvedValue({ id: 'w1', partnerA: 'Ana', partnerB: 'Beto', registrationOpen: true })
    vi.stubEnv('GUEST_SHARED_PIN', '1234')
    const shared = await (await lookup('10.1.0.1')).json()
    expect(shared).toMatchObject({ partnerA: 'Ana', sharedPin: true })
    expect(JSON.stringify(shared)).not.toContain('1234')
    expect(shared).not.toHaveProperty('id')

    vi.stubEnv('GUEST_SHARED_PIN', '')
    expect(await (await lookup('10.1.0.2')).json()).toMatchObject({ sharedPin: false })
  })
  const fixed = (ip: string) =>
    byCode(new Request('http://localhost/api/weddings/by-code', { headers: { 'x-forwarded-for': ip } }))

  it('sin codigo y con WEDDING_CODE devuelve el casamiento fijo con su codigo', async () => {
    vi.mocked(weddingByCode).mockResolvedValue({ id: 'w1', partnerA: 'Ana', partnerB: 'Beto', registrationOpen: true })
    vi.stubEnv('WEDDING_CODE', 'abc-234')
    const res = await fixed('10.2.0.1')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ partnerA: 'Ana', code: 'ABC234', fixed: true })
    expect(body).not.toHaveProperty('id')
    expect(weddingByCode).toHaveBeenLastCalledWith('ABC234')
  })

  it('sin codigo y sin WEDDING_CODE (o mal escrito) pide el codigo', async () => {
    vi.stubEnv('WEDDING_CODE', '')
    expect((await fixed('10.2.0.2')).status).toBe(400)
    vi.stubEnv('WEDDING_CODE', 'OOO111')
    const res = await fixed('10.2.0.3')
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'WEDDING_CODE' })
  })

  it('con codigo explicito no es el casamiento fijo', async () => {
    vi.mocked(weddingByCode).mockResolvedValue({ id: 'w1', partnerA: 'Ana', partnerB: 'Beto', registrationOpen: true })
    vi.stubEnv('WEDDING_CODE', 'CASA23')
    expect(await (await lookup('10.2.0.4')).json()).toMatchObject({ code: 'ABC234', fixed: false })
  })
})
