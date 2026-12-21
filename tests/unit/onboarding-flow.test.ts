import { describe, expect, it } from 'vitest'
import {
  EMPTY_DRAFT,
  buildProfilePayload,
  defaultAgeRange,
  nextStep,
  prevStep,
  stepError,
  stepsFor,
  type OnboardingDraft,
} from '@/lib/onboarding-flow'
import { AGE_MAX, AGE_MIN, validateProfileInput } from '@/lib/profile-schema'

const matchDraft: OnboardingDraft = {
  ...EMPTY_DRAFT,
  name: '  Ana ',
  mainPhotoUrl: '/uploads/u/a.jpg',
  additionalPhotos: ['/uploads/u/b.jpg'],
  age: '30',
  side: 'bride',
  wantsMatch: true,
  gender: 'woman',
  interestedIn: 'men',
  prefAgeMin: 25,
  prefAgeMax: 35,
  interests: ['Música', 'Baile'],
  instagram: '@ana.perez',
  whatsapp: '',
  bio: 'Me gusta bailar',
}

const wallDraft: OnboardingDraft = {
  ...EMPTY_DRAFT,
  name: 'Beto',
  mainPhotoUrl: '/uploads/u/c.jpg',
  age: '45',
  side: 'groom',
  wantsMatch: false,
  whatsapp: '+5491155551234',
}

describe('orden de los pasos', () => {
  it('quien quiere conocer gente responde todo', () => {
    expect(stepsFor(true)).toEqual([
      'name', 'selfie', 'age', 'side', 'match', 'gender', 'interestedIn', 'ageRange', 'interests', 'contact', 'extras',
    ])
  })

  it('quien solo usa el muro saltea las preguntas de match', () => {
    expect(stepsFor(false)).toEqual(['name', 'selfie', 'age', 'side', 'match', 'extras'])
  })

  it('antes de contestar si busca conocer a alguien se cuentan todos los pasos', () => {
    expect(stepsFor(null)).toEqual(stepsFor(true))
  })

  it('siguiente y anterior respetan la respuesta de match', () => {
    expect(nextStep('match', false)).toBe('extras')
    expect(nextStep('match', true)).toBe('gender')
    expect(prevStep('extras', false)).toBe('match')
    expect(prevStep('extras', true)).toBe('contact')
    expect(nextStep('extras', true)).toBeNull()
    expect(prevStep('name', null)).toBeNull()
  })
})

describe('rango de edad por defecto', () => {
  it('va de 5 años menos a 5 años mas', () => {
    expect(defaultAgeRange(30)).toEqual({ prefAgeMin: 25, prefAgeMax: 35 })
  })

  it('nunca sale de los limites', () => {
    expect(defaultAgeRange(19)).toEqual({ prefAgeMin: AGE_MIN, prefAgeMax: 24 })
    expect(defaultAgeRange(97)).toEqual({ prefAgeMin: 92, prefAgeMax: AGE_MAX })
  })

  it('sin una edad valida usa el rango completo', () => {
    expect(defaultAgeRange(Number.NaN)).toEqual({ prefAgeMin: AGE_MIN, prefAgeMax: AGE_MAX })
  })
})

describe('validacion por paso', () => {
  it('el nombre no puede quedar vacio', () => {
    expect(stepError('name', { ...matchDraft, name: '   ' })).toMatch(/nombre/i)
    expect(stepError('name', matchDraft)).toBeNull()
  })

  it('la selfie es obligatoria', () => {
    expect(stepError('selfie', { ...matchDraft, mainPhotoUrl: null })).not.toBeNull()
  })

  it('la edad usa los limites del perfil', () => {
    expect(stepError('age', { ...matchDraft, age: '' })).not.toBeNull()
    expect(stepError('age', { ...matchDraft, age: '17' })).toMatch(/18/)
    expect(stepError('age', { ...matchDraft, age: '18' })).toBeNull()
  })

  it('las opciones tienen que estar elegidas', () => {
    expect(stepError('side', { ...matchDraft, side: null })).not.toBeNull()
    expect(stepError('match', { ...matchDraft, wantsMatch: null })).not.toBeNull()
    expect(stepError('gender', { ...matchDraft, gender: null })).not.toBeNull()
    expect(stepError('interestedIn', { ...matchDraft, interestedIn: null })).not.toBeNull()
  })

  it('el rango de edad no puede quedar al reves', () => {
    expect(stepError('ageRange', { ...matchDraft, prefAgeMin: 40, prefAgeMax: 30 })).not.toBeNull()
    expect(stepError('ageRange', matchDraft)).toBeNull()
  })

  it('pide entre 1 y 8 intereses', () => {
    expect(stepError('interests', { ...matchDraft, interests: [] })).not.toBeNull()
    expect(stepError('interests', matchDraft)).toBeNull()
  })

  it('pide al menos un contacto y con formato valido', () => {
    expect(stepError('contact', { ...matchDraft, instagram: '', whatsapp: '' })).toMatch(/al menos/)
    expect(stepError('contact', { ...matchDraft, instagram: 'no valido!' })).toMatch(/Instagram/)
    expect(stepError('contact', { ...matchDraft, instagram: '', whatsapp: '123' })).toMatch(/WhatsApp/)
    expect(stepError('contact', matchDraft)).toBeNull()
  })
})

describe('lo que se manda a /api/profiles/create', () => {
  it('con match pasa la validacion del servidor', () => {
    const payload = buildProfilePayload(matchDraft)
    expect(payload).toMatchObject({ wantsMatch: true, lookingFor: ['meet'], age: 30 })
    const r = validateProfileInput(payload)
    expect(r.ok ? null : r.error).toBeNull()
  })

  it('solo muro pasa la validacion del servidor y no manda preferencias', () => {
    const payload = buildProfilePayload({ ...wallDraft, gender: 'man', interests: ['Música'] })
    expect(payload).toMatchObject({ wantsMatch: false, lookingFor: [], gender: null, interestedIn: null })
    const r = validateProfileInput(payload)
    expect(r.ok ? null : r.error).toBeNull()
  })

  it('solo muro no rompe por un contacto precargado invalido (no lo puede corregir)', () => {
    const r = validateProfileInput(buildProfilePayload({ ...wallDraft, whatsapp: '12', instagram: 'mal usuario' }))
    expect(r.ok ? null : r.error).toBeNull()
  })
})
