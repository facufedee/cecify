'use client'

import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import type { GuestCard } from '@/lib/guest-directory'
import { CAPTION_MAX } from '@/lib/photo-caption'
import { mentionQuery, suggestGuests, uniqueNames, type Mention } from '@/lib/mentions'

// El epigrafe de una publicacion. Al escribir @ ofrece invitados para mencionar.
// `people` = a quienes puede referirse un @ del texto; al guardar, mentionedIds() dice cuales quedaron.
export default function CaptionInput({
  value,
  onChange,
  setPeople,
}: {
  value: string
  onChange: (value: string) => void
  setPeople: Dispatch<SetStateAction<Mention[]>>
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const loading = useRef(false)
  const [guests, setGuests] = useState<GuestCard[]>([])
  const [typing, setTyping] = useState<ReturnType<typeof mentionQuery>>(null)

  // La lista se pide recien con el primer @. Si falla, se reintenta al seguir escribiendo.
  const loadGuests = async () => {
    if (loading.current) return
    loading.current = true
    try {
      const res = await authFetch('/api/guests')
      if (!res.ok) throw new Error()
      const list = ((await res.json()) as { guests: GuestCard[] }).guests
      setGuests(list)
      setPeople((prev) => [...prev, ...uniqueNames(list)])
    } catch {
      loading.current = false
    }
  }

  const track = (el: HTMLTextAreaElement) => {
    const next = mentionQuery(el.value, el.selectionStart)
    setTyping(next)
    if (next) void loadGuests()
  }

  const shown = typing ? suggestGuests(guests, typing.query) : []

  const pick = (g: GuestCard) => {
    const el = input.current
    if (!el || !typing) return
    const name = g.name.trim()
    const before = `${value.slice(0, typing.at)}@${name} `
    const next = before + value.slice(typing.at + 1 + typing.query.length).replace(/^ /, '')
    setTyping(null)
    if (next.length > CAPTION_MAX) return
    onChange(next)
    setPeople((prev) => [{ userId: g.userId, name }, ...prev]) // primero: gana si otro se llama igual
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(before.length, before.length)
    })
  }

  return (
    <div className="min-w-0 flex-1">
      <textarea
        ref={input}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          track(e.target)
        }}
        onSelect={(e) => track(e.currentTarget)}
        onBlur={() => setTyping(null)}
        maxLength={CAPTION_MAX}
        rows={4}
        placeholder="Escribe un epígrafe... Usá @ para mencionar"
        aria-label="Epígrafe"
        className="w-full resize-none bg-transparent text-base outline-none placeholder:text-ig-muted"
      />
      <p className="text-right text-xs text-ig-muted">
        {value.length}/{CAPTION_MAX}
      </p>
      {shown.length > 0 && (
        <ul aria-label="Invitados para mencionar" className="mt-1 overflow-hidden rounded-xl border border-ig-border">
          {shown.map((g) => (
            <li key={g.userId}>
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()} // que el texto no pierda el foco
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(g)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm font-semibold active:bg-ig-soft"
              >
                <StoryRing src={g.photo} size={32} ring={false} />
                <span className="truncate">{g.name}</span>
                <CoupleBadge id={g.userId} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
