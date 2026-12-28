/* Worker de Cloudflare «daymar-urbby»: conecta el sistema DAYMARSV con Urbby (marketplace).
   Las claves de Urbby viven SOLO aquí, como secretos del Worker; nunca llegan al navegador ni al código.
   Guía: cloudflare/LEEME.md
   Variables del Worker (Settings > Variables and Secrets):
     URBBY_CLIENT_ID       (secreto) Client ID de la credencial de Urbby
     URBBY_SECRET          (secreto) secreto de la credencial (urbby_test_… = prueba, urbby_live_… = real)
     URBBY_WEBHOOK_SECRET  (secreto) secreto del webhook (64 letras/números) para comprobar los avisos
     URBBY_DB_CLAVE        (secreto) clave para entrar a la base (urbby_w); la base solo guarda su sha256
     URBBY_URL             https://api.urbby.app/v1
     SUPABASE_URL, SUPABASE_KEY (clave pública), ORIGENES (páginas permitidas, separadas por coma)
   Rutas:
     POST /webhook                 avisos de Urbby (firma HMAC-SHA256 en x-urbby-signature)
     GET  /estado                  (admin) ¿hay credencial?, prueba/real, conexión
     GET  /categorias              (admin) categorías de Urbby
     POST /sincronizar             (admin) manda ya los productos pendientes y trae pedidos nuevos
     POST /pedido/:id/estado       (admin) {status: preparando|listo_recoleccion|recogido|cancelado}
     GET  /pedido/:id              (admin) pedido actualizado
     GET  /pedido/:id/guia         (admin) datos de la guía de Urbby
     GET  /pedido/:id/etiqueta     (admin) PDF de la guía del transportista
     POST /prueba                  (admin, solo credencial de prueba) {sku|externalId, quantity}
     POST /pedido/:id/simular      (admin, solo prueba) simula que el transportista recogió
   Cada minuto (Cron) manda a Urbby los productos que cambiaron y, cada 10 min, revisa pedidos nuevos por si se perdió un aviso. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS = ['preparando', 'listo_recoleccion', 'recogido', 'cancelado'];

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
const base = env => (env.URBBY_URL || 'https://api.urbby.app/v1').replace(/\/+$/, '');
const modo = env => /^urbby_live_/.test(env.URBBY_SECRET || '') ? 'real' : (/^urbby_test_/.test(env.URBBY_SECRET || '') ? 'prueba' : (env.URBBY_SECRET ? 'desconocido' : null));
const hayCred = env => !!(env.URBBY_CLIENT_ID && env.URBBY_SECRET);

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

/* Base de datos: solo con la clave del Worker */
async function db(env, accion, datos) {
  if (!env.URBBY_DB_CLAVE) throw Object.assign(new Error('Falta URBBY_DB_CLAVE en el Worker.'), { st: 503 });
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/urbby_w', {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, Authorization: 'Bearer ' + env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_clave: env.URBBY_DB_CLAVE, p_accion: accion, p_datos: datos || {} })
  });
  const txt = await r.text();
  let d = null; try { d = JSON.parse(txt); } catch (e) {}
  if (!r.ok) { console.log(JSON.stringify({ db_error: r.status, accion, respuesta: txt.slice(0, 400) })); throw Object.assign(new Error('La base de datos respondió ' + r.status + ((d && d.message) ? ': ' + d.message : '')), { st: 502 }); }
  return d;
}

/* Llamada a Urbby con la credencial (HTTP Basic) */
async function ub(env, metodo, ruta, cuerpo, crudo) {
  if (!hayCred(env)) throw Object.assign(new Error('Faltan las claves de Urbby en Cloudflare (URBBY_CLIENT_ID y URBBY_SECRET).'), { st: 503 });
  const h = { Authorization: 'Basic ' + btoa(env.URBBY_CLIENT_ID + ':' + env.URBBY_SECRET), Accept: crudo ? '*/*' : 'application/json' };
  if (cuerpo) h['Content-Type'] = 'application/json';
  for (let i = 0; i < 3; i++) {
    const r = await fetch(base(env) + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    if (r.status === 429 && i < 2) { await new Promise(s => setTimeout(s, Math.min(10, +(r.headers.get('retry-after') || 3)) * 1000)); continue; }
    if (crudo && r.ok) return r;
    const txt = await r.text().catch(() => '');
    let d = {}; try { d = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      console.log(JSON.stringify({ urbby_error: r.status, metodo, ruta: ruta.replace(UUID, ':id'), code: d.code, message: d.message }));
      let m = d.message || ('Urbby respondió ' + r.status);
      if (r.status === 401) m = 'Urbby no aceptó las claves guardadas en Cloudflare (revisa URBBY_CLIENT_ID y URBBY_SECRET).';
      if (r.status === 403 && d.code === 'FORBIDDEN') m = 'A la credencial de Urbby le falta un permiso. Créala con los 5 permisos.';
      throw Object.assign(new Error(m), { st: r.status >= 500 ? 502 : (r.status === 401 ? 502 : r.status), code: d.code, details: d.details });
    }
    return d;
  }
}

/* HMAC-SHA256 del cuerpo crudo, en hexadecimal; comparación en tiempo constante */
async function firmaOk(env, crudo, recibida) {
  if (!env.URBBY_WEBHOOK_SECRET || !recibida) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.URBBY_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, crudo));
  const hex = [...s].map(b => b.toString(16).padStart(2, '0')).join('');
  const a = String(recibida).toLowerCase().trim();
  if (a.length !== hex.length) return false;
  let x = 0; for (let i = 0; i < hex.length; i++) x |= hex.charCodeAt(i) ^ a.charCodeAt(i);
  return x === 0;
}

/* Manda a Urbby los productos que cambiaron (hasta 4 lotes de 25) */
async function sincronizar(env) {
  let total = 0, fallas = 0;
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const p = await db(env, 'pendientes', { limite: 25 });
    if (!p || !p.activo || !p.filas || !p.filas.length) break;
    let d;
    try { d = await ub(env, 'POST', '/public/catalog/products/bulk', { items: p.filas.map(f => f.fila) }); }
    catch (e) { await db(env, 'info', { error: String(e.message || e).slice(0, 300) }); throw e; }
    const res = (d.results || []).map(r => {
      const f = p.filas[r.index] || {};
      if (r.status === 'failed') fallas++;
      const er = r.error || {};
      return { ext: f.ext, ver: f.ver, firma: f.firma, fila: f.fila, status: r.status, productId: r.productId, variants: r.variants,
               code: r.code || er.code, message: r.message || er.message || (er.details ? JSON.stringify(er.details).slice(0, 200) : '') };
    });
    await db(env, 'resultado', { res });
    total += res.length;
    if (p.filas.length < 25) break;
  }
  return { enviados: total, fallas };
}

/* Respaldo: pedidos nuevos o en preparación que no llegaron por aviso */
async function traerPedidos(env) {
  let n = 0;
  for (const st of ['nuevo', 'preparando']) {
    const d = await ub(env, 'GET', '/public/orders?status=' + st + '&limit=50');
    const L = (d && d.data) || [];
    if (!L.length) continue;
    const c = await db(env, 'conocidos', { ids: L.map(o => o.id) });
    const ya = new Set((c && c.ids) || []);
    for (const o of L) if (!ya.has(o.id)) { await db(env, 'evento', { event: 'order_sync', order: o }); n++; }
  }
  return n;
}

export default {
  async fetch(req, env, ctx) {
    const c = cors(req, env), url = new URL(req.url), p = url.pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });

    /* Avisos de Urbby */
    if (p === '/webhook' && req.method === 'POST') {
      const crudo = await req.arrayBuffer();
      if (!(await firmaOk(env, crudo, req.headers.get('x-urbby-signature')))) return json({ error: 'firma' }, 401);
      let ev; try { ev = JSON.parse(new TextDecoder().decode(crudo)); } catch (e) { return json({ error: 'json' }, 400); }
      if (ev.event === 'ping') return json({ ok: true });
      try {
        if (!ev.order && ev.fulfillmentId && UUID.test(ev.fulfillmentId) && /^(order_|shipment_)/.test(ev.event || '') && hayCred(env)) {
          try { ev.order = await ub(env, 'GET', '/public/orders/' + ev.fulfillmentId); } catch (e) {}
        }
        await db(env, 'evento', ev);
        return json({ ok: true });
      } catch (e) {
        console.log(JSON.stringify({ webhook_error: String(e.message || e).slice(0, 300), evento: ev.event }));
        return json({ error: 'no guardado' }, 500);   // Urbby lo reintenta
      }
    }

    if (p === '' || p === '/') return json({ ok: true, servicio: 'daymar-urbby' }, 200, c);
    try {
      if (!(await esAdmin(req, env))) return json({ error: 'Solo administradores del sistema.' }, 401, c);

      if (p === '/estado') {
        const r = { credencial: hayCred(env), modo: modo(env), webhook: !!env.URBBY_WEBHOOK_SECRET, base: !!env.URBBY_DB_CLAVE, conexion: null };
        if (r.credencial) {
          try { const d = await ub(env, 'GET', '/public/catalog/products?limit=1'); r.conexion = true; r.productos = d.total; }
          catch (e) { r.conexion = false; r.error = e.message; }
        }
        return json(r, 200, c);
      }
      if (p === '/categorias') {
        const r = await fetch(base(env) + '/catalog/categories', { headers: { Accept: 'application/json' } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return json({ error: 'Urbby no respondió las categorías (' + r.status + ').' }, 502, c);
        return json({ data: d.data || [] }, 200, c);
      }
      if (p === '/sincronizar' && req.method === 'POST') {
        const s = await sincronizar(env);
        let nuevos = 0; try { nuevos = await traerPedidos(env); } catch (e) {}
        return json(Object.assign(s, { pedidos: nuevos }), 200, c);
      }
      if (p === '/prueba' && req.method === 'POST') {
        if (modo(env) !== 'prueba') return json({ error: 'Las compras de prueba solo funcionan con la credencial de prueba (urbby_test_).' }, 400, c);
        const b = await req.json().catch(() => ({}));
        const it = { quantity: Math.max(1, Math.min(5, parseInt(b.quantity) || 1)) };
        if (b.sku && UUID.test(b.sku)) it.sku = b.sku; else if (b.externalId && UUID.test(b.externalId)) it.externalId = b.externalId;
        else return json({ error: 'Falta el producto.' }, 400, c);
        const d = await ub(env, 'POST', '/public/sandbox/orders', { items: [it] });
        if (d && d.order) await db(env, 'evento', { event: 'order_sync', order: d.order });
        return json({ ok: true, numero: d && d.order && d.order.orderNumber }, 200, c);
      }
      const m = p.match(/^\/pedido\/([0-9a-f-]{36})(\/[a-z]+)?$/i);
      if (m && UUID.test(m[1])) {
        const id = m[1], sub = m[2] || '';
        if (sub === '/estado' && req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          if (!ESTADOS.includes(b.status)) return json({ error: 'Estado inválido.' }, 400, c);
          const o = await ub(env, 'PATCH', '/public/orders/' + id + '/status', { status: b.status });
          await db(env, 'evento', { event: 'order_sync', order: o });
          return json({ ok: true, estado: o.status }, 200, c);
        }
        if (sub === '/simular' && req.method === 'POST') {
          if (modo(env) !== 'prueba') return json({ error: 'Solo funciona con la credencial de prueba.' }, 400, c);
          await ub(env, 'POST', '/public/sandbox/orders/' + id + '/shipment-events', { status: 'picked_up' });
          let o = null; try { o = await ub(env, 'GET', '/public/orders/' + id); } catch (e) {}
          if (o) await db(env, 'evento', { event: 'order_sync', order: o });
          return json({ ok: true, estado: o && o.status }, 200, c);
        }
        if (sub === '' && req.method === 'GET') {
          const o = await ub(env, 'GET', '/public/orders/' + id);
          await db(env, 'evento', { event: 'order_sync', order: o });
          return json(o, 200, c);
        }
        if (sub === '/guia') return json(await ub(env, 'GET', '/public/orders/' + id + '/shipping-guide'), 200, c);
        if (sub === '/etiqueta') {
          const r = await ub(env, 'GET', '/public/orders/' + id + '/shipping-label', null, true);
          return new Response(r.body, { status: 200, headers: Object.assign({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="guia-urbby.pdf"' }, c) });
        }
      }
      return json({ error: 'Ruta no encontrada' }, 404, c);
    } catch (e) {
      return json({ error: e.message || String(e), code: e.code }, e.st || 500, c);
    }
  },

  async scheduled(ev, env, ctx) {
    if (!hayCred(env) || !env.URBBY_DB_CLAVE) return;
    try { await sincronizar(env); } catch (e) { console.log(JSON.stringify({ cron_sync: String(e.message || e).slice(0, 300) })); }
    if (new Date(ev.scheduledTime || Date.now()).getUTCMinutes() % 10 === 0) {
      try { await traerPedidos(env); } catch (e) { console.log(JSON.stringify({ cron_pedidos: String(e.message || e).slice(0, 300) })); }
    }
  }
};
