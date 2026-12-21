'use client'

import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'

// Foto de perfil en grande. Se cierra tocando en cualquier lado, con la X o con Escape.
export default function PhotoZoom({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const dialogRef = useDialog<HTMLDivElement>(onClose)

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Foto de perfil de ${name}`}
      tabIndex={-1}
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/90 p-4 outline-none focus-light"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onClick={onClose}
    >
      <motion.img
        src={src}
        alt={`Foto de perfil de ${name}`}
        className="max-h-full max-w-full rounded-2xl object-contain"
        initial={{ scale: 0.85 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.85 }}
        transition={{ duration: 0.15 }}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white"
      >
        <X size={24} />
      </button>
    </motion.div>
  )
}
