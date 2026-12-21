// Los novios entre los invitados. Sin imports de servidor: lo usan cliente y servidor.
export const COUPLE_LABELS = { novia: 'Novia', novio: 'Novio' } as const
export type CoupleLabel = keyof typeof COUPLE_LABELS
export const isCoupleLabel = (v: unknown): v is CoupleLabel => v === 'novia' || v === 'novio'

// partner: a quien corresponde de los dos nombres del casamiento (partnerA o partnerB)
export type CoupleMember = { partner: 'a' | 'b'; userId: string; profileId: string; label: CoupleLabel }

// `id` puede ser el de usuario o, en Descubrir, el de perfil
export const coupleLabelOf = (couple: CoupleMember[] | undefined, id: string | null | undefined): string | null => {
  const member = id ? couple?.find((m) => m.userId === id || m.profileId === id) : undefined
  return member ? COUPLE_LABELS[member.label] : null
}

// Los novios primero; el resto conserva su orden
export const coupleFirst = <T extends { userId: string }>(people: T[], couple: CoupleMember[] | undefined): T[] =>
  [...people].sort((a, b) => Number(coupleLabelOf(couple, b.userId) !== null) - Number(coupleLabelOf(couple, a.userId) !== null))
