'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, Clapperboard, Loader2, Plus } from 'lucide-react'
import ReelItem from '@/components/reels/ReelItem'
import ActionSheet from '@/components/wall/ActionSheet'
import { usePostActions } from '@/components/wall/usePostActions'
import { authFetch } from '@/lib/client-auth'
import type { WallPhoto } from '@/lib/db'
import { songLabel, type SongUse } from '@/lib/media'

const PAGE = 8

// Los reels, uno por pantalla: se pasa al siguiente deslizando. ?start=<id> arranca por uno; ?song=<id> trae solo
// los que usan esa cancion.
function Reels({ start, song }: { start: string | null; song: string | null }) {
  const router = useRouter()
  const [reels, setReels] = useState<WallPhoto[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [index, setIndex] = useState(0)
  const [songMenu, setSongMenu] = useState<SongUse | null>(null)
  const [tagsFor, setTagsFor] = useState<WallPhoto | null>(null)
  const loading = useRef(false)
  const done = useRef(false)
  const before = useRef<string | null>(null)
  const actions = usePostActions(reels, setReels)

  const loadMore = useCallback(async () => {
    if (loading.current || done.current) return
    loading.current = true
    try {
      const first = before.current === null && start ? await authFetch(`/api/photos/${start}`).then((r) => (r.ok ? r.json() : null)) : null
      const qs = new URLSearchParams({ reels: '1', limit: String(PAGE), ...(song ? { song } : {}), ...(before.current ? { before: before.current } : {}) })
      const res = await authFetch(`/api/photos?${qs}`)
      if (!res.ok) throw new Error()
      const page = ((await res.json()) as { photos: WallPhoto[] }).photos
      before.current = page.at(-1)?.createdAt ?? before.current
      done.current = page.length < PAGE
      setReels((prev) => {
        const all = [...prev, ...(first?.photo?.video ? [first.photo as WallPhoto] : []), ...page]
        return all.filter((p, i) => all.findIndex((x) => x.id === p.id) === i)
      })
      setState('ready')
    } catch {
      setState((s) => (s === 'ready' ? s : 'failed'))
    } finally {
      loading.current = false
    }
  }, [start, song])

  useEffect(() => {
    const first = setTimeout(() => void loadMore(), 0)
    return () => clearTimeout(first)
  }, [loadMore])

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const next = Math.round(e.currentTarget.scrollTop / e.currentTarget.clientHeight)
    if (next === index) return
    setIndex(next)
    if (next >= reels.length - 3) void loadMore()
  }

  const current = Math.min(index, reels.length - 1) // al borrar el ultimo, queda el anterior

  return (
    <div className="relative h-full bg-black font-ig">
      <div onScroll={onScroll} tabIndex={-1} className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overscroll-contain">
        {reels.map((p, i) => (
          <ReelItem
            key={p.id}
            photo={p}
            active={i === current}
            near={Math.abs(i - current) <= 1}
            onLike={actions.like}
            onOpenComments={actions.openComments}
            onShare={actions.share}
            onOpenMenu={actions.openMenu}
            onOpenAuthor={actions.openAuthor}
            onOpenSong={setSongMenu}
            onOpenTags={setTagsFor}
          />
        ))}
      </div>

      {state === 'loading' && <Loader2 className="absolute left-1/2 top-1/2 -ml-3 -mt-3 animate-spin text-white" />}
      {state !== 'loading' && reels.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-10 text-center text-white">
          <Clapperboard size={44} strokeWidth={1.25} />
          <h2 className="mt-2 text-lg font-bold">{state === 'failed' ? 'No se pudieron cargar los reels' : 'Todavía no hay reels'}</h2>
          <p className="text-sm text-white/80">{state === 'failed' ? 'Revisá tu conexión e intentá de nuevo.' : 'Subí el primer video de la fiesta.'}</p>
        </div>
      )}

      <header className="focus-light pointer-events-none absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 pb-8 pt-3 text-white [&>*]:pointer-events-auto">
        <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/photos'))} aria-label="Volver" className="-ml-1 p-1">
          <ArrowLeft size={25} />
        </button>
        <h1 className="flex-1 text-lg font-bold">{song ? 'Con esta música' : 'Reels'}</h1>
        <Link href={`/photos/reels/new${song ? `?song=${song}` : ''}`} aria-label="Crear un reel" className="p-1">
          <Plus size={27} />
        </Link>
      </header>

      <div className="text-ig-text">{actions.overlays}</div>
      <AnimatePresence>
        {songMenu && (
          <ActionSheet
            key="song"
            title={songLabel(songMenu)}
            onClose={() => setSongMenu(null)}
            actions={[
              { label: 'Usar esta música', onClick: () => router.push(`/photos/reels/new?song=${songMenu.id}`) },
              ...(song ? [] : [{ label: 'Ver reels con esta música', onClick: () => router.push(`/photos/reels?song=${songMenu.id}`) }]),
            ]}
          />
        )}
        {tagsFor && (
          <ActionSheet
            key="tags"
            title="En este video"
            onClose={() => setTagsFor(null)}
            actions={tagsFor.tags.map((t) => ({ label: t.name, onClick: () => actions.openAuthor(t.userId) }))}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function ReelsFromUrl() {
  const params = useSearchParams()
  const [start, song] = [params.get('start'), params.get('song')]
  return <Reels key={`${start}|${song}`} start={start} song={song} />
}

export default function ReelsPage() {
  return (
    <Suspense>
      <ReelsFromUrl />
    </Suspense>
  )
}
