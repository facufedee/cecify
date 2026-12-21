'use client'

import { useDialog } from '@/components/a11y/useDialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Flag, Heart, Loader2, X } from 'lucide-react'
import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import { authFetch } from '@/lib/client-auth'
import { formatShortAgo } from '@/lib/format'
import type { WallComment, WallPhoto } from '@/lib/db'

const MAX_LENGTH = 300

function CommentRow({
  comment: c,
  mine,
  onLike,
  onReply,
  onReport,
}: {
  comment: WallComment
  mine: boolean
  onLike: (c: WallComment) => void
  onReply: (c: WallComment) => void
  onReport: (c: WallComment) => void
}) {
  return (
    <div className="flex gap-3">
      <StoryRing src={c.authorPhoto} size={c.parentId ? 26 : 34} ring={false} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words">
          <span className="mr-1.5 font-semibold">{c.authorName}</span>
          <CoupleBadge id={c.authorId} className="mr-1.5" />
          {c.replyToName && <span className="mr-1 text-ig-link">@{c.replyToName}</span>}
          {c.body}
        </p>
        <div className="mt-1 flex items-center gap-4 text-xs text-ig-muted">
          <span>{formatShortAgo(c.createdAt)}</span>
          {c.likesCount > 0 && <span className="font-semibold">{c.likesCount} Me gusta</span>}
          <button
            type="button"
            onClick={() => onReply(c)}
            aria-label={`Responder a ${c.authorName}`}
            className="tap relative font-semibold"
          >
            Responder
          </button>
          {!mine && (
            <button
              type="button"
              onClick={() => onReport(c)}
              aria-label={`Reportar el comentario de ${c.authorName}`}
              className="tap relative"
            >
              <Flag size={13} />
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onLike(c)}
        aria-label={`Me gusta el comentario de ${c.authorName}`}
        aria-pressed={c.likedByMe}
        className="tap relative mt-1 shrink-0 self-start p-1"
      >
        <Heart
          size={16}
          strokeWidth={c.likedByMe ? 0 : 2}
          fill={c.likedByMe ? 'currentColor' : 'none'}
          className={c.likedByMe ? 'text-ig-like' : 'text-ig-muted'}
        />
      </button>
    </div>
  )
}

export default function CommentsSheet({
  photo,
  myId,
  onClose,
  onAdded,
  onReport,
}: {
  photo: WallPhoto
  myId: string | null
  onClose: () => void
  onAdded: (photoId: string) => void
  onReport: (comment: WallComment) => void
}) {
  const [comments, setComments] = useState<WallComment[] | null>(null)
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<WallComment | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const liking = useRef(new Set<string>())

  // Un solo nivel: cada comentario principal con sus respuestas en orden
  const threads = useMemo(() => {
    const all = comments ?? []
    return all
      .filter((c) => !c.parentId)
      .map((root) => ({ root, replies: all.filter((c) => c.parentId === root.id) }))
  }, [comments])

  const dialogRef = useDialog<HTMLDivElement>(onClose)
  useEffect(() => {
    let cancelled = false
    authFetch(`/api/photos/${photo.id}/comments`)
      .then(async (res) => {
        if (!res.ok) throw new Error()
        if (!cancelled) setComments((await res.json()).comments)
      })
      .catch(() => !cancelled && setError('No se pudieron cargar los comentarios'))
    return () => {
      cancelled = true
    }
  }, [photo.id])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [threads.length]) // una respuesta queda en su hilo: no mueve la lista al final

  const startReply = (c: WallComment) => {
    setReplyTo(c)
    inputRef.current?.focus()
  }

  const like = async (c: WallComment) => {
    if (liking.current.has(c.id)) return
    liking.current.add(c.id)
    const patch = (changes: Partial<WallComment>) =>
      setComments((prev) => prev?.map((x) => (x.id === c.id ? { ...x, ...changes } : x)) ?? null)
    patch({ likedByMe: !c.likedByMe, likesCount: Math.max(0, c.likesCount + (c.likedByMe ? -1 : 1)) })
    try {
      const res = await authFetch(`/api/comments/${c.id}/like`, { method: 'POST' })
      if (!res.ok) throw new Error()
      const data = await res.json()
      patch({ likedByMe: data.liked, likesCount: data.likesCount })
    } catch {
      patch({ likedByMe: c.likedByMe, likesCount: c.likesCount })
    } finally {
      liking.current.delete(c.id)
    }
  }

  const post = async () => {
    const content = text.trim()
    if (!content || posting) return
    setPosting(true)
    setError(null)
    try {
      const res = await authFetch(`/api/photos/${photo.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, replyTo: replyTo?.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'No se pudo publicar el comentario')
      setComments((prev) => [...(prev ?? []), data.comment])
      setText('')
      setReplyTo(null)
      onAdded(photo.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo publicar el comentario')
    } finally {
      setPosting(false)
    }
  }

  return (
    <motion.div
      className="absolute inset-0 z-30 flex flex-col justify-end bg-black/50 font-ig text-ig-text"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label="Comentarios"
        className="outline-none flex h-[78%] flex-col rounded-t-2xl bg-white"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative border-b border-ig-soft py-3 text-center">
          <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-ig-border" />
          <h2 className="text-base font-semibold">Comentarios</h2>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {photo.caption && (
            <div className="flex gap-3">
              <StoryRing src={photo.authorPhoto} size={34} ring={false} />
              <p className="text-sm">
                <span className="mr-1.5 font-semibold">{photo.authorName}</span>
                <CoupleBadge id={photo.authorId} className="mr-1.5" />
                {photo.caption}
                <span className="mt-0.5 block text-xs text-ig-muted">{formatShortAgo(photo.createdAt)}</span>
              </p>
            </div>
          )}

          {comments === null && !error && (
            <div className="flex justify-center py-6">
              <Loader2 className="animate-spin text-ig-muted" />
            </div>
          )}

          {comments?.length === 0 && (
            <div className="py-10 text-center">
              <p className="text-lg font-bold">Aún no hay comentarios.</p>
              <p className="mt-1 text-sm text-ig-muted">Inicia la conversación.</p>
            </div>
          )}

          {threads.map(({ root, replies }) => (
            <div key={root.id} className="space-y-3">
              <CommentRow comment={root} mine={root.authorId === myId} onLike={like} onReply={startReply} onReport={onReport} />
              {replies.length > 0 && (
                <div role="group" aria-label={`Respuestas a ${root.authorName}`} className="space-y-3 pl-11">
                  {replies.map((r) => (
                    <CommentRow key={r.id} comment={r} mine={r.authorId === myId} onLike={like} onReply={startReply} onReport={onReport} />
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        {error && (
          <p role="alert" className="px-4 pb-1 text-center text-xs text-ig-like">
            {error}
          </p>
        )}

        {replyTo && (
          <div className="flex items-center justify-between bg-ig-soft px-4 py-2 text-xs text-ig-muted">
            <span className="truncate">Respondiendo a {replyTo.authorName}</span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancelar la respuesta" className="tap relative">
              <X size={16} />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void post()
          }}
          className="flex items-center gap-3 border-t border-ig-soft px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
        >
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_LENGTH}
            placeholder={replyTo ? `Respondele a ${replyTo.authorName}...` : 'Agrega un comentario...'}
            aria-label={replyTo ? `Respuesta a ${replyTo.authorName}` : 'Comentario'}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ig-muted"
          />
          <button
            type="submit"
            disabled={!text.trim() || posting}
            className="text-sm font-semibold text-ig-link disabled:opacity-40"
          >
            Publicar
          </button>
        </form>
      </motion.div>
    </motion.div>
  )
}
