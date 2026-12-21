# Ver invitados y chat con cualquiera

**Objetivo:** una pestaña "Invitados" con la foto de todos (se entra al perfil y se les puede escribir) y una pestaña
"Chat" con el contador de mensajes sin leer.

**Por qué:** hoy solo se puede hablar con quien hubo match, y no hay forma de ver quiénes están en la fiesta.

## Decisiones

- Todos los invitados del casamiento con perfil aparecen, sin pedir amistad. Se excluyen los bloqueos (en los dos sentidos).
- Filtros: Todos / De Cecilia / De Lucas. Abre en el lado de quien mira; quien es "de los dos" aparece en ambos, y quien no
  tiene lado cargado, solo en Todos.
- Un chat sin match es una conversación con `match_id` NULL: se reutilizan mensajes, "Visto", avisos y push.
- **El contacto (Instagram, WhatsApp) se sigue mostrando solo si hay match.**
- Si después hay match, se conserva la misma conversación. Bloquear la borra, igual que antes.
- Abrir un chat sin escribir nada no aparece en la lista de nadie.
- "Chat" reemplaza a la pestaña "Matches" (la ruta sigue siendo `/matches`, la usan los push ya enviados) y la ven todos,
  también quien eligió solo compartir momentos.

## Tareas (ruta: directa, en línea; el contexto ya estaba leído al empezar a escribir)

- [x] T1 Migración SQL + tests de base
- [ ] T2 Capa de datos y API routes
- [ ] T3 Pantalla de invitados y botón "Enviar mensaje" en el perfil
- [ ] T4 Pestañas Invitados y Chat, y textos del chat sin match
- [ ] T5 Verificación: vitest, tsc, eslint y navegador

## Despliegue

Aplicar `20261220140000_guests_and_direct_chat.sql` en Supabase **antes** de publicar el código.
