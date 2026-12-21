'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'
import PostCard from '@/components/wall/PostCard'
import { usePostActions } from '@/components/wall/usePostActions'
import { authFetch } from '@/lib/client-auth'
import type { WallPhoto } from '@/lib/db'

// Una sola publicacion: a donde llevan las notificaciones. Con ?comments=1 abre los comentarios.
function Post() {
  const router = useRouter()
  const { id } = useParams<{ id: string }>()
  const withComments = useSearchParams().get('comments') === '1'
  const [photos, setPhotos] = useState<WallPhoto[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const actions = usePostActions(photos, setPhotos)
  const openComments = useRef(actions.openComments)

  useEffect(() => {
    let cancelled = false
    authFetch(`/api/photos/${id}`)
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404) return setState('missing')
        if (!res.ok) throw new Error()
        const { photo } = (await res.json()) as { photo: WallPhoto }
        if (cancelled) return
        setPhotos([photo])
        setState('ready')
        if (withComments) openComments.current(photo)
      })
      .catch(() => !cancelled && setState('failed'))
    return () => {
      cancelled = true
    }
  }, [id, withComments])

  const photo = photos[0] // queda vacio al borrarla o al bloquear a quien la subio

  return (
    <div className="relative flex h-full flex-col font-ig text-ig-text">
      <header className="flex items-center gap-3 border-b border-ig-soft px-4 py-3">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/photos'))}
          aria-label="Volver"
          className="-ml-1 p-1"
        >
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-base font-bold">Publicación</h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {state === 'loading' && (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-ig-muted" />
          </div>
        )}
        {photo && (
          <PostCard
            photo={photo}
            priority
            onLike={actions.like}
            onOpenComments={actions.openComments}
            onShare={actions.share}
            onOpenMenu={actions.openMenu}
            onOpenAuthor={actions.openAuthor}
          />
        )}
        {state !== 'loading' && !photo && (
          <div className="px-8 py-16 text-center">
            <p className="font-semibold">
              {state === 'failed' ? 'No se pudo cargar la publicación' : 'Esta publicación ya no está disponible'}
            </p>
            <button type="button" onClick={() => router.push('/photos')} className="mt-2 text-sm font-semibold text-ig-link">
              Volver al muro
            </button>
          </div>
        )}
      </div>

      {actions.overlays}
    </div>
  )
}

export default function PostPage() {
  return (
    <Suspense>
      <Post />
    </Suspense>
  )
}
