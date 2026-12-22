// Versiones achicadas de las fotos. El original pesa cientos de KB (hasta 1440x1920): para un avatar o una grilla se
// pide a /_next/image una copia WebP del ancho justo, que queda guardada en la CDN y en el celular.
// Que direcciones se pueden achicar se limita en next.config.mjs. Sin imports de servidor.

// Anchos en pixeles reales (los celulares tienen 2 o 3 por cada pixel de CSS). Son pocos a proposito: cada ancho
// distinto de cada foto es una conversion mas. Si se agrega uno, va tambien en `images` de next.config.mjs.
export const PHOTO_WIDTHS = { avatar: 128, avatarBig: 256, grid: 384, full: 1080 } as const
export type PhotoWidth = keyof typeof PHOTO_WIDTHS

const storagePrefix = (base: string | undefined) => {
  try {
    return base ? `${new URL(base.trim()).origin}/storage/v1/object/public/profile-photos/` : null
  } catch {
    return null
  }
}

// La direccion achicada, o la misma si no es una foto subida (iconos, vista previa local, otro sitio)
export const photoSrc = (src: string, width: PhotoWidth, base = process.env.NEXT_PUBLIC_SUPABASE_URL) => {
  const prefix = storagePrefix(base)
  const ours = src.startsWith('/uploads/') || (prefix !== null && src.startsWith(prefix))
  if (!ours || /[?#]|\.\./.test(src)) return src
  return `/_next/image?url=${encodeURIComponent(src)}&w=${PHOTO_WIDTHS[width]}&q=75`
}
