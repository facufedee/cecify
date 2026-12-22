'use client'

import { Volume2, VolumeX } from 'lucide-react'
import { setSound, useSound } from '@/lib/sound'

export default function SoundButton({ className = '' }: { className?: string }) {
  const on = useSound((s) => s.on)
  const Icon = on ? Volume2 : VolumeX
  return (
    <button
      type="button"
      aria-label={on ? 'Silenciar' : 'Activar el sonido'}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation()
        setSound(!on)
      }}
      className={`tap flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white ${className}`}
    >
      <Icon size={17} />
    </button>
  )
}
