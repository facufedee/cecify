# Cecify

App web (PWA) para la boda de Lucas y Cecilia: los invitados se eligen de la lista con un PIN, arman su perfil,
se conocen con un swipe estilo cita, chatean cuando hay match y comparten fotos e historias.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 3 · Supabase (Postgres) ·
Socket.io (repo aparte: `../cecify-socket`) · Vitest.

Cómo está programada por dentro (arquitectura, base de datos, auth, tests y cómo agregar algo nuevo):
[`docs/COMO-ESTA-PROGRAMADA.md`](docs/COMO-ESTA-PROGRAMADA.md).

## Empezar (modo local, sin Supabase)

```bash
npm install
npm run dev          # http://localhost:3000
```

Con `LOCAL_DB=1` en `.env.local` la app usa un Postgres embebido (PGlite) que aplica las mismas
migraciones de `supabase/migrations/` y guarda los datos en `.local-db/` (se puede borrar para empezar de cero).

Cuentas de prueba (se crean solas): *Invitado de prueba* y Lucía, Mateo, Camila, Joaquín, Valentina y Tomás. En
<http://localhost:3000/login> buscás el nombre y, la primera vez, inventás un PIN de 4 números (como ya tienen cuenta,
se puede aunque el registro esté cerrado).

Todas son invitados comunes; Valentina (`demo5`) solo usa el muro (no aparece en Descubrir). El panel de administración
(<http://localhost:3000/admin>) es solo para las cuentas de organizador, que entran con usuario y contraseña en
<http://localhost:3000/login/admin>. Para crear la tuya (con `npm run dev` frenado: la base local es de un solo proceso):

```bash
npm run create:admin -- tu-usuario
```

Pide la contraseña sin mostrarla y guarda solo su hash. Correrlo de nuevo con el mismo usuario le pone otra contraseña.
Desde el panel (*Mi cuenta*) se cambia la contraseña; los demás roles se asignan desde *Invitados*.

En desarrollo los invitados demo con número impar que participan del match (Lucía y Camila) te dan like de vuelta, así se
ve la pantalla de match, y todos responden solos a los mensajes. Hay fotos e historias de ejemplo.

Para tiempo real (mensajes al instante, "escribiendo…", avisos) hay que levantar también el servidor de sockets:

```bash
cd ../cecify-socket && npm run dev     # puerto 3001
```

Sin él todo funciona igual, con actualización por polling (unos segundos de demora).

## Scripts

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | servidor de desarrollo |
| `npm run build` / `npm start` | build y servidor de producción |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | chequeo de tipos |
| `npm test` | tests (migraciones con PGlite, validadores, utilidades) |
| `npm run import:guests -- invitados.csv` | carga la lista de invitados en Supabase y genera los códigos (columnas: `name,email[,code][,side]`; `side` = novia / novio / ambos) |
| `npm run create:admin -- usuario` | crea una cuenta de organizador (superadmin) con usuario y contraseña, o le cambia la contraseña; con `LOCAL_DB=1`, en la base local |
| `npm run check:supabase` | revisa un proyecto de Supabase (variables, migraciones, bucket de fotos, que la clave pública no lea ni llame nada, cuenta de organizador). Solo lee |
| `npm run set:role -- email guest\|admin\|superadmin` | cambia el rol de alguien en Supabase |
| `node scripts/generate-icons.mjs` | regenera los iconos de la PWA a partir de la hoja de logos |

## Variables de entorno

Ver `.env.example`. Las importantes:

| Variable | Para qué |
|----------|----------|
| `LOCAL_DB=1` | usa la base local en vez de Supabase (solo desarrollo; se ignora en producción) |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase (solo servidor) |
| `JWT_SECRET` | firma de sesiones; **tiene que ser el mismo** en la app y en `cecify-socket` |
| `NEXT_PUBLIC_SOCKET_URL` | URL del servidor de sockets |
| `SOCKET_SECRET` | clave compartida app ↔ servidor de sockets (también en `cecify-socket`) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | captcha "no soy un robot" (Cloudflare Turnstile) en la entrada con el QR de la fiesta y en el login de organizadores. Sin ellas no se pide (desarrollo); con ellas, si la verificación falla no se deja entrar. Para probar: `1x00000000000000000000AA` / `1x0000000000000000000000000000000AA` (claves de prueba de Cloudflare, siempre aprueban) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | notificaciones push (`npx web-push generate-vapid-keys`; el subject es un `mailto:` o `https://` real). Sin ellas quedan apagadas |
| `CRON_SECRET` | protege las tareas diarias de `vercel.json`: el bot de la fiesta (`/api/cron/bot`) y el ping (`/api/cron/keepalive`) que evita que el plan gratis de Supabase pause el proyecto tras unos 7 días sin uso. Cualquier texto largo y al azar (`openssl rand -hex 32`); Vercel lo manda solo al llamar al cron. Sin esta variable, en producción las dos se rechazan |
| `WEDDING_CODE` | código del casamiento (6 letras y números, por ejemplo `ABC234`). La app es de un solo casamiento: con esta variable el login no pide el código y los invitados buscan su nombre directo. Sin ella (o mal escrita), el login pide el código como antes |
| `GUEST_SHARED_PIN` | **solo para la prueba de concepto**. Con un PIN de 4 números (por ejemplo `1234`), los invitados entran solo eligiendo su nombre, sin PIN: por detrás todos usan ese. Cualquiera con el link puede entrar como cualquier invitado. La primera entrada de cada nombre necesita el registro abierto en el panel. Un nombre que ya tenía su propio PIN no entra hasta que los novios se lo reinicien. Sacala para volver a los PIN propios |

## Cómo está armado

```
app/
  (app)/          pantallas con sesión: discover, guests, matches (chat), photos (muro), stories, profile
  api/            API routes (auth, profiles, swipes, matches, messages, photos, stories)
  login, onboarding
components/       wall/ (muro), stories/, discover/, onboarding/, app/ (navegación, tiempo real)
lib/              db/ (acceso a datos por dominio: users, profiles, discover, chat, wall, stories, safety, push, admin; core.ts es la única puerta; local.ts es la base local), auth, rate-limit, storage, realtime
supabase/migrations/   el esquema y la lógica en SQL (fuente de verdad)
tests/            tests de base de datos (PGlite) y unitarios
scripts/          importar invitados, generar iconos
```

Decisiones de diseño que conviene conocer:

- **Todo el acceso a datos pasa por el servidor** con la service role. Las tablas tienen RLS activado *sin policies*: la clave
  pública de Supabase no puede leer ni escribir nada.
- **La lógica sensible vive en funciones SQL** (`record_swipe`, `send_message`, `toggle_photo_like`, …): atómicas, probadas con
  PGlite y con el acceso público revocado. Un test falla si alguien agrega una función sin ese `REVOKE`.
- **Roles y modos:** el *rol* (`guest`, `admin`, `superadmin`) da permisos y se lee de la base en cada pedido
  (`requireRole` en `lib/api-auth.ts`), no del token. El *modo* lo elige cada invitado: quien elige solo muro e historias
  (`wants_match = false`) queda fuera de Descubrir y de los matches; lo aplica SQL (`discover_profiles`, `record_swipe`), no
  solo la pantalla. Solo un superadmin cambia roles (`set_user_role`) y siempre queda al menos uno.
- **Notificaciones push:** `lib/push.ts` (lógica, con dependencias inyectadas y probada) y `lib/push-server.ts` (web-push + base).
  El service worker (`public/sw.js`) muestra el aviso salvo que la app esté a la vista y solo abre rutas internas. En desarrollo se
  registra únicamente si activás las notificaciones (y no cachea nada en localhost).
- **Chat:** se paginan los mensajes hacia atrás (`?before=`) y el "Leído" sale de `chat_read_state` (hasta cuándo leyó la otra
  persona lo que enviaste). Avisa en vivo con el evento `messages:read`, que tiene que estar en la lista permitida de `cecify-socket`.
  Un mensaje puede llevar una foto (`messages.image_url`), subida con `/api/profiles/photo`,
  responder a otro (`messages.reply_to`) y tener una reacción por persona (`message_reactions`; viaja en vivo dentro de `messages:read`).
  En un chat vacío, `lib/icebreakers.ts` arma tres frases según el lado, los intereses en común (solo con match) y la fecha.
- **En línea:** con la app a la vista, la consulta de no leídos (`/api/messages/unread?active=1`) actualiza `users.last_seen_at`; se
  muestra el círculo verde si fue hace menos de 100 segundos (`seen_recently`). No depende del servidor de sockets.
- **Muro al azar:** `/api/photos?seed=` mezcla las fotos (`list_photos_shuffled`); cada visita usa otra semilla.
- **Insignia de los novios:** en *Casamiento* se elige qué invitados son los novios (`weddings.partner_a_user` y `partner_b_user`);
  `/api/wedding` lo devuelve y `components/wedding/CoupleBadge.tsx` dibuja «Novia» o «Novio» junto al nombre según el id.
- **Invitados nuevos:** el numerito de *Invitados* cuenta quienes crearon su perfil después de `users.guests_seen_at`; se apaga al abrir la lista.
- **Compartir publicaciones:** el avión de papel del muro la manda por chat (`messages.shared_photo_id`) o la pone en la historia propia
  (`stories.shared_photo_id`). Al borrar la original, el mensaje dice que ya no está y la historia desaparece.
- **Reels y música:** un reel es una publicación común cuya foto es la portada; el video y la canción van en `photo_media`. El recorte, la
  velocidad, el filtro y los textos se guardan como datos y se aplican al reproducir (`components/reels/ReelPlayer.tsx`). El archivo sube
  directo al bucket `media` con una dirección firmada (`/api/media/upload`), hasta 50 MB; los de más de 30 MB se achican a 720p en el
  celular y a los demás se les borra la ubicación (`lib/mp4.ts`). Las canciones las suben los invitados (`songs`) y las usan todos.
- **Consignas de fotos:** `photo_prompts` y `photos.prompt_id`. Las abre una publicación del bot, por turno o desde *Casamiento*; la más
  nueva se ofrece arriba del muro durante 14 días y sus fotos se ven juntas en `/photos/c/[id]`.
- **Bot de la fiesta:** `lib/bot.ts` decide qué y cuándo publica (cada 2 o 3 días), `lib/bot-image.tsx` dibuja la imagen y
  `lib/bot-publish.ts` la sube. Se prende en *Casamiento*, en el panel, donde se cargan fecha, lugar y fotos de los novios.
- **Sesiones revocables:** el JWT lleva una versión de sesión (`users.session_version`) y `getAuth` la compara con la base en
  cada pedido (caché de 10 s). Los invitados quedan logueados hasta 30 días; los organizadores, 12 h renovables hasta
  72 h. Se renueva solo con `/api/auth/refresh` y se cierra en todos los dispositivos con
  `/api/auth/logout-all` o desde el panel. Toda ruta nueva tiene que usar `await getAuth(req)`.
- **Entrar (invitados):** una sola pantalla (`/login`): buscar el nombre en la lista y un PIN de 4 números. La primera vez
  (solo con el registro abierto desde *Registro* en el panel) la persona se elige e inventa su PIN; después entra con su
  nombre y su PIN desde cualquier celular, aunque el registro esté cerrado. 5 intentos fallidos traban el nombre 15
  minutos; un organizador puede reiniciar el PIN. El QR de los carteles solo abre la app.
- **Panel de administración** (`/admin`): Resumen, Reportes, Invitados, Registro y Contenido. Las rutas `/api/admin/*` empiezan con
  `adminOnly` (`lib/admin-api.ts`) y cada función SQL `admin_*` vuelve a comprobar el rol, así que un token viejo o una ruta
  olvidada no alcanzan. Lo que hace cada administrador queda en `admin_actions`.
- **Los contactos solo se revelan tras un match** y nunca salen de la API de Descubrir.
- **Tiempo real:** los mensajes se guardan por la API; el servidor de sockets solo entrega avisos y verifica el JWT. Si está
  caído, la app sigue funcionando por polling.
- **Las fotos se reprocesan en el servidor** (se elimina el EXIF/GPS) y una URL de foto solo se acepta si la subió el propio usuario.

## Accesibilidad

`tests/unit/a11y-guard.test.ts` protege lo básico (contraste de la paleta calculado, diálogos con `useDialog`, zoom fijo para PWA,
foco visible, movimiento reducido). Para una auditoría completa en el navegador: `npm i --no-save axe-core`, copiar
`node_modules/axe-core/axe.min.js` a `public/` **temporalmente**, cargarlo en la página y ejecutar `axe.run(document)` en cada
pantalla (también con un diálogo abierto y con la letra al 200 %). No lo dejes en `public/`.

## Migraciones

Están en `supabase/migrations/` y se aplican en orden. En local se aplican solas. Con Supabase: `npx supabase db push`
(necesita conexión al puerto 5432; en redes que lo bloquean se pueden pegar en el SQL Editor, en orden).

## Plan

Ver [`PLAN.md`](PLAN.md): auditoría, fases y lo que sigue.
