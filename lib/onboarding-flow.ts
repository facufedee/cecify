// Logica del onboarding de una pregunta por pantalla: que pasos aplican, que se valida en cada uno y
// que se manda al final. Las reglas son las de lib/profile-schema (el servidor vuelve a validar).
import {
  AGE_MAX,
  AGE_MIN,
  BIO_MAX,
  DEFAULT_PREFS,
  MAX_INTERESTS,
  NAME_MAX,
  ageProblem,
  normalizeInstagram,
  normalizeWhatsapp,
  validateProfileInput,
  type Gender,
  type InterestedIn,
  type Side,
} from '@/lib/profile-schema'

export const ALL_STEPS = [
  'name',
  'selfie',
  'age',
  'side',
  'match',
  'gender',
  'interestedIn',
  'ageRange',
  'interests',
  'contact',
  'extras',
] as const
export type StepId = (typeof ALL_STEPS)[number]

// Solo para quien quiere conocer gente
const MATCH_STEPS: readonly StepId[] = ['gender', 'interestedIn', 'ageRange', 'interests', 'contact']

// Mientras no contesto si busca conocer a alguien se muestran todos (la barra no "salta" hacia atras)
export const stepsFor = (wantsMatch: boolean | null): StepId[] =>
  wantsMatch === false ? ALL_STEPS.filter((s) => !MATCH_STEPS.includes(s)) : [...ALL_STEPS]

export const nextStep = (current: StepId, wantsMatch: boolean | null): StepId | null => {
  const steps = stepsFor(wantsMatch)
  return steps[steps.indexOf(current) + 1] ?? null
}

export const prevStep = (current: StepId, wantsMatch: boolean | null): StepId | null => {
  const steps = stepsFor(wantsMatch)
  const i = steps.indexOf(current)
  return i > 0 ? steps[i - 1] : null
}

// Rango sugerido alrededor de la edad de la persona (5 años para cada lado)
export const defaultAgeRange = (age: number) =>
  Number.isInteger(age) && age >= AGE_MIN && age <= AGE_MAX
    ? { prefAgeMin: Math.max(AGE_MIN, age - 5), prefAgeMax: Math.min(AGE_MAX, age + 5) }
    : { prefAgeMin: AGE_MIN, prefAgeMax: AGE_MAX }

export type OnboardingDraft = {
  name: string
  mainPhotoUrl: string | null
  additionalPhotos: string[]
  age: string // lo que escribio (solo digitos)
  side: Side | null
  wantsMatch: boolean | null
  gender: Gender | null
  interestedIn: InterestedIn | null
  prefAgeMin: number
  prefAgeMax: number
  interests: string[]
  instagram: string
  whatsapp: string
  bio: string
}

export const EMPTY_DRAFT: OnboardingDraft = {
  name: '',
  mainPhotoUrl: null,
  additionalPhotos: [],
  age: '',
  side: null,
  wantsMatch: null,
  gender: null,
  interestedIn: null,
  prefAgeMin: AGE_MIN,
  prefAgeMax: AGE_MAX,
  interests: [],
  instagram: '',
  whatsapp: '',
  bio: '',
}

// Formato de cada contacto con las reglas exactas del servidor: se valida un perfil minimo de "solo muro"
// (que no exige contacto) y solo se miran los errores de contacto.
const contactFormatError = (instagram: string, whatsapp: string): string | null => {
  const r = validateProfileInput({
    name: 'x',
    age: AGE_MIN,
    mainPhotoUrl: 'x',
    side: 'both',
    wantsMatch: false,
    contactMethods: { instagram, whatsapp },
  })
  return r.ok ? null : r.error
}

// Por que no se puede pasar al siguiente paso (null = esta todo bien)
export const stepError = (step: StepId, d: OnboardingDraft): string | null => {
  switch (step) {
    case 'name':
      if (!d.name.trim()) return 'Poné tu nombre'
      return d.name.trim().length > NAME_MAX ? `Hasta ${NAME_MAX} caracteres` : null
    case 'selfie':
      return d.mainPhotoUrl ? null : 'Subí una selfie para seguir'
    case 'age':
      return d.age ? ageProblem(d.age) : 'Poné tu edad'
    case 'side':
    case 'match':
    case 'gender':
    case 'interestedIn': {
      const value = { side: d.side, match: d.wantsMatch, gender: d.gender, interestedIn: d.interestedIn }[step]
      return value === null ? 'Elegí una opción' : null
    }
    case 'ageRange':
      return d.prefAgeMin >= AGE_MIN && d.prefAgeMax <= AGE_MAX && d.prefAgeMin <= d.prefAgeMax
        ? null
        : 'La edad mínima tiene que ser menor que la máxima'
    case 'interests':
      return d.interests.length >= 1 && d.interests.length <= MAX_INTERESTS
        ? null
        : `Elegí entre 1 y ${MAX_INTERESTS} intereses`
    case 'contact':
      if (!d.instagram.trim() && !d.whatsapp.trim()) return 'Dejá al menos tu Instagram o tu WhatsApp'
      return contactFormatError(d.instagram, d.whatsapp)
    case 'extras':
      return d.bio.trim().length > BIO_MAX ? `Hasta ${BIO_MAX} caracteres` : null
  }
}

// El cuerpo de POST /api/profiles/create. Quien solo usa el muro no manda preferencias ni que busca, y
// el contacto precargado se manda solo si es valido (ese paso no se le muestra y no lo podria corregir).
export const buildProfilePayload = (d: OnboardingDraft) => {
  const wantsMatch = d.wantsMatch === true
  const validIg = d.instagram.trim() && !contactFormatError(d.instagram, '') ? normalizeInstagram(d.instagram) : ''
  const validWa = d.whatsapp.trim() && !contactFormatError('', d.whatsapp) ? normalizeWhatsapp(d.whatsapp) : ''
  return {
    name: d.name.trim(),
    age: Number(d.age),
    bio: d.bio.trim(),
    mainPhotoUrl: d.mainPhotoUrl,
    additionalPhotos: d.additionalPhotos,
    interests: d.interests,
    contactMethods: wantsMatch ? { instagram: d.instagram, whatsapp: d.whatsapp } : { instagram: validIg, whatsapp: validWa },
    side: d.side,
    wantsMatch,
    lookingFor: wantsMatch ? ['meet'] : [],
    ...(wantsMatch
      ? { gender: d.gender, interestedIn: d.interestedIn, prefAgeMin: d.prefAgeMin, prefAgeMax: d.prefAgeMax }
      : DEFAULT_PREFS),
  }
}
