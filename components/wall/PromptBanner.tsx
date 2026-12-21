import Link from 'next/link'
import type { PhotoPrompt } from '@/lib/db'

export const photosLabel = (n: number) => (n === 0 ? 'Sé la primera persona en sumarse' : n === 1 ? 'Ver la foto' : `Ver las ${n} fotos`)

// La consigna del momento, arriba del muro
export default function PromptBanner({ prompt }: { prompt: PhotoPrompt }) {
  return (
    <section aria-label="Consigna de fotos" className="mx-3 mb-3 mt-1 flex items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3">
      <span className="text-2xl" aria-hidden>
        📸
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-brand-dark">Consigna</p>
        <p className="text-sm font-bold leading-snug">{prompt.text}</p>
        {prompt.photos > 0 ? (
          <Link href={`/photos/c/${prompt.id}`} className="tap relative text-xs font-semibold text-brand-dark underline">
            {photosLabel(prompt.photos)}
          </Link>
        ) : (
          <p className="text-xs text-ig-muted">{photosLabel(0)}</p>
        )}
      </div>
      <Link href={`/photos/new?prompt=${prompt.id}`} className="shrink-0 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white">
        Participar
      </Link>
    </section>
  )
}
