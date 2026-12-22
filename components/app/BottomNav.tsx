'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Compass, Image as ImageIcon, MessageCircle, User, Users } from 'lucide-react'
import { useMe } from '@/components/app/MeProvider'
import { useRealtime } from '@/components/app/RealtimeProvider'

const ITEMS = [
  { href: '/discover', label: 'Descubrir', Icon: Compass },
  { href: '/guests', label: 'Invitados', Icon: Users },
  { href: '/photos', label: 'Fotos', Icon: ImageIcon },
  // La ruta sigue siendo /matches: la usan los push ya enviados
  { href: '/matches', label: 'Chat', Icon: MessageCircle },
  { href: '/profile', label: 'Perfil', Icon: User },
]

// Pantallas que ocupan todo el alto (compositores y edicion)
const FULL_SCREEN = ['/photos/new', '/photos/reels/new', '/stories/new', '/profile/edit', '/profile/blocked']

export default function BottomNav() {
  const pathname = usePathname()
  const { unread, newNotifications, newGuests } = useRealtime()
  const { me } = useMe()

  // El chat y los compositores de fotos e historias ocupan toda la pantalla
  if (pathname.startsWith('/matches/') || FULL_SCREEN.includes(pathname)) return null

  // Quien eligio "solo compartir momentos" no ve Descubrir
  const onlyWall = me?.profile?.wantsMatch === false
  const items = ITEMS.filter(({ href }) => !(onlyWall && href === '/discover'))

  return (
    <nav aria-label="Principal" className="flex border-t border-neutral-100 bg-white px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
      {items.map(({ href, label, Icon }) => {
        const active = pathname === href || (href === '/photos' && pathname.startsWith('/photos/'))
        const [badge, meaning] =
          href === '/matches'
            ? [unread, 'mensajes sin leer']
            : href === '/photos'
              ? [newNotifications, 'notificaciones nuevas']
              : href === '/guests'
                ? [newGuests, 'invitados nuevos']
                : [0, '']
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
              active ? 'text-brand' : 'text-neutral-500 hover:text-neutral-600'
            }`}
          >
            <span className="relative">
              <Icon size={22} strokeWidth={active ? 2.5 : 2} />
              {badge > 0 && (
                <span
                  aria-label={`${badge} ${meaning}`}
                  className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white"
                >
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
            </span>
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
