'use client'

import { useState } from 'react'

// Emojis a mano para el chat, sin depender del teclado del celular (en la computadora no hay uno)
const GROUPS = [
  { id: 'caras', icon: '😊', label: 'Caras', emojis: '😀 😂 🤣 😊 😍 🥰 😘 😉 😎 🤩 🥳 😋 😜 🤪 😏 🙃 😅 😇 🤗 🤭 🤔 🫣 😳 🥺 😢 😭 😱 😴 🤤 🙄 😬 🤯 🥵 😈 🤖 👻' },
  { id: 'gestos', icon: '👋', label: 'Gestos', emojis: '👋 👍 👎 👌 🤌 ✌️ 🤞 🤟 🤘 🤙 👏 🙌 🙏 💪 🫶 🤝 👀 💋 🙋 🤷 🤦 💅 🫡 🫠' },
  { id: 'amor', icon: '❤️', label: 'Amor', emojis: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💞 💓 💘 💖 💌 🌹 💐 🔥 ✨ ⭐ 💯 💥' },
  { id: 'fiesta', icon: '🎉', label: 'Fiesta', emojis: '🎉 🎊 💍 👰 🤵 💒 🕺 💃 🪩 🎶 🎤 🎸 📸 🎁 🎂 🍰 🥂 🍾 🍷 🍺 🍹 🧉 🍕 🍔 🥩 👗 👔 👠 🕶️ 🚗 🚕 ☀️ 🌙 🌧️' },
] as const

export default function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [group, setGroup] = useState<(typeof GROUPS)[number]['id']>('caras')
  const current = GROUPS.find((g) => g.id === group)!

  return (
    <div className="border-t border-neutral-100 bg-white" role="group" aria-label="Emojis">
      <div className="flex gap-1 px-3 pt-2">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-label={g.label}
            aria-pressed={g.id === group}
            onClick={() => setGroup(g.id)}
            className={`flex-1 rounded-lg py-1.5 text-xl ${g.id === group ? 'bg-brand-soft' : ''}`}
          >
            {g.icon}
          </button>
        ))}
      </div>
      <div className="grid h-44 grid-cols-8 content-start gap-y-1 overflow-y-auto px-3 py-2">
        {current.emojis.split(' ').map((e) => (
          <button key={e} type="button" aria-label={`Agregar ${e}`} onClick={() => onPick(e)} className="flex h-10 items-center justify-center rounded-lg text-2xl active:bg-cream">
            {e}
          </button>
        ))}
      </div>
    </div>
  )
}
