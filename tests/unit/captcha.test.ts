import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyCaptcha } from '@/lib/captcha'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('verifyCaptcha', () => {
  it('lets requests through in development when the secret is missing', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('TURNSTILE_SECRET_KEY', '')
    expect(await verifyCaptcha(undefined)).toBe(true)
  })

  it('denies requests in production when the secret is missing', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', '')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await verifyCaptcha('any-token')).toBe(false)
    expect(errorSpy).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('accepts a token Cloudflare approves', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true }))))
    expect(await verifyCaptcha('token')).toBe(true)
  })

  it('denies a token Cloudflare rejects', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }))))
    expect(await verifyCaptcha('token')).toBe(false)
  })

  it.each([undefined, '', 42, 'x'.repeat(2049)])('denies an invalid token (%s) without calling Cloudflare', async (token) => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await verifyCaptcha(token)).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('denies when Cloudflare does not answer', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await verifyCaptcha('token')).toBe(false)
  })
})
