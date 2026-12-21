'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { authFetch } from '@/lib/client-auth'

// Abre el chat con un invitado. `starting` es a quien se le esta abriendo (para mostrar la espera en su boton).
export function useStartChat() {
  const router = useRouter()
  const [starting, setStarting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const startChat = async (userId: string) => {
    if (starting) return
    setStarting(userId)
    setError(null)
    try {
      const res = await authFetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      router.push(`/matches/${data.conversationId}`)
    } catch (e) {
      setError((e instanceof Error && e.message) || 'No se pudo abrir el chat')
      setStarting(null)
    }
  }

  return { startChat, starting, error }
}
