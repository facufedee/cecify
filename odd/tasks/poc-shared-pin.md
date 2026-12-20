# POC: ingreso sin PIN

## Objetivo
Para la prueba de concepto, los invitados entran con el link del casamiento, el código, y buscando su
nombre en la lista. No se les pide PIN: por detrás todos quedan con el mismo PIN (1234).

## Por qué
El dueño quiere arrancar la POC con el flujo más sencillo posible: cargar la lista, pasar el link y
que cada uno se busque.

## Decisiones
- Detrás de una variable de servidor `GUEST_SHARED_PIN` (4 números). Sin la variable, el flujo con PIN
  propio sigue igual. Así se vuelve atrás sin tocar código.
- El PIN no viaja al navegador: `/api/weddings/by-code` solo informa `sharedPin: true` y una ruta nueva
  `/api/auth/guest/enter` registra (si el nombre no se registró) o inicia sesión con el PIN compartido.
- Sigue valiendo la ventana de registro del panel: la primera entrada de cada nombre necesita el
  registro abierto.
- Rama desde `main` (sin el captcha estricto de `fix/captcha-fail-closed`, que queda aparte).

## Riesgo aceptado
Cualquiera con el link puede entrar como cualquier invitado. Aceptable solo para la POC.

## Tareas
- [x] T1 Ingreso sin PIN detrás de `GUEST_SHARED_PIN` (ruta `enter`, `by-code`, pantalla de login,
      tests, README) — delegada (writer: 2+ archivos no triviales). Evidencia: 8 tests de la ruta
      (RED → GREEN), 399 tests en total, eslint sin errores, tsc limpio.

## Verificación
- `npx vitest run`, `npx eslint`, `npx tsc --noEmit`

## Progreso
- Rama `feat/poc-shared-pin` creada desde `main` (`29aaf33`).
- Un nombre que ya tiene PIN propio recibe 409 `OWN_PIN` sin contar un intento fallido: si contara,
  cualquiera podría trabar a otro invitado tocando su nombre 5 veces.
- "Reiniciar su PIN" del panel borra `pin_hash` (`admin_release_guest`), así que ese invitado vuelve a
  entrar con el PIN compartido.
- Pendiente: probar en el navegador con una base real.
