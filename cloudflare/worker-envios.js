/* Worker de Cloudflare «daymar-envios»: conecta el sistema DAYMARSV con Boxful (guías de envío).
   La contraseña de Boxful vive SOLO aquí, como secreto del Worker; nunca llega al navegador ni al código.
   Guía de instalación: cloudflare/LEEME.md
   Variables del Worker (Settings > Variables and Secrets):
     BOXFUL_EMAIL     (secreto) correo de la cuenta de Boxful (o de las credenciales de prueba)
     BOXFUL_PASSWORD  (secreto) contraseña de esa cuenta
     BOXFUL_URL       https://devapi.goboxful.com (prueba) o https://api.goboxful.com (real)
     SUPABASE_URL     https://itafqiemoulcztmhfqah.supabase.co
     SUPABASE_KEY     la clave pública (sb_publishable_...) del sistema
     ORIGENES         páginas permitidas, separadas por coma. Ej: https://industriastobias.github.io
     ENVIOS_DB_CLAVE  (secreto) clave para guardar el estado de las guías en la base (envios_w; la base solo guarda su sha256)
   Cron cada 30 min: revisa en Boxful las guías reales activas y guarda su estado (el pedido pasa solo a «En camino»).
   Solo pueden usarlo administradores activos del sistema (se comprueba con Supabase en cada llamada). */
const ID = /^[A-Za-z0-9_\-]{1,64}$/;
let TOK = null, TOK_EXP = 0, ESTADOS = null, ESTADOS_EXP = 0;

function cors(req, env) {
  const o = req.headers.get('Origin') || '';
  const lista = (env.ORIGENES || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = !lista.length || lista.includes(o);
  return {
    'Access-Control-Allow-Origin': ok ? (o || '*') : 'null',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const json = (o, st, h) => new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, h || {}) });
const base = env => (env.BOXFUL_URL || 'https://devapi.goboxful.com').replace(/\/+$/, '');
const entorno = env => /\/\/api\.goboxful\.com/.test(base(env)) ? 'real' : 'prueba';

/* Solo administradores activos del sistema */
async function esAdmin(req, env) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t || !env.SUPABASE_URL || !env.SUPABASE_KEY) return false;
  const h = { apikey: env.SUPABASE_KEY, Authorization: 'Bearer ' + t };
  const u = await fetch(env.SUPABASE_URL + '/auth/v1/user', { headers: h });
  if (!u.ok) return false;
  const id = (await u.json()).id;
  if (!id) return false;
  const p = await fetch(env.SUPABASE_URL + '/rest/v1/profiles?id=eq.' + encodeURIComponent(id) + '&select=activo,rol', { headers: h });
  if (!p.ok) return false;
  const r = await p.json();
  return !!(r[0] && r[0].activo && r[0].rol === 'admin');
}

/* Token de Boxful (dura 15 min): se pide con el correo y la contraseña guardados como secretos */
async function token(env, nuevo) {
  if (!nuevo && TOK && Date.now() < TOK_EXP - 60000) return TOK;
  if (!env.BOXFUL_EMAIL || !env.BOXFUL_PASSWORD) throw Object.assign(new Error('Faltan las credenciales de Boxful en Cloudflare (BOXFUL_EMAIL y BOXFUL_PASSWORD).'), { st: 503 });
  const r = await fetch(base(env) + '/auth/v2/client', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ email: env.BOXFUL_EMAIL, password: env.BOXFUL_PASSWORD }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.accessToken) throw Object.assign(new Error(d.active === false ? 'La cuenta de Boxful está inactiva.' : 'Boxful no aceptó el correo o la contraseña guardados en Cloudflare.'), { st: 502 });
  TOK = d.accessToken; TOK_EXP = d.accessTokenExpiresAt ? d.accessTokenExpiresAt * 1000 : Date.now() + 14 * 60000;
  return TOK;
}

/* Llama a Boxful con el token; si venció, lo renueva una vez */
async function bx(env, metodo, ruta, cuerpo) {
  for (let i = 0; i < 2; i++) {
    const t = await token(env, i > 0);
    const r = await fetch(base(env) + ruta, { method: metodo, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Accept: 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    if (r.status === 401 && i === 0) continue;
    const txt = await r.text().catch(() => '');
    let d = {}; try { d = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      /* Queda en el registro del Worker (Observability) para revisar errores; no incluye datos de acceso */
      console.log(JSON.stringify({ boxful_error: r.status, metodo, ruta, respuesta: txt.slice(0, 800), paqueteria: cuerpo && cuerpo.courierId, cobro_al_entregar: cuerpo && cuerpo.cod, recoleccion: cuerpo && cuerpo.recolectionDate }));
      let m = Array.isArray(d.message) ? d.message.join(' · ') : (typeof d.message === 'string' ? d.message : (d.error && typeof d.error === 'string' ? d.error : ''));
      if (r.status >= 500) m = 'Boxful o la paquetería tuvo un problema (código ' + r.status + ')' + (m ? ': ' + m : '') + '. Prueba con otra paquetería o intenta de nuevo en unos minutos.';
      else if (!m) m = 'Boxful respondió ' + r.status;
      throw Object.assign(new Error(m), { st: r.status >= 500 ? 502 : r.status });
    }
    return d;
  }
}

const ESTADO = { 1: 'Registrado', 2: 'Recolectado', 3: 'En ruta a destino', 4: 'Entregado', 5: 'Guía cancelada', 6: 'Problemas en gestión', 7: 'Finalizada con problemas', 8: 'No entregado', 9: 'Devuelto en bodega', 10: 'No recolectado', 11: 'Ubicado en locker' };
async function dbw(env, accion, datos) {
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/envios_w', {
    method: 'POST', headers: { apikey: env.SUPABASE_KEY, Authorization: 'Bearer ' + env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_clave: env.ENVIOS_DB_CLAVE, p_accion: accion, p_datos: datos || {} })
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error('Base: ' + r.status + ' ' + JSON.stringify(d).slice(0, 200));
  return d;
}
/* Revisa en Boxful las guías activas y guarda el estado nuevo (sin datos del cliente en el registro) */
async function revisarGuias(env) {
  if (!env.ENVIOS_DB_CLAVE || !env.SUPABASE_URL || !env.SUPABASE_KEY || entorno(env) !== 'real') return;
  const L = await dbw(env, 'activas');
  let cambios = 0, errores = 0;
  for (const g of (L || []).slice(0, 40)) {
    try {
      const d = await bx(env, 'GET', '/tracking/' + encodeURIComponent(g.guia));
      const sh = d && d.shipment;
      if (!sh || sh.status == null || String(sh.status) === String(g.codigo)) continue;
      const st = +sh.status, txt = ESTADO[st] || ((sh.statusHistory || []).slice(-1)[0] || {}).statusDescription || '';
      const r = await dbw(env, 'estado', { id: g.id, codigo: st, estado: txt });
      if (r && r.cambio) cambios++;
    } catch (e) { errores++; }
  }
  console.log(JSON.stringify({ revision_guias: (L || []).length, cambios, errores }));
}

export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(revisarGuias(env).catch(e => console.log(JSON.stringify({ revision_error: String(e.message || e).slice(0, 200) })))); },
  async fetch(req, env) {
    const c = cors(req, env), url = new URL(req.url), p = url.pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
    if (p === '' || p === '/') return json({ ok: true, servicio: 'daymar-envios', entorno: entorno(env) }, 200, c);
    try {
      if (!(await esAdmin(req, env))) return json({ error: 'Solo los administradores pueden crear guías.' }, 401, c);
      if (req.method === 'GET' && p === '/estado') {
        await token(env, true);
        return json({ ok: true, entorno: entorno(env) }, 200, c);
      }
      if (req.method === 'GET' && p === '/estados') {
        if (!ESTADOS || Date.now() > ESTADOS_EXP) { ESTADOS = await bx(env, 'GET', '/states'); ESTADOS_EXP = Date.now() + 6 * 3600000; }
        return json(ESTADOS, 200, c);
      }
      if (req.method === 'GET' && p === '/direcciones') return json(Object.assign(await bx(env, 'GET', '/addresses'), { entorno: entorno(env) }), 200, c);
      if (req.method === 'POST' && p === '/direcciones') {
        const b = await req.json().catch(() => ({}));
        const txt = (x, n) => typeof x === 'string' && x.trim().length > 0 && x.length <= n;
        const tel = String(b.addressPhone || '').replace(/\D/g, '');
        if (!txt(b.address, 200) || !txt(b.referencePoint, 150) || !ID.test(b.stateId || '') || !ID.test(b.cityId || '') || tel.length !== 8 || !isFinite(+b.latitude) || !isFinite(+b.longitude))
          return json({ error: 'Revisa los datos de la dirección de recolección.' }, 400, c);
        return json(await bx(env, 'POST', '/addresses', { address: b.address.trim(), referencePoint: b.referencePoint.trim(), latitude: +b.latitude, longitude: +b.longitude, stateId: b.stateId, cityId: b.cityId, addressPhone: tel, addressAreaCode: '+503' }), 200, c);
      }
      if (req.method === 'POST' && p === '/cotizar') {
        const b = await req.json().catch(() => ({}));
        if (!ID.test(b.recollectionCityId || '') || !ID.test(b.customerCityId || '')) return json({ error: 'Faltan las ciudades para cotizar.' }, 400, c);
        return json(await bx(env, 'POST', '/quoter', { recollectionCityId: b.recollectionCityId, customerCityId: b.customerCityId }), 200, c);
      }
      if (req.method === 'POST' && p === '/guia') {
        const b = await req.json().catch(() => null);
        if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'Datos de la guía inválidos.' }, 400, c);
        delete b._params; delete b._radioTexts;
        const d = await bx(env, 'POST', '/shipment', b);
        /* Forma de la respuesta (solo nombres de campos, sin datos del cliente) para revisar si Boxful cambia su formato */
        const sd = d && (d.shipmentData || d.shipment || d.data);
        console.log(JSON.stringify({ guia_creada: true, campos: Object.keys(d || {}), campos_envio: sd && typeof sd === 'object' ? Object.keys(sd) : null, numero: sd ? String(sd.shipmentNumber) : 'sin datos' }));
        return json(Object.assign(d, { entorno: entorno(env) }), 200, c);
      }
      let m;
      if (req.method === 'GET' && (m = p.match(/^\/guia\/([^/]+)$/)) && ID.test(m[1])) return json(await bx(env, 'GET', '/shipment/' + m[1]), 200, c);
      if (req.method === 'GET' && (m = p.match(/^\/rastreo\/([^/]+)$/)) && ID.test(m[1])) return json(await bx(env, 'GET', '/tracking/' + m[1]), 200, c);
      return json({ error: 'No encontrado' }, 404, c);
    } catch (e) {
      return json({ error: e.message || 'Error con Boxful' }, e.st || 500, c);
    }
  }
};
