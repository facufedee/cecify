'use client'

import { useState, type ComponentProps } from 'react'
import { photoSrc, type PhotoWidth } from '@/lib/photo-url'

type Props = Omit<ComponentProps<'img'>, 'src' | 'width'> & { src: string; width: PhotoWidth }

// Una foto subida, bajada del tamaño que hace falta. Si la version achicada falla (por ejemplo, se llego al limite de
// conversiones de Vercel) usa la original; `onError` avisa recien si tampoco esa carga.
export default function Photo({ src, width, alt = '', onError, ...rest }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const small = photoSrc(src, width)
  const original = failed === src || small === src
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      decoding="async"
      {...rest}
      src={original ? src : small}
      alt={alt}
      onError={(e) => (original ? onError?.(e) : setFailed(src))}
    />
  )
}
