import { messagePreview, type ReplyPreview } from '@/lib/chat'

// El mensaje citado, dentro de la burbuja o arriba del campo de texto
export default function ReplyQuote({ reply, author, onDark = false }: { reply: ReplyPreview; author: string; onDark?: boolean }) {
  return (
    <span
      className={`flex min-w-0 items-center gap-2 overflow-hidden rounded-lg border-l-4 px-2.5 py-1.5 text-left text-xs ${
        onDark ? 'border-white/70 bg-black/15 text-white' : 'border-brand bg-cream text-neutral-700'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${onDark ? '' : 'text-brand-dark'}`}>{author}</span>
        <span className="line-clamp-2 break-words">{messagePreview(reply)}</span>
      </span>
      {reply.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={reply.imageUrl} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
      )}
    </span>
  )
}
