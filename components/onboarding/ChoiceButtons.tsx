'use client'

import { motion } from 'framer-motion'
import { Check } from 'lucide-react'

export type Choice<T extends string> = { value: T; label: string; emoji?: string; hint?: string }

type Props<T extends string> = {
  label: string // nombre accesible del grupo (la pregunta)
  options: Choice<T>[]
  value: T | null
  onPick: (v: T) => void
}

// Opciones grandes de una sola respuesta: se tocan y el onboarding avanza solo
export default function ChoiceButtons<T extends string>({ label, options, value, onPick }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="space-y-3">
      {options.map((o, i) => {
        const on = value === o.value
        return (
          <motion.button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i + 0.1 }}
            whileTap={{ scale: 0.97 }}
            className={`flex w-full items-center gap-3 rounded-2xl border-2 px-5 py-4 text-left text-lg font-medium transition-colors ${
              on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-neutral-200 bg-white text-neutral-800 hover:border-brand'
            }`}
          >
            {o.emoji && (
              <span aria-hidden className="text-2xl">
                {o.emoji}
              </span>
            )}
            <span className="flex-1">
              <span className="block">{o.label}</span>
              {o.hint && <span className="block text-sm font-normal text-neutral-500">{o.hint}</span>}
            </span>
            {on && <Check size={22} className="shrink-0 text-brand" />}
          </motion.button>
        )
      })}
    </div>
  )
}
