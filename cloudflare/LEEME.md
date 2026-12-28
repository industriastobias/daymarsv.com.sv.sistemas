# Fotos en Cloudflare R2 (opcional)

Mientras `R2.worker` esté vacío en `js/app.js`, el sistema sigue guardando las fotos en Supabase como siempre.

## Pasos (una sola vez)
1. Crea una cuenta en https://dash.cloudflare.com y entra a **R2 Object Storage** (pide una tarjeta para verificar; no cobra mientras no pases el límite gratis).
2. **Create bucket** → nombre: `daymar-fotos`. No hace falta hacerlo público.
3. **Workers & Pages → Create → Worker** → nombre: `daymar-fotos` → Deploy → **Edit code** → borra todo y pega el contenido de `cloudflare/worker-fotos.js` → Deploy.
4. En el Worker: **Settings → Bindings → Add → R2 bucket**: variable `FOTOS`, bucket `daymar-fotos`.
5. En el Worker: **Settings → Variables and Secrets → Add**:
   - `SUPABASE_URL` = `https://itafqiemoulcztmhfqah.supabase.co`
   - `SUPABASE_KEY` = la clave pública `sb_publishable_...` (está en `js/app.js`, línea 3)
   - `ORIGENES` = `https://industriastobias.github.io`
6. Copia la dirección del Worker (algo como `https://daymar-fotos.TU-USUARIO.workers.dev`) y pásasela a Claude.

## Qué hará Claude después
Poner esa dirección en `js/app.js` (`R2.worker` y `R2.publico` = dirección + `/f`). Desde ese momento las fotos nuevas van a R2. Las que ya tienes se pasan con el botón **"Pasar fotos a Cloudflare"** en Configuración → Datos.

## Seguridad
- Solo un usuario activo del sistema (con sesión iniciada) puede subir o borrar fotos; el Worker lo comprueba con Supabase.
- Solo acepta JPG/PNG/WEBP de hasta 5 MB.
- Las fotos se leen públicamente por `/f/<ruta>`, igual que ahora en Supabase.

---

# Guías de envío con Boxful · Worker «daymar-envios»

El Worker `daymar-envios` (código en `cloudflare/worker-envios.js`) conecta el sistema con Boxful.
Ya está instalado en la cuenta `daymarsv`: `https://daymar-envios.daymarsv.workers.dev`.
La contraseña de Boxful vive **solo** como secreto de este Worker: nunca en el chat, en el código ni en el navegador.

## Lo que hace el dueño (una sola vez)
1. En el panel de Boxful → **Integraciones** → «Credenciales de Prueba para Integración» → **Generar credenciales**. Copia el correo y la contraseña que te da.
2. En Cloudflare: **Workers & Pages → daymar-envios → Settings → Variables and Secrets → Add**:
   - Tipo **Secret**, nombre `BOXFUL_EMAIL`, valor = el correo de las credenciales.
   - Tipo **Secret**, nombre `BOXFUL_PASSWORD`, valor = la contraseña.
   - Deploy / Save.
3. En Boxful, guarda la **dirección de recolección** (desde donde recogen los paquetes).

## Pasar a guías reales
Cuando Boxful dé las credenciales de producción: cambia `BOXFUL_EMAIL` y `BOXFUL_PASSWORD` por las reales y
`BOXFUL_URL` por `https://api.goboxful.com`. Mientras `BOXFUL_URL` sea `https://devapi.goboxful.com`, las guías son de **prueba** (el sistema lo muestra).

## Variables ya puestas
`BOXFUL_URL` = `https://devapi.goboxful.com`, `SUPABASE_URL`, `SUPABASE_KEY` (clave pública), `ORIGENES` = `https://industriastobias.github.io`.

## Seguridad
- Solo administradores activos del sistema pueden usarlo (el Worker lo revisa con Supabase en cada llamada).
- Solo responde a la página del sistema (`ORIGENES`).
- Al actualizar el código del Worker se conservan los secretos (`keep_bindings: secret_text`).

---

# Urbby (marketplace) · Worker «daymar-urbby»

El Worker `daymar-urbby` (código en `cloudflare/worker-urbby.js`) conecta el sistema con Urbby.
Ya está instalado en la cuenta `daymarsv`: `https://daymar-urbby.daymarsv.workers.dev` (con Cron cada minuto).
Las claves de Urbby viven **solo** como secretos de este Worker: nunca en el chat, en el código ni en el navegador.

## Lo que hace el dueño (una sola vez)
1. En Urbby → **Integraciones** → **Nueva credencial**: ambiente **Sandbox** (prueba), los **5 permisos**. Copia el Client ID y el secreto.
2. En Cloudflare → **Workers & Pages → daymar-urbby → Settings → Variables and Secrets → Add** (tipo **Secret**):
   `URBBY_CLIENT_ID` = Client ID · `URBBY_SECRET` = secreto.
3. En Urbby → **Nuevo webhook**: esa credencial, todos los eventos, URL `https://daymar-urbby.daymarsv.workers.dev/webhook`.
   Guarda el secreto del webhook como Secret `URBBY_WEBHOOK_SECRET`.
4. En el sistema: Punto de venta → **Urbby → Ajustes**: activar, elegir la categoría de Urbby y agregar productos.

## Pasar a real
Crear otra credencial de **Producción** + su webhook y cambiar los 3 secretos. Ojo: Sandbox **sí** escribe el catálogo y el stock reales; solo las compras de prueba (`SBX-…`) son de mentira.

## Variables ya puestas
`URBBY_URL` = `https://api.urbby.app/v1`, `SUPABASE_URL`, `SUPABASE_KEY` (clave pública), `ORIGENES`, y el secreto `URBBY_DB_CLAVE`
(lo generó Cloudflare; la base solo guarda su sha256 en `urbby_config.clave_hash`). Si se cambia, hay que poner el sha256 nuevo con una migración.

## Seguridad
- Los avisos se aceptan solo con la firma HMAC-SHA256 correcta (`x-urbby-signature`).
- Las rutas de la pantalla solo responden a administradores activos del sistema.
- Al actualizar el código del Worker, conservar los secretos (`keep_bindings: secret_text`).
