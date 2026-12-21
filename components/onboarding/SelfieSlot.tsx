'use client'

import { motion } from 'framer-motion'
import { Camera, Loader2 } from 'lucide-react'

type Props = {
  preview: string | null
  uploading: boolean
  onFile: (file: File) => void
}

// Circulo grande para la selfie. En el celular abre directo la camara frontal (capture="user").
export default function SelfieSlot({ preview, uploading, onFile }: Props) {
  return (
    <motion.label
      whileTap={{ scale: 0.96 }}
      className="relative mx-auto flex h-56 w-56 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-cream ring-4 ring-cream-dark transition hover:ring-brand focus-within:ring-brand"
    >
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Tu selfie" className="absolute inset-0 h-full w-full object-cover" />
      )}

      {uploading ? (
        <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
          <Loader2 className="animate-spin" size={40} />
        </span>
      ) : preview ? (
        <span className="absolute inset-x-10 bottom-5 flex items-center justify-center gap-1.5 rounded-xl bg-black/50 py-1.5 text-xs font-medium text-white">
          <Camera size={14} /> Cambiar
        </span>
      ) : (
        <span className="flex flex-col items-center gap-2 text-brand-dark">
          <Camera size={44} />
          <span className="text-sm font-semibold">Sacate una selfie</span>
        </span>
      )}

      <input
        type="file"
        accept="image/*"
        capture="user"
        aria-label={preview ? 'Cambiar selfie' : 'Sacar o elegir una selfie'}
        className="sr-only"
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </motion.label>
  )
}
