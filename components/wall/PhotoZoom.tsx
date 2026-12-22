'use client'

import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import { usePinchZoom } from '@/components/wall/usePinchZoom'

// Una foto en grande (de perfil, o la del chat con `label`), con zoom de dos dedos. Se cierra tocando en cualquier lado, con la X o con Escape.
export default function PhotoZoom({
  src,
  name,
  label = `Foto de perfil de ${name}`,
  onClose,
}: {
  src: string
  name: string
  label?: string
  onClose: () => void
}) {
  const dialogRef = useDialog<HTMLDivElement>(onClose)
  usePinchZoom(dialogRef)

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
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
        alt={label}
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
