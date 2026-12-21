// Reglas del chat que no dependen de la pantalla (para poder probarlas). Sin imports de servidor.

export type ChatLike = { id: string; fromUserId: string; createdAt: string; pending?: boolean }

// Une listas de mensajes sin repetir (por id) y en orden cronologico
export const mergeMessages = <T extends ChatLike>(prev: T[], incoming: T[]): T[] => {
  const byId = new Map(prev.map((m) => [m.id, m]))
  for (const m of incoming) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

// Cursor para pedir los mensajes anteriores a `oldestCreatedAt`.
// El servidor trabaja con microsegundos y el cliente con milisegundos: se pide "hasta 1 ms despues" del
// mas viejo que ya tenemos para no saltear un mensaje que cayo en el mismo milisegundo. El que ya esta
// vuelve a venir y mergeMessages lo descarta.
export const olderCursor = (oldestCreatedAt: string) => new Date(new Date(oldestCreatedAt).getTime() + 1).toISOString()

// Id del ULTIMO mensaje propio que la otra persona ya leyo (el que lleva el "Leído"), o null.
// `readUpTo` es hasta cuando leyo: todo lo propio enviado hasta esa fecha esta leido.
// Se compara en milisegundos y con margen de 1 ms por la diferencia de precision con el servidor.
export const seenMessageId = (messages: ChatLike[], myId: string, readUpTo: string | null): string | null => {
  if (!readUpTo) return null
  const limit = new Date(readUpTo).getTime() + 1
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.fromUserId === myId && !m.pending && new Date(m.createdAt).getTime() <= limit) return m.id
  }
  return null
}

// ¿La otra persona ya leyo este mensaje mio?
export const isSeen = (m: ChatLike, readUpTo: string | null) =>
  Boolean(readUpTo) && !m.pending && new Date(m.createdAt).getTime() <= new Date(readUpTo!).getTime() + 1

// Un mensaje en una linea (listado, avisos, lector de pantalla)
export const messagePreview = (m: { content: string; imageUrl?: string | null }) =>
  m.imageUrl ? `📷 ${m.content || 'Foto'}` : m.content

// Mete `insert` en el lugar del cursor. null = no entra en el maximo.
export const insertAt = (text: string, insert: string, start: number, end: number, max: number) => {
  const next = text.slice(0, start) + insert + text.slice(end)
  return next.length > max ? null : { text: next, caret: start + insert.length }
}

// La fecha mas reciente de las dos (la lectura solo avanza, nunca retrocede)
export const laterOf = (a: string | null, b: string | null) => (!a ? b : !b ? a : a >= b ? a : b)

// Se sigue leyendo el final de la conversacion salvo que la persona haya subido a mirar mensajes viejos
export const isNearBottom = (el: { scrollHeight: number; scrollTop: number; clientHeight: number }, margin = 120) =>
  el.scrollHeight - el.scrollTop - el.clientHeight <= margin

// ---- Responder y reaccionar ----

export type ReplyPreview = { id: string; fromUserId: string; content: string; imageUrl: string | null }
export type Reaction = { messageId: string; userId: string; emoji: string }

export const REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥'] as const
export const isReaction = (v: unknown): v is string => REACTIONS.includes(v as (typeof REACTIONS)[number])

// Cada persona tiene una reaccion por mensaje: poner otra la reemplaza, null la saca
export const applyReaction = (all: Reaction[], r: { messageId: string; userId: string; emoji: string | null }): Reaction[] => {
  const rest = all.filter((x) => x.messageId !== r.messageId || x.userId !== r.userId)
  return r.emoji ? [...rest, { ...r, emoji: r.emoji }] : rest
}

// Para dibujarlas: cada emoji una vez, con cuantos lo pusieron
export const groupReactions = (all: Reaction[], messageId: string): { emoji: string; count: number }[] => {
  const counts = new Map<string, number>()
  for (const r of all) if (r.messageId === messageId) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1)
  return [...counts].map(([emoji, count]) => ({ emoji, count }))
}
