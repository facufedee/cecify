import { ChevronRight, UserRound } from 'lucide-react'
import type { Tag } from '@/lib/tags'

// Renglon que abre PhotoTagger y muestra a quienes ya se etiqueto
export default function TagRow({ tags, disabled, onClick }: { tags: Tag[]; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="mt-3 flex w-full items-center gap-3 border-y border-ig-soft px-4 py-3 text-left text-sm active:bg-ig-soft disabled:opacity-50"
    >
      <UserRound size={20} aria-hidden />
      <span className="shrink-0 font-semibold">Etiquetar personas</span>
      <span className="min-w-0 flex-1 truncate text-right text-ig-muted">{tags.map((t) => t.name).join(', ')}</span>
      <ChevronRight size={18} aria-hidden className="shrink-0 text-ig-muted" />
    </button>
  )
}
