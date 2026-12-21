'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { btn, Card, ErrorNote, inputClass, Spinner } from '@/components/admin/ui'
import { adminJson, errorMessage } from '@/lib/admin-client'
import { COUPLE_LABELS, type CoupleLabel, type CoupleMember } from '@/lib/couple'
import type { Person } from '@/lib/db/couple'
import type { CoupleNames } from '@/lib/profile-schema'
import { setWeddingCouple } from '@/lib/wedding-client'

type Choice = { userId: string | null; label: CoupleLabel }

// Que invitados son los novios: su nombre lleva una insignia en toda la app
export default function CouplePicker({ names, onSaved }: { names: CoupleNames; onSaved: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [a, setA] = useState<Choice>({ userId: null, label: 'novia' })
  const [b, setB] = useState<Choice>({ userId: null, label: 'novio' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    adminJson<{ couple: CoupleMember[]; people: Person[] }>('/api/admin/couple')
      .then((d) => {
        for (const m of d.couple) (m.partner === 'a' ? setA : setB)({ userId: m.userId, label: m.label })
        setPeople(d.people)
      })
      .catch((e) => setError(errorMessage(e)))
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { couple } = await adminJson<{ couple: CoupleMember[] }>('/api/admin/couple', { method: 'PUT', json: { a, b } })
      setWeddingCouple(couple)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const row = (name: string, value: Choice, set: (c: Choice) => void) => (
    <div className="grid grid-cols-[1fr_7rem] gap-2">
      <label className="block min-w-0 text-sm">
        <span className="mb-1 block truncate font-medium">¿Quién es {name}?</span>
        <select className={inputClass} value={value.userId ?? ''} onChange={(e) => set({ ...value, userId: e.target.value || null })}>
          <option value="">Sin elegir</option>
          {people?.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Insignia</span>
        <select
          className={inputClass}
          aria-label={`Insignia de ${name}`}
          value={value.label}
          onChange={(e) => set({ ...value, label: e.target.value as CoupleLabel })}
        >
          {Object.entries(COUPLE_LABELS).map(([k, text]) => (
            <option key={k} value={k}>
              {text}
            </option>
          ))}
        </select>
      </label>
    </div>
  )

  return (
    <Card className="p-4">
      <form onSubmit={save} className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Insignia de los novios</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Su nombre va con una estrella en toda la app, y aparecen primeros entre los invitados. Para elegirlos, cada uno tiene que haber entrado y
            creado su perfil.
          </p>
        </div>
        {people === null ? (
          !error && <Spinner />
        ) : (
          <>
            {row(names.partnerA, a, setA)}
            {row(names.partnerB, b, setB)}
          </>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" className={btn.primary} disabled={busy || people === null}>
          {busy && <Loader2 size={16} className="animate-spin" />} Guardar insignias
        </button>
      </form>
    </Card>
  )
}
