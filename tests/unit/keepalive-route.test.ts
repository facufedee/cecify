import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ weddingByCode: vi.fn() }))

import { GET } from '@/app/api/cron/keepalive/route'
import { weddingByCode } from '@/lib/db'

const byCode = vi.mocked(weddingByCode)

const request = (auth?: string) =>
  new Request('http://localhost/api/cron/keepalive', { headers: auth ? { authorization: auth } : {} })

describe('GET /api/cron/keepalive', () => {
  beforeEach(() => {
    byCode.mockReset()
    byCode.mockResolvedValue(null)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('con el secreto correcto consulta la base y responde ok', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    const res = await GET(request('Bearer s3cret'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(byCode).toHaveBeenCalledTimes(1)
  })

  it.each([undefined, 'Bearer otro', 's3cret', 'bearer s3cret'])('con autorizacion %s responde 401 sin tocar la base', async (auth) => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    const res = await GET(request(auth))
    expect(res.status).toBe(401)
    expect(byCode).not.toHaveBeenCalled()
  })

  it('en produccion sin CRON_SECRET se rechaza sin tocar la base', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('CRON_SECRET', '')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await GET(request('Bearer '))
    expect(res.status).toBe(503)
    expect(byCode).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalled()
  })

  it('en desarrollo sin CRON_SECRET se puede probar a mano', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CRON_SECRET', '')
    const res = await GET(request())
    expect(res.status).toBe(200)
    expect(byCode).toHaveBeenCalledTimes(1)
  })

  it('si la base falla responde 503 y lo deja en el log', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    byCode.mockRejectedValue(new Error('fetch failed'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await GET(request('Bearer s3cret'))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ ok: false })
    expect(error).toHaveBeenCalled()
  })
})
