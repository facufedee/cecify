// Los invitados del casamiento, como los ve otro invitado (la lista del panel esta en admin.ts)
import { callFn } from '@/lib/db/core'
import type { GuestCard } from '@/lib/guest-directory'
import type { Side } from '@/lib/profile-schema'

export const listGuests = async (userId: string): Promise<GuestCard[]> => {
  const rows = await callFn<{
    out_user: string
    out_name: string
    out_photo: string | null
    out_side: Side | null
    out_online: boolean
    out_new: boolean
  }>('list_guests', { p_user: userId })
  return rows.map((r) => ({
    userId: r.out_user,
    name: r.out_name,
    photo: r.out_photo ?? '',
    side: r.out_side,
    online: r.out_online,
    isNew: r.out_new,
  }))
}

// Cuantos entraron desde la ultima vez que miro la lista
export const countNewGuests = async (userId: string) => {
  const [r] = await callFn<{ out_count: number }>('count_new_guests', { p_user: userId })
  return r?.out_count ?? 0
}

export const markGuestsSeen = async (userId: string) => {
  await callFn('mark_guests_seen', { p_user: userId })
}
