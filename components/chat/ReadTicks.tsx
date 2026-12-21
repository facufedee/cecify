import { Check, CheckCheck } from 'lucide-react'

// Una tilde = enviado; dos = leido
export default function ReadTicks({ read, size = 14, className = '' }: { read: boolean; size?: number; className?: string }) {
  const Icon = read ? CheckCheck : Check
  return (
    <>
      <Icon size={size} strokeWidth={2.5} aria-hidden className={`inline-block shrink-0 ${className}`} />
      <span className="sr-only">{read ? 'Leído' : 'Enviado'}</span>
    </>
  )
}
