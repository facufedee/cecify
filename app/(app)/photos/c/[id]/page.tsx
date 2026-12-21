'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'
import PostCard from '@/components/wall/PostCard'
import { usePostActions } from '@/components/wall/usePostActions'
import { authFetch } from '@/lib/client-auth'
import type { PhotoPrompt, WallPhoto } from '@/lib/db'

const PAGE = 12

// Todas las fotos que respondieron a una consigna, la mas nueva primero
export default function PromptPage() {
  const router = useRouter()
  const { id } = useParams<{ id: string }>()
  const [prompt, setPrompt] = useState<PhotoPrompt | null>(null)
  const [photos, setPhotos] = useState<WallPhoto[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const actions = usePostActions(photos, setPhotos)

  const fetchPage = useCallback(
    async (before?: string): Promise<WallPhoto[]> => {
      const qs = new URLSearchParams({ prompt: id, limit: String(PAGE), ...(before ? { before } : {}) })
      const res = await authFetch(`/api/photos?${qs}`)
      if (!res.ok) throw new Error()
      return (await res.json()).photos
    },
    [id]
  )

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const res = await authFetch('/api/prompts')
      if (!res.ok) throw new Error()
      const found = ((await res.json()).prompts as PhotoPrompt[]).find((p) => p.id === id)
      if (cancelled) return
      if (!found) return setState('missing')
      const page = await fetchPage()
      if (cancelled) return
      setPrompt(found)
      setPhotos(page)
      setMore(page.length === PAGE)
      setState('ready')
    }
    load().catch(() => !cancelled && setState('failed'))
    return () => {
      cancelled = true
    }
  }, [id, fetchPage])

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const page = await fetchPage(photos.at(-1)?.createdAt)
      setPhotos((prev) => [...prev, ...page.filter((p) => !prev.some((x) => x.id === p.id))])
      setMore(page.length === PAGE)
    } catch {
      setMore(true) // se puede reintentar con el mismo boton
    } finally {
      setLoadingMore(false)
    }
  }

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
        <h1 className="text-base font-bold">Consigna</h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {state === 'loading' && (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-ig-muted" />
          </div>
        )}

        {(state === 'missing' || state === 'failed') && (
          <div className="px-8 py-16 text-center">
            <p className="font-semibold">{state === 'failed' ? 'No se pudo cargar la consigna' : 'Esta consigna ya no está disponible'}</p>
            <button type="button" onClick={() => router.push('/photos')} className="mt-2 text-sm font-semibold text-ig-link">
              Volver al muro
            </button>
          </div>
        )}

        {state === 'ready' && prompt && (
          <>
            <section className="flex flex-col items-center gap-3 bg-brand-soft px-6 py-6 text-center">
              <h2 className="text-xl font-bold leading-snug">📸 {prompt.text}</h2>
              <Link href={`/photos/new?prompt=${prompt.id}`} className="rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-white">
                Participar
              </Link>
            </section>
            {photos.length === 0 && <p className="px-8 py-16 text-center text-sm text-ig-muted">Todavía no hay fotos. ¡Arrancá vos!</p>}
            {photos.map((photo, i) => (
              <PostCard
                key={photo.id}
                photo={photo}
                priority={i < 2}
                hidePrompt
                onLike={actions.like}
                onOpenComments={actions.openComments}
                onShare={actions.share}
                onOpenMenu={actions.openMenu}
                onOpenAuthor={actions.openAuthor}
              />
            ))}
            {more && (
              <div className="flex justify-center pb-6">
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="rounded-lg bg-ig-soft px-5 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {loadingMore ? 'Cargando…' : 'Ver más'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {actions.overlays}
    </div>
  )
}
