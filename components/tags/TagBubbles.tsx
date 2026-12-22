import { X } from 'lucide-react'
import type { Tag } from '@/lib/tags'

// Las etiquetas sobre la foto. El contenedor tiene que medir lo mismo que la foto. Con `removable`, tocarlas las quita.
export default function TagBubbles({ tags, onTag, removable = false }: { tags: Tag[]; onTag: (userId: string) => void; removable?: boolean }) {
  return tags.map((t) => {
    const above = t.y > 0.85 // cerca del borde de abajo va hacia arriba, para que no quede cortada
    return (
      <button
        key={t.userId}
        type="button"
        aria-label={removable ? `Quitar la etiqueta de ${t.name}` : `Ver perfil de ${t.name}`}
        onClick={(e) => {
          e.stopPropagation()
          onTag(t.userId)
        }}
        className="absolute flex max-w-[60%] items-center gap-1 rounded-md bg-black/80 px-2.5 py-1.5 text-xs font-semibold text-white"
        // Corrida segun donde esta: en los costados no se sale de la foto
        style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, transform: `translate(${-t.x * 100}%, ${above ? '-100%' : '0'})` }}
      >
        <span className="truncate">{t.name}</span>
        {removable && <X size={13} aria-hidden className="shrink-0" />}
      </button>
    )
  })
}
