// Headers de seguridad para todas las respuestas. La sesion vive en localStorage, asi que lo que mas
// importa es que otra pagina no pueda meter la app en un iframe (clickjacking) ni que el navegador
// adivine tipos de archivo (una "foto" interpretada como HTML).
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Las fotos se eligen con <input type="file">: no hace falta pedir camara, microfono ni ubicacion
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
]

// Fotos que /_next/image puede achicar (ver lib/photo-url.ts): solo las del bucket de este proyecto, para que nadie
// use nuestro cupo con imagenes de otro sitio. Sin la variable (CI) solo quedan las locales.
const storagePatterns = () => {
  try {
    return [new URL('/storage/v1/object/public/profile-photos/**', new URL(process.env.NEXT_PUBLIC_SUPABASE_URL.trim()).origin)]
  } catch {
    return []
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite (base local de desarrollo) carga archivos wasm en runtime: no bundlear
  serverExternalPackages: ['@electric-sql/pglite'],
  images: {
    remotePatterns: storagePatterns(),
    localPatterns: [{ pathname: '/uploads/**', search: '' }],
    // Los mismos anchos que PHOTO_WIDTHS
    imageSizes: [128, 256, 384],
    deviceSizes: [1080],
    qualities: [75],
    minimumCacheTTL: 2678400, // 31 dias: el nombre del archivo es al azar, una foto nunca cambia
    maximumRedirects: 0,
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
};

export default nextConfig;
