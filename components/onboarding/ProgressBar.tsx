'use client'

import { motion } from 'framer-motion'

// Barra fina arriba del onboarding: cuanto falta para terminar
export default function ProgressBar({ current, total }: { current: number; total: number }) {
  const pct = Math.round((current / total) * 100)
  return (
    <div
      role="progressbar"
      aria-label="Progreso"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={current}
      aria-valuetext={`Pregunta ${current} de ${total}`}
      className="h-2 w-full overflow-hidden rounded-full bg-cream-dark"
    >
      <motion.div
        className="h-full rounded-full bg-brand"
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </div>
  )
}
