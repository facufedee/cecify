'use client'

import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import ActionSheet from '@/components/wall/ActionSheet'
import { useSafety } from '@/components/safety/useSafety'
import CommentsSheet from '@/components/wall/CommentsSheet'
import EditPost from '@/components/wall/EditPost'
import ShareSheet from '@/components/wall/ShareSheet'
import { authFetch, getSessionUserId } from '@/lib/client-auth'
import type { WallPhoto } from '@/lib/db'
import { updateScreen } from '@/lib/screen-cache'

// Acciones compartidas por el feed, la grilla y el visor: me gusta, comentarios, compartir, menu y borrado.
// `onStory`: puse una publicacion en mi historia (para actualizar el carrusel).
export function usePostActions(photos: WallPhoto[], setList: Dispatch<SetStateAction<WallPhoto[]>>, onStory?: () => void) {
  const router = useRouter()
  const myId = getSessionUserId()
  // El cambio se hace en la lista que se ve y en el muro guardado (se puede editar o borrar desde el perfil)
  const setPhotos = useCallback(
    (change: (prev: WallPhoto[]) => WallPhoto[]) => {
      setList(change)
      updateScreen<{ photos: WallPhoto[] }>('wall', (wall) => ({ ...wall, photos: change(wall.photos) }))
    },
    [setList]
  )
  const [commentsFor, setCommentsFor] = useState<string | null>(null)
  const [sharing, setSharing] = useState<WallPhoto | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [menuFor, setMenuFor] = useState<WallPhoto | null>(null)
  const [editing, setEditing] = useState<WallPhoto | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<WallPhoto | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Al bloquear a alguien, sus fotos salen de la lista
  const safety = useSafety({
    onBlocked: (t) => setPhotos((prev) => prev.filter((p) => p.authorId !== t.userId)),
  })

  const patch = useCallback(
    (id: string, changes: Partial<WallPhoto>) =>
      setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...changes } : p))),
    [setPhotos]
  )

  const like = useCallback(
    async (photo: WallPhoto) => {
      const liked = !photo.likedByMe
      patch(photo.id, { likedByMe: liked, likesCount: Math.max(0, photo.likesCount + (liked ? 1 : -1)) })
      try {
        const res = await authFetch(`/api/photos/${photo.id}/like`, { method: 'POST' })
        if (!res.ok) throw new Error()
        const data = await res.json()
        patch(photo.id, { likedByMe: data.liked, likesCount: data.likesCount })
      } catch {
        patch(photo.id, { likedByMe: photo.likedByMe, likesCount: photo.likesCount })
      }
    },
    [patch]
  )

  const remove = useCallback(
    async (photo: WallPhoto) => {
      setConfirmDelete(null)
      setMenuFor(null)
      try {
        const res = await authFetch(`/api/photos/${photo.id}`, { method: 'DELETE' })
        if (!res.ok) throw new Error()
        setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
      } catch {
        setError('No se pudo eliminar la publicación')
        setTimeout(() => setError(null), 3500)
      }
    },
    [setPhotos]
  )

  // Me quito de una publicacion donde me etiquetaron
  const untagMe = useCallback(
    async (photo: WallPhoto) => {
      setMenuFor(null)
      try {
        const res = await authFetch(`/api/photos/${photo.id}/tag`, { method: 'DELETE' })
        if (!res.ok) throw new Error()
        patch(photo.id, { tags: photo.tags.filter((t) => t.userId !== myId) })
      } catch {
        setError('No se pudo quitar la etiqueta')
        setTimeout(() => setError(null), 3500)
      }
    },
    [patch, myId]
  )

  const openAuthor = useCallback(
    (authorId: string) => router.push(authorId === myId ? '/profile' : `/photos/u/${authorId}`),
    [router, myId]
  )

  const commentsPhoto = commentsFor ? photos.find((p) => p.id === commentsFor) : undefined

  const overlays = (
    <>
      <AnimatePresence>
        {commentsPhoto && (
          <CommentsSheet
            key="comments"
            photo={commentsPhoto}
            myId={myId}
            onClose={() => setCommentsFor(null)}
            onReport={(c) =>
              safety.openReport({
                name: c.authorName,
                userId: c.authorId,
                type: 'comment',
                targetId: c.id,
                photoId: commentsPhoto.id,
              })
            }
            onAdded={(id) =>
              setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, commentsCount: p.commentsCount + 1 } : p)))
            }
          />
        )}
        {sharing && (
          <ShareSheet
            key="share"
            photo={sharing}
            onClose={() => setSharing(null)}
            onShared={({ sent, story }) => {
              setSharing(null)
              setNotice(sent > 0 && story ? 'Enviada y publicada en tu historia' : story ? 'Publicada en tu historia' : 'Enviada')
              setTimeout(() => setNotice(null), 2500)
              if (story) onStory?.()
            }}
          />
        )}
        {editing && (
          <EditPost
            key="edit"
            photo={editing}
            onClose={() => setEditing(null)}
            onSaved={(photo) => {
              patch(photo.id, photo)
              setEditing(null)
            }}
          />
        )}
        {menuFor && !confirmDelete && (
          <ActionSheet
            key="menu"
            onClose={() => setMenuFor(null)}
            actions={
              menuFor.authorId === myId
                ? [
                    {
                      label: 'Editar',
                      onClick: () => {
                        setEditing(menuFor)
                        setMenuFor(null)
                      },
                    },
                    { label: 'Eliminar', destructive: true, onClick: () => setConfirmDelete(menuFor) },
                  ]
                : [
                    ...(menuFor.tags.some((t) => t.userId === myId)
                      ? [{ label: 'Quitarme de la publicación', destructive: true, onClick: () => void untagMe(menuFor) }]
                      : []),
                    {
                      label: 'Reportar',
                      destructive: true,
                      onClick: () => {
                        const target = menuFor
                        setMenuFor(null)
                        safety.openReport({
                          name: target.authorName,
                          userId: target.authorId,
                          type: 'photo',
                          targetId: target.id,
                        })
                      },
                    },
                    {
                      label: `Bloquear a ${menuFor.authorName}`,
                      destructive: true,
                      onClick: () => {
                        const target = menuFor
                        setMenuFor(null)
                        safety.openBlock({ name: target.authorName, userId: target.authorId })
                      },
                    },
                    {
                      label: 'Ver perfil',
                      onClick: () => {
                        setMenuFor(null)
                        openAuthor(menuFor.authorId)
                      },
                    },
                  ]
            }
          />
        )}
        {confirmDelete && (
          <ActionSheet
            key="confirm"
            title="¿Eliminar publicación?"
            onClose={() => {
              setConfirmDelete(null)
              setMenuFor(null)
            }}
            actions={[{ label: 'Eliminar', destructive: true, onClick: () => remove(confirmDelete) }]}
          />
        )}
      </AnimatePresence>
      {safety.overlays}
      <p role="status" className={notice ? 'absolute inset-x-6 bottom-20 z-40 rounded-xl bg-ig-text px-4 py-2.5 text-center text-sm text-white shadow-lg' : 'sr-only'}>
        {notice}
      </p>
      {error && (
        <p
          role="alert"
          className="absolute inset-x-6 bottom-20 z-40 rounded-xl bg-ig-text px-4 py-2.5 text-center text-sm text-white shadow-lg"
        >
          {error}
        </p>
      )}
    </>
  )

  return {
    myId,
    like,
    openComments: (p: WallPhoto) => setCommentsFor(p.id),
    share: (p: WallPhoto) => setSharing(p),
    openMenu: (p: WallPhoto) => setMenuFor(p),
    openAuthor,
    overlays,
  }
}
