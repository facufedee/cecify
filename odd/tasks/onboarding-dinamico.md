# Onboarding dinámico

## Objetivo
Que armar el perfil se sienta como una charla y no como un formulario: una pregunta por pantalla,
con transiciones y reacciones ("¡Ah, te pasaste en facha! 🔥" al subir la selfie).

## Por qué
El dueño quiere el flujo más sencillo y divertido posible para los invitados en plena fiesta.
Hoy el onboarding (`app/onboarding/page.tsx`) son 4 pasos que agrupan varias preguntas.

## Decisiones
- Sin cambios en la base ni en `validateProfileInput`: se piden los mismos datos, de a uno.
- "¿Buscás conocer a alguien esta noche?": sí → `wantsMatch: true` y `lookingFor: ['meet']`;
  no → `wantsMatch: false` (solo muro), y se saltean las preguntas de match.
- Se agrega "¿Vos sos...?" (género) porque el Descubrir filtra en los dos sentidos.
- La selfie abre la cámara frontal en el celular (`capture="user"`) y mantiene el recorte.
- Se guarda una sola vez al final, como hoy (`POST /api/profiles/create`).

## Pasos
1. ¿Cómo querés que te llamen? (precargado con el nombre de la lista)
2. Selfie facherita → reacción "¡Ah, te pasaste en facha! 🔥"
3. ¿Cuántos años tenés?
4. ¿De parte de quién venís? (lado del casamiento)
5. ¿Buscás conocer a alguien esta noche? (no → salta al final)
6. ¿Vos sos...? (género)
7. ¿Chicos, chicas o te da lo mismo?
8. ¿De qué edad? (rango)
9. Intereses
10. Instagram o WhatsApp
11. Opcionales: bio y más fotos (se pueden saltear)

## Tareas
- [x] T1 Onboarding de una pregunta por pantalla con transiciones y reacción a la selfie —
      delegada (writer: 2+ archivos no triviales). Evidencia: `tests/unit/onboarding-flow.test.ts`
      RED (módulo inexistente) → GREEN 17/17; `npx vitest run` 42 archivos / 416 tests OK;
      `npx tsc --noEmit` exit 0; `npx eslint` solo el warning previo de `wedding-isolation.test.ts`.
      Sin commit todavía (lo decide el coordinador).
- [x] T2 Probar el flujo en el navegador con la base local
      Ruta: inline. Camino "Sí": apodo → selfie (recorte + "¡Ah, te pasaste en facha!") → 30 años →
      de los dos → sí → hombre → chicas → rango sugerido 25–35 → intereses → Instagram → último
      toque; guarda y va a `/discover` con `wantsMatch: true`, `lookingFor: ['meet']`.
      Camino "No": 6 pasos (barra 6/6), guarda y va a `/photos` con `wantsMatch: false`, sin
      género ni preferencias. Sin errores nuevos en consola.
      Encontrado y arreglado: dos toques seguidos en intereses se pisaban (estado viejo en
      `toggleInterest`); ahora usa actualización funcional. 416 tests, tsc y eslint en verde.

## Verificación
- `npx vitest run`, `npx eslint`, `npx tsc --noEmit`
- Recorrido completo en el navegador (`lovify-local`, puerto 3001)

## Progreso
- Rama `feat/onboarding-dinamico` creada desde `main` (`6bfe89e`).
- T1: lógica pura en `lib/onboarding-flow.ts` (pasos según match, validación por paso, payload);
  pasos nuevos en `components/onboarding/` (ProgressBar, ChoiceButtons, SelfieSlot,
  SelfieCelebration, AgeRangePicker); `app/onboarding/page.tsx` reescrita.
- T2: probado en el navegador en los dos caminos. Commit: `feat(onboarding): una pregunta por pantalla con selfie y reacción`. Próximo paso: PR cuando lo decidas.
