'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { btn, Card, inputClass } from '@/components/admin/ui'
import type { CoupleNames } from '@/lib/profile-schema'
import { inviteMessage, whatsappLink } from '@/lib/wedding-client'

type Props = { url: string; names: CoupleNames | null }

// Mensaje listo para pasar por WhatsApp: se puede editar, copiar o abrir directo en WhatsApp
export default function InviteShare({ url, names }: Props) {
  const suggested = inviteMessage(names, url)
  // null = sin tocar: sigue al sugerido si cambian el link o los nombres
  const [custom, setCustom] = useState<string | null>(null)
  const text = custom ?? suggested
  const edited = custom !== null
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  const copyText = async () => {
    let ok = true
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      ok = false // sin permiso para el portapapeles: que lo copien a mano
    }
    setCopy(ok ? 'copied' : 'failed')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopy('idle'), ok ? 2000 : 4000)
  }

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="text-base font-semibold">Invitar por WhatsApp</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Un mensaje listo con el link del casamiento. Mandalo a cada invitado o pegalo en el grupo.
        </p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Mensaje</span>
        <textarea
          className={`${inputClass} min-h-36`}
          value={text}
          onChange={(e) => setCustom(e.target.value)}
        />
      </label>
      {edited && !text.includes(url) && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">El mensaje ya no tiene el link del casamiento.</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <a
          className={btn.primary}
          href={whatsappLink(text)}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!text.trim()}
          onClick={(e) => !text.trim() && e.preventDefault()}
        >
          <MessageCircle size={16} /> Mandar por WhatsApp
        </a>
        <button type="button" className={btn.secondary} onClick={copyText} disabled={!text.trim()}>
          {copy === 'copied' ? <Check size={15} /> : <Copy size={15} />} Copiar mensaje
        </button>
        {edited && (
          <button type="button" className={btn.ghost} onClick={() => setCustom(null)}>
            Volver al original
          </button>
        )}
        <span aria-live="polite" className={`text-sm font-medium ${copy === 'failed' ? 'text-red-600' : 'text-brand'}`}>
          {copy === 'copied' && 'Copiado'}
          {copy === 'failed' && 'No se pudo copiar, seleccionalo y copialo a mano'}
        </span>
      </div>
    </Card>
  )
}
