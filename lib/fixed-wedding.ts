import { parseWeddingCode } from '@/lib/wedding-code'

// La app es de un solo casamiento: su codigo va en la variable WEDDING_CODE (6 letras y numeros). Solo servidor.
// Con ella el login no pide el codigo: los invitados buscan su nombre directo.
// null = sin la variable (o mal escrita): el login pide el codigo como siempre.
export const fixedWeddingCode = (): string | null => parseWeddingCode(process.env.WEDDING_CODE) ?? null
