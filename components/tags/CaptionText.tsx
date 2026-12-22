import { splitMentions, type Mention } from '@/lib/mentions'

// El texto de una publicacion, con las menciones como enlaces al perfil
export default function CaptionText({ text, mentions, onOpen }: { text: string; mentions: Mention[]; onOpen: (userId: string) => void }) {
  return splitMentions(text, mentions).map((part, i) =>
    part.userId ? (
      <button key={i} type="button" onClick={() => onOpen(part.userId!)} className="text-ig-link">
        {part.text}
      </button>
    ) : (
      <span key={i}>{part.text}</span>
    )
  )
}
