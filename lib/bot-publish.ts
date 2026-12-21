// Arma y publica en el muro lo que le toca al bot. Solo servidor.
import { BOT, nextPost, type BotPost } from '@/lib/bot'
import { renderPost } from '@/lib/bot-image'
import { cancelBotPost, finishBotPost, startBotPost, type BotWedding } from '@/lib/db'
import { loadPhoto, savePhoto } from '@/lib/storage'

// true = publico. false = hoy no toca, o ya lo esta publicando otra corrida.
export const publishBotPost = async (w: BotWedding, now = new Date(), force = false): Promise<boolean> => {
  const post = nextPost(w, now, force)
  return post ? publishPost(w, post) : false
}

// Publica algo ya armado. false = justo lo hizo otra corrida.
export const publishPost = async (w: BotWedding, post: BotPost): Promise<boolean> => {
  // Primero se reserva: si dos corridas coinciden, publica una sola
  const claim = await startBotPost(w, post.kind, BOT)
  if (!claim) return false
  try {
    const couple = claim.couplePhoto ? await loadPhoto(claim.couplePhoto) : undefined
    const url = await savePhoto(claim.userId, await renderPost(post, w.posts, couple))
    return await finishBotPost(claim.postId, url, post.caption, post.prompt)
  } catch (error) {
    await cancelBotPost(claim.postId).catch((e) => console.error('[bot] no se pudo cancelar:', e))
    throw error
  }
}
