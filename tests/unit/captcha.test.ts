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
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await verifyCaptcha('any-token')).toBe(false)
  })

  it('accepts a token Cloudflare approves', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true }))))
    expect(await verifyCaptcha('token')).toBe(true)
  })

  it('denies when Cloudflare does not answer', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await verifyCaptcha('token')).toBe(false)
  })
})
