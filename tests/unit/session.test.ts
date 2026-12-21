import { beforeEach, describe, expect, it, vi } from 'vitest'

// auth.ts lee JWT_SECRET al cargarse: hay que fijarlo antes de importar nada
vi.hoisted(() => {
  process.env.JWT_SECRET = 'secreto-de-prueba'
})

vi.mock('@/lib/db', () => ({ getSessionInfo: vi.fn(), getUserRole: vi.fn() }))

import jwt from 'jsonwebtoken'
import { getAuth, requireRole } from '@/lib/api-auth'
import { POST as refresh } from '@/app/api/auth/refresh/route'
import { generateToken, MAX_SESSION_SECONDS, maxSessionFor, TOKEN_TTL_SECONDS, tokenTtlFor, verifyToken } from '@/lib/auth'
import { getSessionInfo, getUserRole } from '@/lib/db'
import { clearSessionCache, forgetSession, loadSession, SESSION_CACHE_MS } from '@/lib/session'

const req = (token?: string) =>
  new Request('http://x/api', { headers: token ? { authorization: `Bearer ${token}` } : {} })

const DAY = 24 * 3600
const info = vi.mocked(getSessionInfo)
const role = vi.mocked(getUserRole)

beforeEach(() => {
  clearSessionCache()
  info.mockReset()
  role.mockReset()
})

describe('token', () => {
  it('lleva version, inicio de sesion y dura 12 h', () => {
    const t = verifyToken(generateToken('u1', 'admin', { version: 3 }))!
    expect(t).toMatchObject({ userId: 'u1', role: 'admin', v: 3 })
    expect(t.sa).toBeGreaterThan(0)
    expect(t.exp! - t.iat!).toBe(TOKEN_TTL_SECONDS)
  })

  it('al renovar conserva el inicio de la sesion original', () => {
    const start = Math.floor(Date.now() / 1000) - 3600
    const t = verifyToken(generateToken('u1', 'guest', { version: 1, sessionStart: start }))!
    expect(t.sa).toBe(start)
  })

  it('los invitados quedan logueados 30 dias; organizadores 12 h (tope 72 h)', () => {
    const guest = verifyToken(generateToken('u1', 'guest'))!
    expect(guest.exp! - guest.iat!).toBe(30 * DAY)
    const admin = verifyToken(generateToken('u1', 'admin'))!
    expect(admin.exp! - admin.iat!).toBe(12 * 3600)
    expect(tokenTtlFor('superadmin')).toBe(12 * 3600)
    expect(maxSessionFor('guest')).toBe(30 * DAY)
    expect(maxSessionFor('admin')).toBe(72 * 3600)
  })

  it('al renovar, el token nunca vence despues del tope de la sesion', () => {
    const start = Math.floor(Date.now() / 1000) - 29 * DAY
    const t = verifyToken(generateToken('u1', 'guest', { sessionStart: start }))!
    expect(t.exp).toBe(start + 30 * DAY)
  })

  it('rechaza firmas ajenas y basura', () => {
    expect(verifyToken(jwt.sign({ userId: 'u1' }, 'otro-secreto'))).toBeNull()
    expect(verifyToken('basura')).toBeNull()
  })

  it('solo acepta HS256 (ni otro algoritmo con el mismo secreto ni tokens sin firma)', () => {
    expect(verifyToken(jwt.sign({ userId: 'u1' }, 'secreto-de-prueba', { algorithm: 'HS512' }))).toBeNull()
    const [, body] = jwt.sign({ userId: 'u1' }, 'secreto-de-prueba').split('.')
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${body}.`
    expect(verifyToken(unsigned)).toBeNull()
  })

  it('rechaza un token bien firmado sin userId', () => {
    expect(verifyToken(jwt.sign({ role: 'admin' }, 'secreto-de-prueba'))).toBeNull()
  })
})

describe('cache de sesion', () => {
  it('no vuelve a la base dentro de la ventana y si despues', async () => {
    const loader = vi.fn().mockResolvedValue({ version: 0, role: 'guest' })
    await loadSession('a', loader, 1000)
    await loadSession('a', loader, 1000 + SESSION_CACHE_MS - 1)
    expect(loader).toHaveBeenCalledTimes(1)
    await loadSession('a', loader, 1000 + SESSION_CACHE_MS + 1)
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('forgetSession obliga a consultar de nuevo (asi una revocacion rige al instante en esta instancia)', async () => {
    const loader = vi.fn().mockResolvedValueOnce({ version: 0, role: 'guest' }).mockResolvedValueOnce({ version: 1, role: 'guest' })
    expect((await loadSession('a', loader, 1000))?.version).toBe(0)
    forgetSession('a')
    expect((await loadSession('a', loader, 1001))?.version).toBe(1)
  })

  it('tambien recuerda que un usuario no existe', async () => {
    const loader = vi.fn().mockResolvedValue(null)
    expect(await loadSession('x', loader, 1000)).toBeNull()
    expect(await loadSession('x', loader, 1001)).toBeNull()
    expect(loader).toHaveBeenCalledTimes(1)
  })
})

describe('getAuth', () => {
  it('sin token o con token invalido no toca la base', async () => {
    expect(await getAuth(req())).toBeNull()
    expect(await getAuth(req('basura'))).toBeNull()
    expect(info).not.toHaveBeenCalled()
  })

  it('acepta una sesion vigente y devuelve el rol ACTUAL de la base, no el del token', async () => {
    info.mockResolvedValue({ version: 2, role: 'admin' })
    const auth = await getAuth(req(generateToken('u1', 'guest', { version: 2 })))
    expect(auth).toMatchObject({ userId: 'u1', role: 'admin', version: 2 })
  })

  it('rechaza si la version cambio (sesiones revocadas)', async () => {
    info.mockResolvedValue({ version: 3, role: 'guest' })
    expect(await getAuth(req(generateToken('u1', 'guest', { version: 2 })))).toBeNull()
  })

  it('rechaza si el usuario ya no existe', async () => {
    info.mockResolvedValue(null)
    expect(await getAuth(req(generateToken('u1', 'guest')))).toBeNull()
  })

  it('un token anterior a las sesiones revocables (sin version) vale mientras la version sea 0', async () => {
    const legacy = jwt.sign({ userId: 'u1', role: 'guest' }, 'secreto-de-prueba', { expiresIn: 60 })
    info.mockResolvedValue({ version: 0, role: 'guest' })
    expect(await getAuth(req(legacy))).toMatchObject({ userId: 'u1' })
    clearSessionCache()
    info.mockResolvedValue({ version: 1, role: 'guest' })
    expect(await getAuth(req(legacy))).toBeNull()
  })

  it('el inicio de sesion sale del token; en uno viejo, de cuando se emitio', async () => {
    info.mockResolvedValue({ version: 0, role: 'guest' })
    const start = Math.floor(Date.now() / 1000) - 3600
    expect((await getAuth(req(generateToken('u1', 'guest', { sessionStart: start }))))?.sessionStart).toBe(start)
    const legacy = jwt.sign({ userId: 'u1', role: 'guest' }, 'secreto-de-prueba', { expiresIn: 60 })
    const iat = (jwt.decode(legacy) as { iat: number }).iat
    clearSessionCache()
    expect((await getAuth(req(legacy)))?.sessionStart).toBe(iat)
  })

  it('un invitado que paso a organizador pierde la sesion de 30 dias: rige el tope de 72 h', async () => {
    const token = generateToken('u1', 'guest', { sessionStart: Math.floor(Date.now() / 1000) - 4 * DAY })
    info.mockResolvedValue({ version: 0, role: 'guest' })
    expect((await getAuth(req(token)))?.userId).toBe('u1')
    clearSessionCache()
    info.mockResolvedValue({ version: 0, role: 'superadmin' })
    expect(await getAuth(req(token))).toBeNull()
  })

  it('el tope de la sesion es de 72 h', () => {
    expect(MAX_SESSION_SECONDS).toBe(72 * 3600)
  })
})

describe('POST /api/auth/refresh', () => {
  const now = () => Math.floor(Date.now() / 1000)
  const call = (userId: string, tokenRole: 'guest' | 'admin', ageSeconds: number) =>
    refresh(new Request('http://x/api/auth/refresh', {
      method: 'POST',
      headers: { authorization: `Bearer ${generateToken(userId, tokenRole, { sessionStart: now() - ageSeconds + 60 })}` },
    }))

  it('un invitado con 10 dias de sesion renueva; con mas de 30 tiene que volver a entrar', async () => {
    info.mockResolvedValue({ version: 0, role: 'guest' })
    const ok = await call('g1', 'guest', 10 * DAY)
    expect(ok.status).toBe(200)
    expect(verifyToken((await ok.json()).token)?.role).toBe('guest')

    const old = await refresh(new Request('http://x/api/auth/refresh', {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt.sign({ userId: 'g2', role: 'guest', v: 0, sa: now() - 31 * DAY }, 'secreto-de-prueba', { expiresIn: 3600 })}` },
    }))
    expect(old.status).toBe(401)
  })

  it('un organizador con mas de 72 h de sesion tiene que volver a entrar', async () => {
    info.mockResolvedValue({ version: 0, role: 'admin' })
    const old = await refresh(new Request('http://x/api/auth/refresh', {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt.sign({ userId: 'a1', role: 'admin', v: 0, sa: now() - 73 * 3600 }, 'secreto-de-prueba', { expiresIn: 3600 })}` },
    }))
    expect(old.status).toBe(401)
    expect((await call('a2', 'admin', 10 * 3600)).status).toBe(200)
  })
})

describe('requireRole', () => {
  it('lee el rol directo de la base (sin cache): quitar un permiso rige al instante', async () => {
    info.mockResolvedValue({ version: 0, role: 'admin' }) // la cache todavia dice admin
    role.mockResolvedValue('guest') // pero en la base ya no lo es
    const res = await requireRole(req(generateToken('u1', 'admin')), ['admin', 'superadmin'])
    expect(res).toBeInstanceOf(Response)
    expect((res as Response).status).toBe(403)
  })

  it('deja pasar a quien tiene el rol y responde 401 si la sesion no vale', async () => {
    info.mockResolvedValue({ version: 0, role: 'admin' })
    role.mockResolvedValue('admin')
    expect(await requireRole(req(generateToken('u1', 'admin')), ['admin'])).toEqual({ userId: 'u1', role: 'admin' })

    clearSessionCache()
    info.mockResolvedValue(null)
    expect(((await requireRole(req(generateToken('u1', 'admin')), ['admin'])) as Response).status).toBe(401)
  })
})
