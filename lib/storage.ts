import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { mediaInfo } from '@/lib/media'
import { supabaseServer, supabaseUrl } from '@/lib/supabase'

const BUCKET = 'profile-photos'
const MEDIA_BUCKET = 'media' // videos y musica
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

// ---- Videos y musica ----

const mediaBase = () => (useLocal ? '/uploads/media/' : `${supabaseUrl()}/storage/v1/object/public/${MEDIA_BUCKET}/`)

export const isOwnMediaUrl = (url: string, userId: string, kind: 'video' | 'audio') =>
  url.startsWith(`${mediaBase()}${userId}/${kind}-`) && !/\.\.|[?#]/.test(url)

// Direccion para que el navegador suba el archivo directo, sin pasar por el servidor (Vercel corta los pedidos en
// ~4,5 MB). `type` ya viene validado; el bucket vuelve a comprobar el tipo y el tamaño.
export const createMediaUpload = async (userId: string, type: string) => {
  const info = mediaInfo(type)
  if (!info) throw new Error('Tipo de archivo no admitido')
  const name = `${info.kind}-${randomBytes(12).toString('hex')}.${info.ext}`
  const url = `${mediaBase()}${userId}/${name}`
  if (useLocal) return { url, uploadUrl: `/api/media/local?file=${name}` }

  const { data, error } = await supabaseServer().storage.from(MEDIA_BUCKET).createSignedUploadUrl(`${userId}/${name}`)
  if (error) throw error
  return { url, uploadUrl: data.signedUrl }
}

// Solo desarrollo con LOCAL_DB=1: lo que en produccion hace la direccion firmada de Supabase
export const saveLocalMedia = async (userId: string, file: string, data: Buffer) => {
  if (!useLocal || !/^(video|audio)-[0-9a-f]{24}\.[a-z0-9]+$/.test(file)) return false
  const dir = path.join(process.cwd(), 'public', 'uploads', 'media', userId)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, file), data)
  return true
}

// Borra el archivo de una publicacion o cancion que ya no esta. Si falla no se corta nada: solo queda ocupando lugar.
export const deleteMedia = async (url: string | null | undefined) => {
  if (!url?.startsWith(mediaBase()) || url.includes('..')) return
  try {
    if (useLocal) return await rm(path.join(process.cwd(), 'public', url), { force: true })
    const { error } = await supabaseServer().storage.from(MEDIA_BUCKET).remove([url.slice(mediaBase().length)])
    if (error) throw error
  } catch (error) {
    console.error('storage/delete-media error:', error)
  }
}
