// Quienes son los novios entre los invitados (la insignia junto al nombre)
import type { CoupleLabel, CoupleMember } from '@/lib/couple'
import { callFn } from '@/lib/db/core'

export const weddingCouple = async (userId: string): Promise<CoupleMember[]> => {
  const rows = await callFn<{ out_partner: 'a' | 'b'; out_user: string; out_profile: string; out_label: CoupleLabel }>(
    'wedding_couple',
    { p_user: userId }
  )
  return rows.map((r) => ({ partner: r.out_partner, userId: r.out_user, profileId: r.out_profile, label: r.out_label }))
}

export type Person = { userId: string; name: string }

export const adminListPeople = async (actorId: string): Promise<Person[]> =>
  (await callFn<{ out_user: string; out_name: string }>('admin_list_people', { p_actor: actorId })).map((r) => ({
    userId: r.out_user,
    name: r.out_name,
  }))

type Choice = { userId: string | null; label: CoupleLabel }

export const adminSetCouple = async (actorId: string, a: Choice, b: Choice) => {
  const [r] = await callFn<{ out_status: 'ok' | 'forbidden' | 'invalid' }>('admin_set_couple', {
    p_actor: actorId,
    p_a: a.userId,
    p_a_label: a.label,
    p_b: b.userId,
    p_b_label: b.label,
  })
  return r.out_status
}
