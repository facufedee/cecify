import StoryRing from '@/components/wall/StoryRing'
import CoupleBadge from '@/components/wedding/CoupleBadge'
import type { SharedPost } from '@/lib/share'

// La publicacion compartida: quien la subio y la foto. Se usa en el chat y en las historias.
export default function SharedPostCard({ post, imageClass, onLoad }: { post: SharedPost; imageClass: string; onLoad?: () => void }) {
  return (
    <span className="block bg-white text-left text-neutral-800">
      <span className="flex items-center gap-2 px-2.5 py-2">
        <StoryRing src={post.authorPhoto} size={26} ring={false} />
        <span className="truncate text-xs font-semibold">{post.authorName}</span>
        <CoupleBadge id={post.authorId} compact />
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={post.photoUrl} alt="" draggable={false} onLoad={onLoad} className={`w-full bg-neutral-100 object-cover ${imageClass}`} />
    </span>
  )
}
