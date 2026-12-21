'use client'

import { Copy, Reply } from 'lucide-react'
import { useDialog } from '@/components/a11y/useDialog'
import { messagePreview, REACTIONS } from '@/lib/chat'

// Lo que se puede hacer con un mensaje: reaccionar, responder o copiarlo
export default function MessageMenu({
  message,
  mine,
  onReact,
  onReply,
  onCopy,
  onClose,
}: {
  message: { content: string; imageUrl: string | null; shared: unknown }
  mine: string | null // la reaccion que ya puse
  onReact: (emoji: string | null) => void
  onReply: () => void
  onCopy: () => void
  onClose: () => void
}) {
  const dialogRef = useDialog<HTMLDivElement>(onClose)
  const item = 'flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm font-medium active:bg-cream'

  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Opciones del mensaje"
        tabIndex={-1}
        className="w-full select-none rounded-t-3xl bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="truncate px-5 pb-3 text-center text-xs text-neutral-500">{messagePreview(message)}</p>
        <div role="group" aria-label="Reaccionar" className="flex justify-between px-4 pb-3">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Reaccionar con ${emoji}`}
              aria-pressed={mine === emoji}
              onClick={() => onReact(mine === emoji ? null : emoji)}
              className={`flex h-12 w-12 items-center justify-center rounded-full text-2xl active:scale-110 ${mine === emoji ? 'bg-brand-soft ring-2 ring-brand' : 'bg-cream'}`}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="border-t border-neutral-100">
          <button type="button" onClick={onReply} className={item}>
            <Reply size={19} aria-hidden /> Responder
          </button>
          {message.content && !message.shared && (
            <button type="button" onClick={onCopy} className={item}>
              <Copy size={19} aria-hidden /> Copiar texto
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
