// Reglas de las consignas de fotos. Sin imports de servidor: las usan cliente y servidor.
export const PROMPT_MIN = 3
export const PROMPT_MAX = 80
const CURRENT_DAYS = 14

// La que se ofrece en el muro: la mas nueva (vienen ordenadas), mientras no sea vieja
export const currentPrompt = <T extends { createdAt: string }>(prompts: T[], now = Date.now()): T | null =>
  prompts[0] && now - Date.parse(prompts[0].createdAt) < CURRENT_DAYS * 86_400_000 ? prompts[0] : null

// Ideas para que los organizadores lancen con un toque durante la fiesta
export const PARTY_PROMPTS = [
  'Tu mejor paso de baile',
  'Una foto con alguien que conociste hoy',
  'Selfie con los novios',
  'El brindis de tu mesa',
  'Los zapatos que no aguantaron',
  'La cara más graciosa de la noche',
]
