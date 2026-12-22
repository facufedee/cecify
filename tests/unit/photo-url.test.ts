import { describe, expect, it } from 'vitest'
import nextConfig from '../../next.config.mjs'
import { PHOTO_WIDTHS, photoSrc } from '@/lib/photo-url'

const BASE = 'https://abc.supabase.co/rest/v1/'
const PHOTO = 'https://abc.supabase.co/storage/v1/object/public/profile-photos/u1/a.jpg'

describe('photoSrc', () => {
  it('achica las fotos subidas', () => {
    expect(photoSrc(PHOTO, 'grid', BASE)).toBe(`/_next/image?url=${encodeURIComponent(PHOTO)}&w=384&q=75`)
    expect(photoSrc('/uploads/u1/a.jpg', 'avatar', undefined)).toContain('w=128')
  })

  it('deja igual lo que no es una foto nuestra', () => {
    for (const src of ['', '/icons/bot-fiesta.svg', 'blob:http://x/1', 'https://otro.supabase.co/storage/v1/object/public/profile-photos/a.jpg', `${PHOTO}?x=1`]) {
      expect(photoSrc(src, 'grid', BASE)).toBe(src)
    }
    expect(photoSrc(PHOTO, 'grid', undefined)).toBe(PHOTO)
    expect(photoSrc(PHOTO, 'grid', 'no es una url')).toBe(PHOTO)
  })

  it('next.config admite todos los anchos que se piden', () => {
    const allowed = [...nextConfig.images!.imageSizes!, ...nextConfig.images!.deviceSizes!]
    for (const w of Object.values(PHOTO_WIDTHS)) expect(allowed).toContain(w)
  })
})
