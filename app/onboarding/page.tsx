'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Loader2, LogOut } from 'lucide-react'
import AgeRangePicker from '@/components/onboarding/AgeRangePicker'
import ChoiceButtons, { type Choice } from '@/components/onboarding/ChoiceButtons'
import PhotoSlot from '@/components/onboarding/PhotoSlot'
import ProgressBar from '@/components/onboarding/ProgressBar'
import SelfieCelebration from '@/components/onboarding/SelfieCelebration'
import SelfieSlot from '@/components/onboarding/SelfieSlot'
import BioPicks from '@/components/profile/BioPicks'
import PhotoEditor from '@/components/photo/PhotoEditor'
import { authFetch, clearToken, getToken } from '@/lib/client-auth'
import { PROFILE_ASPECTS, uploadPhoto } from '@/lib/client-photo'
import {
  EMPTY_DRAFT,
  buildProfilePayload,
  defaultAgeRange,
  nextStep,
  prevStep,
  stepError,
  stepsFor,
  type OnboardingDraft,
  type StepId,
} from '@/lib/onboarding-flow'
import {
  AGE_MAX,
  AGE_MIN,
  BIO_MAX,
  INTERESTS,
  MAX_EXTRA_PHOTOS,
  MAX_INTERESTS,
  NAME_MAX,
  SIDES,
  cleanAgeInput,
  isSide,
  type Gender,
  type InterestedIn,
  type Side,
} from '@/lib/profile-schema'
import { useSideLabels } from '@/lib/wedding-client'

type Photo = { url: string; preview: string } | null

// Una pregunta por pantalla: se guarda todo junto al final (POST /api/profiles/create)
const TITLES: Record<StepId, string> = {
  name: '¿Cómo querés que te llamen?',
  selfie: 'Sacate una selfie facherita',
  age: '¿Cuántos años tenés?',
  side: '¿De parte de quién venís?',
  match: '¿Buscás conocer a alguien esta noche?',
  gender: '¿Vos sos...?',
  interestedIn: '¿Chicos, chicas o te da lo mismo?',
  ageRange: '¿De qué edad?',
  interests: '¿Qué te copa?',
  contact: '¿Cómo te encuentran si hay match?',
  extras: 'Último toque (si querés)',
}

const SUBTITLES: Partial<Record<StepId, string>> = {
  selfie: 'O elegí una de tu galería. Es la foto que van a ver los demás invitados.',
  match: 'Si no, igual podés subir fotos y ver el muro de la fiesta.',
  ageRange: 'Solo vas a ver (y te van a ver) personas en este rango.',
  interests: `Elegí de 1 a ${MAX_INTERESTS}.`,
  contact: 'Solo lo ve tu match. Con uno alcanza.',
  extras: 'Contá algo de vos o sumá más fotos. Lo podés saltear.',
}

const MATCH_OPTIONS: Choice<'yes' | 'no'>[] = [
  { value: 'yes', label: '¡Sí, obvio!', emoji: '😏' },
  { value: 'no', label: 'No, vengo a bailar y a sacar fotos', emoji: '📸' },
]
const GENDER_OPTIONS: Choice<Gender>[] = [
  { value: 'woman', label: 'Mujer' },
  { value: 'man', label: 'Hombre' },
  { value: 'nonbinary', label: 'No binario' },
]
const INTERESTED_OPTIONS: Choice<InterestedIn>[] = [
  { value: 'men', label: 'Chicos' },
  { value: 'women', label: 'Chicas' },
  { value: 'everyone', label: 'Me da lo mismo' },
]
const SIDE_EMOJI: Record<Side, string> = { bride: '👰', groom: '🤵', both: '💞' }

// Lo que tarda en avanzar solo despues de tocar una opcion (se llega a ver la elegida)
const AUTO_ADVANCE_MS = 280

const inputClass =
  'w-full rounded-2xl bg-cream px-5 py-4 text-xl text-neutral-800 outline-none ring-2 ring-transparent transition placeholder:text-neutral-600 focus:bg-white focus:ring-brand'

// Al aparecer un paso con texto se lleva el foco al campo
const focusOnMount = (el: HTMLInputElement | null) => el?.focus({ preventScroll: true })

export default function OnboardingPage() {
  const router = useRouter()
  const sideLabels = useSideLabels()
  const [ready, setReady] = useState(false)
  const [step, setStep] = useState<StepId>('name')
  const [dir, setDir] = useState(1) // 1 = avanza, -1 = vuelve (para el sentido de la animacion)
  const [attempted, setAttempted] = useState(false) // los errores se muestran al intentar seguir
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [draft, setDraft] = useState<Omit<OnboardingDraft, 'mainPhotoUrl' | 'additionalPhotos'>>(EMPTY_DRAFT)
  const [rangeTouched, setRangeTouched] = useState(false)
  // indice 0 = selfie, 1..3 = adicionales
  const [photos, setPhotos] = useState<Photo[]>(Array(1 + MAX_EXTRA_PHOTOS).fill(null))
  const [uploading, setUploading] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ index: number; file: File } | null>(null) // foto que se esta encuadrando
  const [celebrate, setCelebrate] = useState(false)
  const bioRef = useRef<HTMLTextAreaElement>(null)
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login')
      return
    }
    authFetch('/api/profiles/me')
      .then(async (res) => {
        if (!res.ok) return
        const data = await res.json()
        if (data.profile) {
          router.replace('/discover')
          return
        }
        setDraft((d) => ({
          ...d,
          ...(data.guestName ? { name: data.guestName } : {}),
          ...(isSide(data.guestSide) ? { side: data.guestSide } : {}), // lo cargo el admin: se puede cambiar
          // Lo que puso al entrar con el QR de la fiesta
          ...(typeof data.guestPhone === 'string' ? { whatsapp: `+${data.guestPhone}` } : {}),
          ...(typeof data.guestInstagram === 'string' ? { instagram: data.guestInstagram } : {}),
        }))
        setReady(true)
      })
      .catch(() => setReady(true))
  }, [router])

  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
  }, [])

  const full: OnboardingDraft = {
    ...draft,
    mainPhotoUrl: photos[0]?.url ?? null,
    additionalPhotos: photos.slice(1).flatMap((p) => (p ? [p.url] : [])),
  }
  const set = (changes: Partial<OnboardingDraft>) => setDraft((d) => ({ ...d, ...changes }))

  const steps = stepsFor(draft.wantsMatch)
  const index = steps.indexOf(step)
  // Con un solo digito todavia puede estar escribiendo ("3" de "32"): la edad se avisa al intentar seguir
  const shownError = attempted || (step === 'age' && draft.age.length === 2) ? stepError(step, full) : null

  const go = useCallback((target: StepId, direction: number) => {
    setError(null)
    setAttempted(false)
    setDir(direction)
    setStep(target)
  }, [])

  const logout = () => {
    clearToken()
    router.replace('/login')
  }

  const submit = async () => {
    setError(null)
    setSaving(true)
    try {
      const res = await authFetch('/api/profiles/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildProfilePayload(full)),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'No se pudo guardar el perfil')
      router.push(draft.wantsMatch === false ? '/photos' : '/discover')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el perfil')
      setSaving(false)
    }
  }

  const advance = (wantsMatch = draft.wantsMatch) => {
    if (stepError(step, { ...full, wantsMatch })) {
      setAttempted(true)
      return
    }
    // El rango sugerido arranca alrededor de su edad, salvo que ya lo haya tocado
    if (step === 'age' && !rangeTouched) set(defaultAgeRange(Number(draft.age)))
    const target = nextStep(step, wantsMatch)
    if (target) go(target, 1)
    else submit()
  }

  // Respuesta de una sola opcion: se marca y se pasa solo al siguiente paso
  const pick = (changes: Partial<OnboardingDraft>) => {
    set(changes)
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    const target = nextStep(step, changes.wantsMatch ?? draft.wantsMatch)
    advanceTimer.current = setTimeout(() => target && go(target, 1), AUTO_ADVANCE_MS)
  }

  const back = () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    const target = prevStep(step, draft.wantsMatch)
    if (target) go(target, -1)
  }

  // Al elegir una foto se abre el editor (encuadre, zoom, giro); al terminar se sube ya recortada
  const onPhoto = (i: number, file: File) => {
    setError(null)
    setEditing({ index: i, file })
  }

  const onEdited = async (blob: Blob) => {
    if (!editing) return
    const i = editing.index
    setEditing(null)
    setUploading(i)
    try {
      const url = await uploadPhoto(blob)
      setPhotos((prev) => prev.map((p, j) => (j === i ? { url, preview: URL.createObjectURL(blob) } : p)))
      if (i === 0) setCelebrate(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la foto')
    } finally {
      setUploading(null)
    }
  }

  const endCelebration = useCallback(() => {
    setCelebrate(false)
    go('age', 1)
  }, [go])

  // Se actualiza sobre el estado mas reciente: dos toques seguidos no se pisan
  const toggleInterest = (interest: string) =>
    setDraft((d) => ({
      ...d,
      interests: d.interests.includes(interest)
        ? d.interests.filter((x) => x !== interest)
        : d.interests.length < MAX_INTERESTS
          ? [...d.interests, interest]
          : d.interests,
    }))

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-cream">
        <Loader2 className="animate-spin text-brand" />
      </main>
    )
  }

  const isChoice = step === 'side' || step === 'match' || step === 'gender' || step === 'interestedIn'
  const isLast = nextStep(step, draft.wantsMatch) === null
  const showContinue = !isChoice && (step !== 'selfie' || photos[0] !== null)

  const errorLine = shownError && (
    <p id="step-error" role="alert" className="mt-3 text-sm font-medium text-red-600">
      {shownError}
    </p>
  )
  const described = shownError ? 'step-error' : undefined

  return (
    <main className="min-h-dvh bg-cream sm:py-8">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-hidden bg-white px-6 pb-8 pt-5 text-neutral-800 sm:min-h-[44rem] sm:rounded-[2rem] sm:shadow-sm">
        <header className="flex items-center gap-3">
          <button
            type="button"
            onClick={back}
            disabled={index === 0 || saving}
            aria-label="Volver"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 transition hover:bg-neutral-100 disabled:invisible"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex-1">
            <ProgressBar current={index + 1} total={steps.length} />
          </div>
          <button
            type="button"
            onClick={logout}
            aria-label="Salir"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800"
          >
            <LogOut size={18} />
          </button>
        </header>

        <form
          className="flex flex-1 flex-col"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            if (!saving) advance()
          }}
        >
          <div className="relative flex-1">
            <AnimatePresence mode="wait" custom={dir} initial={false}>
              <motion.section
                key={step}
                custom={dir}
                variants={{
                  enter: (d: number) => ({ opacity: 0, x: 48 * d }),
                  center: { opacity: 1, x: 0 },
                  exit: (d: number) => ({ opacity: 0, x: -48 * d }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                aria-labelledby="step-title"
                className="pt-10"
              >
                <h1 id="step-title" className="text-3xl font-bold leading-tight text-neutral-900">
                  {TITLES[step]}
                </h1>
                {SUBTITLES[step] && <p className="mt-2 text-base text-neutral-600">{SUBTITLES[step]}</p>}

                <div className="mt-8">
                  {step === 'name' && (
                    <>
                      <input
                        ref={focusOnMount}
                        aria-label="Tu nombre"
                        className={inputClass}
                        placeholder="Tu nombre o apodo"
                        maxLength={NAME_MAX}
                        autoComplete="given-name"
                        value={draft.name}
                        aria-invalid={shownError !== null}
                        aria-describedby={described}
                        onChange={(e) => set({ name: e.target.value })}
                      />
                      {errorLine}
                    </>
                  )}

                  {step === 'selfie' && (
                    <>
                      <SelfieSlot preview={photos[0]?.preview ?? null} uploading={uploading === 0} onFile={(f) => onPhoto(0, f)} />
                      {errorLine}
                    </>
                  )}

                  {step === 'age' && (
                    <>
                      <input
                        ref={focusOnMount}
                        aria-label="Tu edad"
                        className={`${inputClass} text-center text-4xl font-bold tabular-nums`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={2}
                        placeholder={`${AGE_MIN}–${AGE_MAX}`}
                        value={draft.age}
                        aria-invalid={shownError !== null}
                        aria-describedby={described}
                        onChange={(e) => set({ age: cleanAgeInput(e.target.value) })}
                      />
                      {errorLine}
                    </>
                  )}

                  {step === 'side' && (
                    <ChoiceButtons
                      label={TITLES.side}
                      value={draft.side}
                      options={SIDES.map((s) => ({ value: s, label: sideLabels[s], emoji: SIDE_EMOJI[s] }))}
                      onPick={(side) => pick({ side })}
                    />
                  )}

                  {step === 'match' && (
                    <ChoiceButtons
                      label={TITLES.match}
                      value={draft.wantsMatch === null ? null : draft.wantsMatch ? 'yes' : 'no'}
                      options={MATCH_OPTIONS}
                      onPick={(v) => pick({ wantsMatch: v === 'yes' })}
                    />
                  )}

                  {step === 'gender' && (
                    <ChoiceButtons
                      label={TITLES.gender}
                      value={draft.gender}
                      options={GENDER_OPTIONS}
                      onPick={(gender) => pick({ gender })}
                    />
                  )}

                  {step === 'interestedIn' && (
                    <ChoiceButtons
                      label={TITLES.interestedIn}
                      value={draft.interestedIn}
                      options={INTERESTED_OPTIONS}
                      onPick={(interestedIn) => pick({ interestedIn })}
                    />
                  )}

                  {step === 'ageRange' && (
                    <>
                      <AgeRangePicker
                        min={draft.prefAgeMin}
                        max={draft.prefAgeMax}
                        onChange={(range) => {
                          setRangeTouched(true)
                          set(range)
                        }}
                      />
                      {errorLine}
                    </>
                  )}

                  {step === 'interests' && (
                    <>
                      <div className="flex flex-wrap gap-2.5">
                        {INTERESTS.map((interest) => {
                          const on = draft.interests.includes(interest)
                          return (
                            <motion.button
                              key={interest}
                              type="button"
                              aria-pressed={on}
                              whileTap={{ scale: 0.92 }}
                              onClick={() => toggleInterest(interest)}
                              className={`rounded-full border-2 px-4 py-2.5 text-base transition-colors ${
                                on
                                  ? 'border-brand bg-brand text-white'
                                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-brand'
                              }`}
                            >
                              {interest}
                            </motion.button>
                          )
                        })}
                      </div>
                      <p className="mt-3 text-sm text-neutral-500">
                        {draft.interests.length}/{MAX_INTERESTS}
                      </p>
                      {errorLine}
                    </>
                  )}

                  {step === 'contact' && (
                    <div className="space-y-3">
                      <input
                        ref={focusOnMount}
                        aria-label="Instagram"
                        className={inputClass}
                        placeholder="Instagram (@usuario)"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={draft.instagram}
                        aria-invalid={shownError !== null}
                        aria-describedby={described}
                        onChange={(e) => set({ instagram: e.target.value })}
                      />
                      <input
                        aria-label="WhatsApp"
                        className={inputClass}
                        type="tel"
                        inputMode="tel"
                        placeholder="WhatsApp (+54 9 11 ...)"
                        value={draft.whatsapp}
                        aria-invalid={shownError !== null}
                        aria-describedby={described}
                        onChange={(e) => set({ whatsapp: e.target.value })}
                      />
                      {errorLine}
                    </div>
                  )}

                  {step === 'extras' && (
                    <div className="space-y-6">
                      <div className="text-sm">
                        <label htmlFor="bio" className="mb-1.5 flex justify-between font-medium">
                          Sobre vos <span className="font-normal text-neutral-500">{draft.bio.length}/{BIO_MAX}</span>
                        </label>
                        <textarea
                          id="bio"
                          ref={bioRef}
                          className="w-full resize-none rounded-2xl bg-cream px-4 py-3 text-base text-neutral-800 outline-none ring-2 ring-transparent transition placeholder:text-neutral-600 focus:bg-white focus:ring-brand"
                          rows={3}
                          maxLength={BIO_MAX}
                          placeholder="Tocá los botones o escribí algo que rompa el hielo"
                          value={draft.bio}
                          onChange={(e) => set({ bio: e.target.value })}
                        />
                        <BioPicks bio={draft.bio} max={BIO_MAX} onChange={(bio) => set({ bio })} textarea={bioRef} />
                      </div>
                      <div>
                        <p className="mb-2 text-sm font-medium">Más fotos</p>
                        <div className="flex gap-3">
                          {photos.slice(1).map((p, i) => (
                            <PhotoSlot
                              key={i}
                              preview={p?.preview ?? null}
                              uploading={uploading === i + 1}
                              onFile={(f) => onPhoto(i + 1, f)}
                              onRemove={() => setPhotos((prev) => prev.map((x, j) => (j === i + 1 ? null : x)))}
                            />
                          ))}
                        </div>
                      </div>
                      {errorLine}
                    </div>
                  )}
                </div>
              </motion.section>
            </AnimatePresence>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-center text-sm text-red-600">
              {error}
            </p>
          )}

          {showContinue && (
            <motion.button
              type="submit"
              disabled={saving || uploading !== null}
              whileTap={{ scale: 0.97 }}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-4 text-lg font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
            >
              {saving && <Loader2 size={20} className="animate-spin" />}
              {saving ? 'Guardando...' : isLast ? 'Listo, ¡a la fiesta! 🎉' : 'Seguir'}
            </motion.button>
          )}
        </form>

        {editing && (
          <PhotoEditor
            file={editing.file}
            title={editing.index === 0 ? 'Encuadrá tu selfie' : 'Encuadrá tu foto'}
            aspects={PROFILE_ASPECTS}
            minLongSide={500}
            onCancel={() => setEditing(null)}
            onDone={onEdited}
          />
        )}

        <AnimatePresence>
          {celebrate && <SelfieCelebration preview={photos[0]?.preview ?? null} onDone={endCelebration} />}
        </AnimatePresence>
      </div>
    </main>
  )
}
