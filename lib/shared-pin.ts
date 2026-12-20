import { PIN_RE } from '@/lib/pin'

// POC: PIN compartido por todos los invitados (variable GUEST_SHARED_PIN, 4 numeros). Solo servidor.
// null = sin la variable (o mal escrita): cada invitado inventa su propio PIN.
export const sharedGuestPin = (): string | null => {
  const pin = process.env.GUEST_SHARED_PIN
  return pin && PIN_RE.test(pin) ? pin : null
}
