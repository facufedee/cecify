'use client'

import { Star } from 'lucide-react'
import { coupleLabelOf } from '@/lib/couple'
import { useWedding } from '@/lib/wedding-client'

// Distingue a los novios junto a su nombre: "★ Novia". No dibuja nada para el resto.
// `compact`: solo la estrella, donde no entra el texto (el lector de pantalla igual lo dice).
export default function CoupleBadge({ id, compact = false, className = '' }: { id?: string | null; compact?: boolean; className?: string }) {
  const label = coupleLabelOf(useWedding()?.couple, id)
  if (!label) return null

  if (compact) {
    return (
      <span title={label} className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 align-text-bottom ${className}`}>
        <Star size={10} fill="#fff" strokeWidth={0} aria-hidden />
        <span className="sr-only"> {label}</span>
      </span>
    )
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[11px] font-semibold leading-none text-amber-900 ${className}`}
    >
      <Star size={11} strokeWidth={0} className="fill-amber-500" aria-hidden />
      {label}
    </span>
  )
}
