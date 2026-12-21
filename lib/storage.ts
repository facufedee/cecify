import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { supabaseServer, supabaseUrl } from '@/lib/supabase'

const BUCKET = 'profile-photos'
const useLocal = process.env.LOCAL_DB === '1' && process.env.NODE_ENV !== 'production'

// Prefijo publico de las fotos de un usuario. Sirve para validar que una URL
// que llega en un perfil realmente salio de nuestro storage y es del propio usuario.
const publicPrefix = (userId: string) =>
  useLocal
    ? `/uploads/${userId}/`
    : `${supabaseUrl()}/storage/v1/object/public/${BUCKET}/${userId}/`

export const isOwnPhotoUrl = (url: string, userId: string) =>
  url.startsWith(publicPrefix(userId)) && !url.includes('..')

// Baja una foto de nuestro storage (de cualquier usuario). Lanza si la URL no es nuestra: nunca pide otra direccion.
export const loadPhoto = async (url: string): Promise<Buffer> => {
  const ours = useLocal ? '/uploads/' : `${supabaseUrl()}/storage/v1/object/public/${BUCKET}/`
  if (!url.startsWith(ours) || url.includes('..')) throw new Error('La foto no es de nuestro storage')
  if (useLocal) return readFile(path.join(process.cwd(), 'public', url))
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`No se pudo bajar la foto (${res.status})`)
  return Buffer.from(await res.arrayBuffer())
}

// Guarda un JPEG ya procesado y devuelve su URL publica
export const savePhoto = async (userId: string, jpeg: Buffer) => {
  const file = `${randomBytes(12).toString('hex')}.jpg`

  if (useLocal) {
    const dir = path.join(process.cwd(), 'public', 'uploads', userId)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, file), jpeg)
    return `${publicPrefix(userId)}${file}`
  }

  const supabase = supabaseServer()
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(`${userId}/${file}`, jpeg, { contentType: 'image/jpeg', cacheControl: '31536000, immutable' })
  if (error) throw error
  return supabase.storage.from(BUCKET).getPublicUrl(`${userId}/${file}`).data.publicUrl
}
