# Notificaciones, respuestas y me gusta en comentarios

**Objetivo:** una pantalla "Notificaciones" como la de Instagram para todos los invitados (tengan matches o no), y poder
responder comentarios y darles me gusta.

**Por qué:** hoy un me gusta o un comentario solo se ve como un aviso de 6 segundos; si la app está cerrada, se pierde.

## Decisiones

- Las notificaciones **se calculan** a partir de los me gusta, comentarios y respuestas (no hay tabla propia): si se quita
  un me gusta o se borra una foto, la notificación desaparece sola, y los bloqueos se respetan siempre.
- Los me gusta se agrupan por foto o comentario ("A Ana y 3 más les gustó tu foto").
- Lo leído es una sola fecha por persona (`users.notifications_seen_at`). Lo anterior a la migración cuenta como leído.
- Un solo nivel de respuestas: responder a una respuesta queda en el mismo hilo.
- Los me gusta no mandan push (regla vigente en PLAN.md). Los comentarios y las respuestas sí.
- Se reutilizan los eventos `photo:commented` y `photo:liked` del servidor de sockets, con un campo `kind`: no hay que tocarlo.

## Tareas (ruta: directa, en línea)

- [x] T1 Migración SQL + tests de base
- [x] T2 Capa de datos y API routes
- [x] T3 Responder y dar me gusta en la hoja de comentarios
- [x] T4 Pantalla de notificaciones, contador y foto individual
- [x] T5 Verificación: vitest, tsc, eslint y navegador

## Despliegue

La migración tiene que aplicarse en Supabase **antes** de publicar el código (la app vieja sigue andando con ella).

## Evidencia

- vitest: 202 (unit) y 255 (base) pasan; tsc y eslint sin errores.
- Navegador, base local, con Lucía y Valentina: contador, lista, abrir la publicación, responder y me gusta.
- Sin probar: push real, socket real y Supabase real. Revisión nativa sin correr (hay cambios de otra sesión en la misma carpeta).

## Próximo paso

Aplicar `20261220120000_notifications.sql` en Supabase y después publicar.
