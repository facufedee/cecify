// Consignas de fotos ("Tu mejor paso de baile"). Las abre el bot al publicarlas (lib/bot-publish.ts).
import { callFn, iso } from '@/lib/db/core'

export type PhotoPrompt = { id: string; text: string; photos: number; createdAt: string }

export const listPhotoPrompts = async (userId: string): Promise<PhotoPrompt[]> => {
  const rows = await callFn<{ out_id: string; out_body: string; out_photos: number; out_created_at: string | Date }>(
    'list_photo_prompts',
    { p_user: userId }
  )
  return rows.map((r) => ({ id: r.out_id, text: r.out_body, photos: r.out_photos, createdAt: iso(r.out_created_at) }))
}

export const adminDeletePrompt = async (actorId: string, promptId: string) =>
  (await callFn('admin_delete_prompt', { p_actor: actorId, p_prompt: promptId })).length > 0
