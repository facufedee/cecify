'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Printer } from 'lucide-react'
import InviteShare from '@/components/admin/InviteShare'
import Qr from '@/components/admin/Qr'
import { Badge, btn, Card, ErrorNote, inputClass, Spinner, useToast } from '@/components/admin/ui'
import { adminJson, errorMessage } from '@/lib/admin-client'
import type { EventAccess } from '@/lib/db/event'
import type { Party } from '@/lib/db/bot'
import { toLocalInput } from '@/lib/format'
import { coupleInitials, coupleTitle, type CoupleNames } from '@/lib/profile-schema'
import { shareLink, useWedding } from '@/lib/wedding-client'

type Format = 'poster' | 'tables'

const at = (base: Date, days: number, hours: number) => {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  d.setHours(hours, 0, 0, 0)
  return d
}
const pretty = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Poster({ url, names, small = false }: { url: string; names: CoupleNames | null; small?: boolean }) {
  return (
    <article
      className={`flex break-inside-avoid flex-col items-center justify-center rounded-3xl border-2 border-brand/30 bg-cream text-center ${
        small ? 'gap-2 p-5 print:h-[134mm]' : 'gap-5 p-10 print:h-[270mm]'
      }`}
    >
      <span
        className={`flex items-center justify-center rounded-full bg-brand font-bold text-white ${small ? 'h-10 w-10 text-sm' : 'h-16 w-16 text-xl'}`}
      >
        {coupleInitials(names)}
      </span>
      {names && <p className={`font-semibold text-brand-dark ${small ? 'text-base' : 'text-2xl'}`}>{coupleTitle(names)}</p>}
      <h2 className={`font-bold leading-tight text-neutral-800 ${small ? 'text-xl' : 'text-4xl'}`}>Escaneá y entrá a Lovify</h2>
      <p className={`text-neutral-600 ${small ? 'text-xs' : 'text-lg'}`}>Conocé gente de la fiesta y compartí las fotos de la noche</p>
      <Qr text={url} label="QR de la fiesta" className={`rounded-2xl bg-white ${small ? 'w-40 p-2.5' : 'w-[110mm] max-w-full p-4'}`} />
      <p className={`text-neutral-500 ${small ? 'text-[10px]' : 'text-sm'}`}>Abrí la cámara del celular y apuntá al código</p>
      {/* Marca de la app al pie del cartel */}
      <div className={`flex items-center justify-center ${small ? 'gap-1.5' : 'gap-2.5'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/logo-mark.png" alt="" className={small ? 'h-6 w-6' : 'h-10 w-10'} />
        <span className={`font-bold text-brand ${small ? 'text-xs' : 'text-lg'}`}>Lovify APP</span>
      </div>
    </article>
  )
}

export default function AdminEventPage() {
  const { show, toast } = useToast()
  const wedding = useWedding()
  const [event, setEvent] = useState<EventAccess | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [opens, setOpens] = useState('')
  const [closes, setCloses] = useState('')
  const [saving, setSaving] = useState(false)
  const [customOrigin, setCustomOrigin] = useState<string | null>(null)
  const origin = customOrigin ?? (typeof window === 'undefined' ? '' : window.location.origin)
  const [format, setFormat] = useState<Format>('poster')
  const [copies, setCopies] = useState(4)
  // Hora de la ultima carga o guardado: el estado (abierto / cerrado) se calcula contra ella
  const [loadedAt, setLoadedAt] = useState(0)

  const [partyAt, setPartyAt] = useState<string | null>(null) // cuando es la fiesta (seccion Casamiento)

  const load = (e: EventAccess | null) => {
    setEvent(e)
    setLoadedAt(Date.now())
    // Sin configurar: sugiere hoy de 17 h a mañana a las 8 h
    const now = new Date()
    setOpens(toLocalInput(e ? new Date(e.opensAt) : at(now, 0, 17)))
    setCloses(toLocalInput(e ? new Date(e.closesAt) : at(now, 1, 8)))
  }

  useEffect(() => {
    adminJson<{ event: EventAccess | null }>('/api/admin/event')
      .then((d) => load(d.event))
      .catch((e) => setError(errorMessage(e)))
    // Solo para ofrecer "abrir hasta la boda": si falla, el resto de la pantalla anda igual
    adminJson<{ party: Party }>('/api/admin/party')
      .then((d) => setPartyAt(d.party.eventAt))
      .catch(() => {})
  }, [])

  const save = async (range: { opensAt: string; closesAt: string }, message: string) => {
    setSaving(true)
    setError(null)
    try {
      const d = await adminJson<{ event: EventAccess }>('/api/admin/event', { method: 'PUT', json: range })
      load(d.event)
      show(message)
    } catch (e) {
      setError(errorMessage(e))
      throw e
    } finally {
      setSaving(false)
    }
  }

  const fromInputs = () => ({ opensAt: new Date(opens).toISOString(), closesAt: new Date(closes).toISOString() })

  if (event === undefined) {
    return <div className="flex justify-center py-16">{error ? <ErrorNote>{error}</ErrorNote> : <Spinner />}</div>
  }

  const now = loadedAt
  const status = !event
    ? null
    : now < Date.parse(event.opensAt)
      ? { tone: 'amber' as const, text: `Registro cerrado · abre el ${pretty(event.opensAt)}` }
      : now >= Date.parse(event.closesAt)
        ? { tone: 'neutral' as const, text: 'Registro cerrado' }
        : { tone: 'green' as const, text: `Registro abierto hasta el ${pretty(event.closesAt)}` }
  const isOpen = status?.tone === 'green'

  const base = origin.trim()
  const validBase = /^https?:\/\/[^\s/]+/i.test(base)
  const isLocal = /localhost|127\.0\.0\.1|192\.168\.|10\./.test(base)
  // El QR es el link del casamiento (/c/CODIGO): guarda el codigo y lleva a buscar el nombre (y el PIN)
  const url = validBase && wedding?.code ? shareLink(base, wedding.code) : null
  const canOpenUntilParty = partyAt !== null && Date.parse(partyAt) > now
  const validWindow = opens && closes && new Date(closes) > new Date(opens)

  return (
    <div className="space-y-5">
      <div className="space-y-4 print:hidden">
        <Card className="space-y-4 p-4">
          <div>
            <h2 className="text-base font-semibold">Registro de invitados</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Mientras esté abierto, cada invitado busca su nombre en la lista (sección Invitados), se elige e inventa un PIN de 4
              números. Con el registro cerrado, quien nunca entró ve «Registro momentáneamente inhabilitado»; los que ya entraron
              siguen adentro y pueden volver a entrar con su nombre y su PIN.
            </p>
          </div>

          {status && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={status.tone}>{status.text}</Badge>
              <span className="text-neutral-500">
                {event!.joined} {event!.joined === 1 ? 'invitado registrado' : 'invitados registrados'}
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Abierto desde</span>
              <input type="datetime-local" className={inputClass} value={opens} onChange={(e) => setOpens(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Hasta</span>
              <input type="datetime-local" className={inputClass} value={closes} onChange={(e) => setCloses(e.target.value)} />
            </label>
          </div>
          {!validWindow && <ErrorNote>El cierre tiene que ser después de la apertura</ErrorNote>}
          {error && <ErrorNote>{error}</ErrorNote>}
          {!partyAt && (
            <p className="text-sm text-neutral-600">
              Para dejarlo abierto hasta la boda con un toque, cargá la fecha en{' '}
              <Link href="/admin/wedding" className="font-medium text-brand underline">
                Casamiento
              </Link>
              .
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btn.primary}
              disabled={!validWindow || saving}
              onClick={() => save(fromInputs(), 'Horario guardado').catch(() => {})}
            >
              Guardar horario
            </button>
            {canOpenUntilParty && (
              <button
                type="button"
                className={btn.secondary}
                disabled={saving}
                onClick={() =>
                  save({ opensAt: new Date().toISOString(), closesAt: partyAt }, 'Registro abierto hasta la boda').catch(() => {})
                }
              >
                Abrir ahora hasta la boda ({pretty(partyAt)})
              </button>
            )}
            <button
              type="button"
              className={btn.secondary}
              disabled={saving}
              onClick={() => {
                const start = new Date()
                save(
                  { opensAt: start.toISOString(), closesAt: new Date(start.getTime() + 12 * 3600_000).toISOString() },
                  'Registro abierto por 12 horas'
                ).catch(() => {})
              }}
            >
              Abrir ahora por 12 h
            </button>
            {isOpen && event && (
              <button
                type="button"
                className={btn.ghost}
                disabled={saving}
                onClick={() => {
                  // Cierra ya: el horario termina ahora (y empieza un minuto antes, para que siempre sea valido)
                  const now = Date.now()
                  const opensAt = Math.min(Date.parse(event.opensAt), now - 60_000)
                  save({ opensAt: new Date(opensAt).toISOString(), closesAt: new Date(now).toISOString() }, 'Registro cerrado').catch(() => {})
                }}
              >
                Cerrar el registro ahora
              </button>
            )}
          </div>
        </Card>

        {url && <InviteShare url={url} names={wedding} />}

        <Card className="space-y-4 p-4">
            <h2 className="text-base font-semibold">Carteles con QR</h2>
            <p className="text-sm text-neutral-600">Para la entrada y las mesas: el QR abre la entrada de su casamiento, donde cada uno busca su nombre.</p>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Dirección de la app</span>
              <input
                className={inputClass}
                value={origin}
                onChange={(e) => setCustomOrigin(e.target.value)}
                inputMode="url"
                autoCapitalize="none"
                placeholder="https://tu-app.com"
              />
              <span className="mt-1 block text-xs text-neutral-500">Es la dirección que abre el QR: tiene que ser la pública.</span>
            </label>
            {!validBase && <ErrorNote>Escribí una dirección que empiece con http:// o https://</ErrorNote>}
            {validBase && isLocal && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Esta dirección solo funciona en tu red o tu computadora. Antes de imprimir, cambiala por la dirección pública.
              </p>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Formato</span>
                <select className={inputClass} value={format} onChange={(e) => setFormat(e.target.value as Format)}>
                  <option value="poster">Cartel A4 (entrada)</option>
                  <option value="tables">4 por hoja (mesas)</option>
                </select>
              </label>
              {format === 'tables' && (
                <label className="block w-32 text-sm">
                  <span className="mb-1 block font-medium">Cantidad</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className={inputClass}
                    value={copies}
                    onChange={(e) => setCopies(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                  />
                </label>
              )}
              <button type="button" className={btn.primary} disabled={!url} onClick={() => window.print()}>
                <Printer size={16} /> Imprimir
              </button>
              {url && (
                <a className={btn.secondary} href={url} target="_blank" rel="noreferrer">
                  <ExternalLink size={15} /> Probar
                </a>
              )}
            </div>
          </Card>
      </div>

      {url && (
        <section aria-label="Vista previa para imprimir" className={format === 'tables' ? 'grid grid-cols-2 gap-3 print:gap-2' : ''}>
          {format === 'poster' ? (
            <Poster url={url} names={wedding} />
          ) : (
            Array.from({ length: copies }, (_, i) => <Poster key={i} url={url} names={wedding} small />)
          )}
        </section>
      )}
      <style>{`@media print { @page { size: A4; margin: 10mm } body { background: #fff !important } }`}</style>

      {toast}
    </div>
  )
}
