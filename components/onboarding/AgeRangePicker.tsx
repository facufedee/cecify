'use client'

import { Minus, Plus } from 'lucide-react'
import { AGE_MAX, AGE_MIN } from '@/lib/profile-schema'

type Props = {
  min: number
  max: number
  onChange: (range: { prefAgeMin: number; prefAgeMax: number }) => void
}

const btn =
  'flex h-12 w-12 items-center justify-center rounded-full border-2 border-neutral-200 bg-white text-neutral-700 transition hover:border-brand active:scale-95 disabled:opacity-40'

function Stepper({
  label,
  value,
  canDown,
  canUp,
  onStep,
}: {
  label: string
  value: number
  canDown: boolean
  canUp: boolean
  onStep: (delta: number) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-1 flex-col items-center gap-3 rounded-3xl bg-cream px-3 py-5">
      <span className="text-sm font-medium text-neutral-600">{label}</span>
      <span aria-live="polite" className="text-5xl font-bold tabular-nums text-brand-dark">
        {value}
      </span>
      <div className="flex gap-3">
        <button type="button" aria-label={`${label}: menos`} disabled={!canDown} onClick={() => onStep(-1)} className={btn}>
          <Minus size={20} />
        </button>
        <button type="button" aria-label={`${label}: más`} disabled={!canUp} onClick={() => onStep(1)} className={btn}>
          <Plus size={20} />
        </button>
      </div>
    </div>
  )
}

// Dos contadores (desde / hasta). El minimo nunca pasa al maximo.
export default function AgeRangePicker({ min, max, onChange }: Props) {
  return (
    <div className="flex gap-3">
      <Stepper
        label="Desde"
        value={min}
        canDown={min > AGE_MIN}
        canUp={min < max}
        onStep={(d) => onChange({ prefAgeMin: min + d, prefAgeMax: max })}
      />
      <Stepper
        label="Hasta"
        value={max}
        canDown={max > min}
        canUp={max < AGE_MAX}
        onStep={(d) => onChange({ prefAgeMin: min, prefAgeMax: max + d })}
      />
    </div>
  )
}
