'use client'

import { useEffect } from 'react'
import { motion } from 'framer-motion'

const BURST = ['🔥', '✨', '😍', '💃', '🎉', '🔥', '✨', '🕺']

type Props = { preview: string | null; onDone: () => void }

// Festejo despues de subir la selfie: pasa solo en ~1,5 s o al tocar la pantalla
export default function SelfieCelebration({ preview, onDone }: Props) {
  useEffect(() => {
    const t = setTimeout(onDone, 1600)
    return () => clearTimeout(t)
  }, [onDone])

  return (
    <motion.button
      type="button"
      onClick={onDone}
      aria-label="Seguir"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-brand/95 text-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="relative">
        {BURST.map((e, i) => {
          const angle = (i / BURST.length) * Math.PI * 2
          return (
            <motion.span
              key={i}
              aria-hidden
              className="absolute left-1/2 top-1/2 -ml-4 -mt-4 text-3xl"
              initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
              animate={{ x: Math.cos(angle) * 130, y: Math.sin(angle) * 130, scale: 1, opacity: [0, 1, 1, 0] }}
              transition={{ duration: 1.3, delay: 0.15, ease: 'easeOut' }}
            >
              {e}
            </motion.span>
          )
        })}
        <motion.div
          className="h-36 w-36 overflow-hidden rounded-full bg-white/20 ring-4 ring-white"
          initial={{ scale: 0.3, rotate: -12 }}
          animate={{ scale: [0.3, 1.15, 1], rotate: [-12, 6, 0] }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="h-full w-full object-cover" />
          )}
        </motion.div>
      </div>
      <motion.p
        role="status"
        className="mt-10 px-8 text-center text-3xl font-bold"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.3, type: 'spring', stiffness: 260, damping: 14 }}
      >
        ¡Ah, te pasaste en facha! <span aria-hidden>🔥</span>
      </motion.p>
      <span className="mt-4 text-sm text-white/90">Tocá para seguir</span>
    </motion.button>
  )
}
