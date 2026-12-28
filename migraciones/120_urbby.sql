-- 120 · Conexión con Urbby (marketplace) · opción «C · pestaña Urbby en Punto de venta», elegida por el dueño el 28 dic 2026
-- El Worker «daymar-urbby» (Cloudflare) habla con la API de Urbby con la credencial que el dueño guarda como secreto.
-- El Worker entra a la base solo con urbby_w(clave, …): la clave vive como secreto del Worker y aquí solo se guarda su sha256.
--  · Productos: el dueño marca qué productos van a Urbby; cualquier cambio (precio, stock, fotos, colores) se manda solo.
--  · Pedidos: cada pedido de Urbby crea una venta «contra entrega» (baja el stock); si se cancela o regresa, se anula
--    y el stock vuelve; al entregarse, la venta queda completada.
create extension if not exists pgcrypto with schema extensions;

create table if not exists urbby_config (
  id integer primary key default 1 check (id = 1),
  activo boolean not null default false,
  clave_hash text,
  categoria_def uuid,
  categorias jsonb not null default '{}'::jsonb,
  ajuste_pct numeric(6,2) not null default 0 check (ajuste_pct between -50 and 200),
  info jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);
insert into urbby_config (id) values (1) on conflict (id) do nothing;
alter table urbby_config enable row level security;
drop policy if exists urbby_config_ver on urbby_config;
create policy urbby_config_ver on urbby_config for select to authenticated using (es_admin());
grant select on urbby_config to authenticated;

create table if not exists urbby_productos (
  ext text primary key,                       -- externalId en Urbby = id del producto en el sistema
  producto_id uuid references productos(id) on delete set null,
  publicar boolean not null default true,
  pendiente boolean not null default true,
  ver integer not null default 1,
  urbby_id uuid,
  variantes jsonb,
  fotos_firma text,
  ultimo jsonb,
  estado text not null default 'pendiente' check (estado in ('pendiente','ok','error','archivado','borrador')),
  error text,
  enviado_en timestamptz,
  creado timestamptz not null default now()
);
create unique index if not exists urbby_productos_prod on urbby_productos (producto_id);
create index if not exists urbby_productos_pend on urbby_productos (pendiente) where pendiente;
alter table urbby_productos enable row level security;
drop policy if exists urbby_productos_ver on urbby_productos;
create policy urbby_productos_ver on urbby_productos for select to authenticated using (es_usuario_activo());
grant select on urbby_productos to authenticated;

create table if not exists urbby_pedidos (
  id uuid primary key,                        -- fulfillmentId
  numero text,
  estado text not null default 'nuevo',
  pago text,
  cliente text,
  departamento text,
  items jsonb not null default '[]'::jsonb,
  total numeric(12,2) not null default 0,
  envio_estado text,
  guia text,
  prueba boolean not null default false,
  venta_id uuid references ventas(id) on delete set null,
  alerta text,
  datos jsonb,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists urbby_pedidos_creado on urbby_pedidos (creado desc);
alter table urbby_pedidos enable row level security;
drop policy if exists urbby_pedidos_ver on urbby_pedidos;
create policy urbby_pedidos_ver on urbby_pedidos for select to authenticated using (es_admin());
grant select on urbby_pedidos to authenticated;

create table if not exists urbby_eventos (
  id text primary key,
  recibido timestamptz not null default now()
);
alter table urbby_eventos enable row level security;

-- ---------- cambios en productos → pendiente de enviar ----------
create or replace function _urbby_marcar(p uuid) returns void
language sql security definer set search_path = public as $$
  update urbby_productos set pendiente = true, ver = ver + 1 where producto_id = p;
$$;
revoke execute on function _urbby_marcar(uuid) from public, anon, authenticated;

create or replace function _urbby_trg_prod() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.nombre, new.descripcion, new.precio_venta, new.descuento_pct, new.stock, new.foto_url, new.categoria_id, new.activo)
       is not distinct from (old.nombre, old.descripcion, old.precio_venta, old.descuento_pct, old.stock, old.foto_url, old.categoria_id, old.activo) then
    return null;
  end if;
  perform _urbby_marcar(new.id);
  return null;
end $$;
drop trigger if exists urbby_prod on productos;
create trigger urbby_prod after update on productos for each row execute function _urbby_trg_prod();

create or replace function _urbby_trg_hijo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform _urbby_marcar(old.producto_id); end if;
  if tg_op in ('UPDATE','INSERT') then perform _urbby_marcar(new.producto_id); end if;
  return null;
end $$;
drop trigger if exists urbby_var on producto_variantes;
create trigger urbby_var after insert or update or delete on producto_variantes for each row execute function _urbby_trg_hijo();
drop trigger if exists urbby_img on producto_imagenes;
create trigger urbby_img after insert or update or delete on producto_imagenes for each row execute function _urbby_trg_hijo();

-- Producto borrado del sistema: se archiva en Urbby
create or replace function _urbby_trg_sin_prod() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.producto_id is null and old.producto_id is not null then
    new.publicar := false; new.pendiente := new.urbby_id is not null; new.ver := new.ver + 1;
  end if;
  return new;
end $$;
drop trigger if exists urbby_sin_prod on urbby_productos;
create trigger urbby_sin_prod before update on urbby_productos for each row execute function _urbby_trg_sin_prod();

-- ---------- la fila que se manda a Urbby (POST /public/catalog/products/bulk) ----------
create or replace function _urbby_fila(p_ext text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u urbby_productos%rowtype; c urbby_config%rowtype; pr productos%rowtype;
  v_cat text; v_cn text; t text; d text; f numeric; pre numeric; cmp numeric; fotos jsonb; firma text;
  nv integer; opts jsonb; vars jsonb; fila jsonb; v_pub boolean;
begin
  select * into u from urbby_productos where ext = p_ext;
  if not found then return null; end if;
  select * into c from urbby_config where id = 1;
  if u.producto_id is not null then select * into pr from productos where id = u.producto_id; end if;
  v_pub := u.publicar and u.producto_id is not null and pr.id is not null and pr.activo;

  if not v_pub then
    if u.urbby_id is null or u.ultimo is null then return jsonb_build_object('omitir', true); end if;
    return jsonb_build_object('fila', (u.ultimo - 'imageUrls') || jsonb_build_object('status', 'archived'), 'firma', u.fotos_firma);
  end if;

  select nombre into v_cn from categorias where id = pr.categoria_id;
  v_cat := coalesce(nullif(c.categorias->>(pr.categoria_id::text), ''), c.categoria_def::text);
  if v_cat is null then return jsonb_build_object('error', 'Elige la categoría de Urbby en Ajustes'); end if;

  t := initcap(lower(regexp_replace(trim(pr.nombre), '\s+', ' ', 'g')));
  if length(t) < 8 then t := t || ' · DAYMARSV'; end if;
  t := left(t, 120);
  d := regexp_replace(trim(coalesce(pr.descripcion, '')), '\s+', ' ', 'g');
  if length(d) < 20 then
    d := t || coalesce(' · ' || v_cn, '') || '. DAYMARSV, joyería y accesorios en El Salvador.';
  end if;
  d := left(d, 2000);

  f := 1 + coalesce(c.ajuste_pct, 0) / 100;
  pre := round(pr.precio_venta * (1 - coalesce(pr.descuento_pct, 0) / 100) * f, 2);
  cmp := case when coalesce(pr.descuento_pct, 0) > 0 then round(pr.precio_venta * f, 2) end;
  if pre is null or pre <= 0 then return jsonb_build_object('error', 'El producto no tiene precio'); end if;

  select coalesce(jsonb_agg(x.url order by x.o), '[]'::jsonb) into fotos from (
    select url, orden as o from producto_imagenes where producto_id = pr.id and url like 'https://%' order by orden limit 5) x;
  if jsonb_array_length(fotos) = 0 and pr.foto_url like 'https://%' then fotos := jsonb_build_array(pr.foto_url); end if;
  firma := md5(fotos::text);

  fila := jsonb_build_object('externalId', u.ext, 'title', t, 'description', d, 'categoryId', v_cat,
            'price', to_char(pre, 'FM999999990.00'),
            'compareAtPrice', case when cmp > pre then to_char(cmp, 'FM999999990.00') end,
            'status', case when jsonb_array_length(fotos) > 0 then 'published' else 'draft' end);

  select count(*) into nv from producto_variantes where producto_id = pr.id;
  if nv > 12 then return jsonb_build_object('error', 'Urbby acepta hasta 12 colores por producto (este tiene ' || nv || ')'); end if;
  if nv > 0 then
    select jsonb_build_array(jsonb_build_object('name', 'Color', 'values', jsonb_agg(left(trim(v.nombre), 60) order by v.orden, v.nombre))),
           jsonb_agg(jsonb_build_object('option1', left(trim(v.nombre), 60), 'sku', v.id::text,
                       'price', to_char(pre, 'FM999999990.00'),
                       'compareAtPrice', case when cmp > pre then to_char(cmp, 'FM999999990.00') end,
                       'stock', greatest(v.stock, 0)) order by v.orden, v.nombre)
      into opts, vars from producto_variantes v where v.producto_id = pr.id;
    fila := fila || jsonb_build_object('options', opts, 'variants', vars);
  else
    fila := fila || jsonb_build_object('stock', greatest(pr.stock, 0));
  end if;
  if u.urbby_id is null or u.fotos_firma is distinct from firma then
    fila := fila || jsonb_build_object('imageUrls', fotos);
  end if;
  return jsonb_build_object('fila', fila, 'firma', firma);
end $$;
revoke execute on function _urbby_fila(text) from public, anon, authenticated;

-- ---------- pedidos ----------
create or replace function _urbby_rango(e text) returns integer language sql immutable as $$
  select case e when 'nuevo' then 0 when 'preparando' then 1 when 'listo_recoleccion' then 2 when 'recogido' then 3 when 'cancelado' then 9 else -1 end
$$;

-- Devuelve el stock de una venta de Urbby (cancelada o regresada) y la anula
create or replace function _urbby_anular(p_venta uuid, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
declare it record; v_stock integer;
begin
  perform 1 from ventas where id = p_venta and estado = 'pendiente' for update;
  if not found then return; end if;
  for it in select producto_id, cantidad from venta_items where venta_id = p_venta and producto_id is not null loop
    update productos set stock = stock + it.cantidad where id = it.producto_id returning stock into v_stock;
    if not found then continue; end if;
    insert into movimientos_stock (producto_id, tipo, cantidad, stock_resultante, nota, venta_id, usuario_id)
      values (it.producto_id, 'devolucion', it.cantidad, v_stock, p_nota, p_venta, null);
  end loop;
  update facturas set estado = 'anulada' where p_venta = any(venta_ids) and estado = 'emitida';
  update ventas set estado = 'anulada', anulada_en = now() where id = p_venta;  -- el color regresa con venta_anulada_variante
end $$;
revoke execute on function _urbby_anular(uuid, text) from public, anon, authenticated;

-- Crea la venta «contra entrega» de un pedido de Urbby y baja el stock
create or replace function _urbby_venta(p_ped uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pe urbby_pedidos%rowtype; v_id uuid; it jsonb; q integer; pr productos%rowtype; vr producto_variantes%rowtype;
  v_pid uuid; v_var uuid; v_precio numeric; v_sub numeric := 0; v_cost numeric := 0; v_tot numeric; q2 integer;
  v_nom text; v_cb text; v_al text := null; v_stock integer;
begin
  select * into pe from urbby_pedidos where id = p_ped for update;
  if not found or pe.venta_id is not null or pe.prueba then return pe.venta_id; end if;

  insert into ventas (usuario_id, metodo_pago, tipo, estado, cliente_nombre, empresa_envio)
  values (null, 'Transferencia', 'cod', 'pendiente', left('Urbby · ' || coalesce(nullif(pe.cliente, ''), 'Cliente'), 120), 'Urbby')
  returning id into v_id;

  for it in select value from jsonb_array_elements(pe.items) loop
    q := coalesce((it->>'quantity')::integer, 0);
    if q <= 0 then continue; end if;
    v_precio := coalesce(nullif(it->>'unitPrice', '')::numeric, 0);
    v_pid := null; v_var := null; pr := null; vr := null;
    if (it->>'productExternalId') ~* '^[0-9a-f-]{36}$' then v_pid := (it->>'productExternalId')::uuid; end if;
    if (it->>'sku') ~* '^[0-9a-f-]{36}$' then
      select * into vr from producto_variantes where id = (it->>'sku')::uuid;
      if found then v_var := vr.id; v_pid := coalesce(v_pid, vr.producto_id); end if;
    end if;
    if v_pid is not null then select * into pr from productos where id = v_pid for update; end if;

    if pr.id is null then
      insert into venta_items (venta_id, producto_id, cantidad, precio_unit, costo_unit, nombre, codigo, categoria, precio_original, es_libre)
      values (v_id, null, q, round(v_precio, 2), 0, left(coalesce(it->>'title', 'Producto de Urbby'), 200),
              'URBBY_' || substr(gen_random_uuid()::text, 1, 8), 'Urbby', round(v_precio, 2), true);
      v_al := coalesce(v_al || ' · ', '') || coalesce(it->>'title', 'Un producto') || ' no está en el inventario';
    else
      q2 := least(q, greatest(pr.stock, 0));
      if q2 < q then v_al := coalesce(v_al || ' · ', '') || 'Faltó stock de ' || pr.nombre || ' (había ' || greatest(pr.stock, 0) || ')'; end if;
      if v_var is not null and vr.stock < q then
        v_al := coalesce(v_al || ' · ', '') || 'Faltó stock del color ' || vr.nombre;
        v_var := null;
      end if;
      v_nom := pr.nombre || case when v_var is not null then ' – ' || vr.nombre else '' end;
      v_cb := case when v_var is not null then coalesce(nullif(vr.codigo_barras, ''), pr.codigo_barras) else pr.codigo_barras end;
      if q2 > 0 then
        update productos set stock = stock - q2 where id = pr.id returning stock into v_stock;
        insert into movimientos_stock (producto_id, tipo, cantidad, stock_resultante, nota, venta_id, usuario_id)
          values (pr.id, 'venta', -q2, v_stock, 'Venta en Urbby · pedido ' || coalesce(pe.numero, ''), v_id, null);
      end if;
      insert into venta_items (venta_id, producto_id, variante_id, cantidad, precio_unit, costo_unit, nombre, codigo, codigo_barras, precio_original, descuento_pct)
      values (v_id, pr.id, v_var, q2, round(v_precio, 2), pr.precio_costo, v_nom, pr.codigo, v_cb, pr.precio_venta, coalesce(pr.descuento_pct, 0));
      if q2 < q then
        insert into venta_items (venta_id, producto_id, cantidad, precio_unit, costo_unit, nombre, codigo, categoria, precio_original, es_libre)
        values (v_id, null, q - q2, round(v_precio, 2), 0, v_nom || ' (sin stock)', 'URBBY_' || substr(gen_random_uuid()::text, 1, 8), 'Urbby', round(v_precio, 2), true);
      end if;
      v_cost := v_cost + q2 * pr.precio_costo;
    end if;
    v_sub := v_sub + round(v_precio * q, 2);
  end loop;
  delete from venta_items where venta_id = v_id and cantidad = 0;

  v_tot := coalesce(nullif(pe.total, 0), v_sub);
  update ventas set subtotal = v_sub, total = v_tot, costo_total = v_cost, ganancia_neta = v_tot - v_cost where id = v_id;
  update urbby_pedidos set venta_id = v_id, alerta = v_al where id = p_ped;
  return v_id;
end $$;
revoke execute on function _urbby_venta(uuid) from public, anon, authenticated;

-- Guarda o actualiza un pedido con el objeto Pedido de Urbby
create or replace function _urbby_pedido(o jsonb, p_envio text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; pe urbby_pedidos%rowtype; nuevo boolean; v_est text; v_env text; v_prueba boolean;
begin
  if o is null or jsonb_typeof(o) <> 'object' or coalesce(o->>'id', '') !~* '^[0-9a-f-]{36}$' then return; end if;
  v_id := (o->>'id')::uuid;
  v_est := coalesce(o->>'status', 'nuevo');
  v_env := coalesce(p_envio, o#>>'{shipment,status}');
  v_prueba := coalesce((o->>'sandbox')::boolean, false) or coalesce(o->>'orderNumber', '') like 'SBX-%';
  select * into pe from urbby_pedidos where id = v_id for update;
  nuevo := not found;
  if nuevo then
    insert into urbby_pedidos (id, numero, estado, pago, cliente, departamento, items, total, envio_estado, guia, prueba, datos)
    values (v_id, o->>'orderNumber', v_est, o->>'paymentMethod', left(o#>>'{shippingAddress,fullName}', 120),
            left(o#>>'{shippingAddress,department}', 60), coalesce(o->'items', '[]'::jsonb),
            coalesce(nullif(o->>'itemsTotal', '')::numeric, 0), v_env,
            coalesce(o->>'carrierTrackingCode', o#>>'{shipment,trackingCode}'), v_prueba, o);
  else
    update urbby_pedidos set
      estado = case when _urbby_rango(estado) in (3, 9) or _urbby_rango(v_est) < _urbby_rango(estado) then estado else v_est end,
      items = coalesce(o->'items', items),
      total = coalesce(nullif(o->>'itemsTotal', '')::numeric, total),
      envio_estado = coalesce(v_env, envio_estado),
      guia = coalesce(o->>'carrierTrackingCode', o#>>'{shipment,trackingCode}', guia),
      datos = o, actualizado = now()
    where id = v_id;
  end if;
  select * into pe from urbby_pedidos where id = v_id;
  if pe.prueba then return; end if;
  if pe.venta_id is null and pe.estado <> 'cancelado' and jsonb_array_length(coalesce(pe.items, '[]'::jsonb)) > 0 then perform _urbby_venta(v_id); select * into pe from urbby_pedidos where id = v_id; end if;
  if pe.venta_id is null then return; end if;
  if pe.estado = 'cancelado' or pe.envio_estado in ('returned', 'cancelled') then
    perform _urbby_anular(pe.venta_id, case when pe.estado = 'cancelado' then 'Pedido de Urbby cancelado' else 'Pedido de Urbby devuelto' end);
  elsif pe.envio_estado = 'delivered' then
    update ventas set estado = 'completada', completada_en = coalesce(completada_en, now()), entregado_en = coalesce(entregado_en, now())
     where id = pe.venta_id and estado = 'pendiente';
  end if;
end $$;
revoke execute on function _urbby_pedido(jsonb, text) from public, anon, authenticated;

-- Aviso al teléfono del administrador cuando entra un pedido de Urbby
create or replace function _urbby_aviso() returns trigger
language plpgsql security definer set search_path = public, extensions, net as $$
declare subs jsonb; n integer;
begin
  begin
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb) into subs
      from push_suscripciones s join profiles p on p.id = s.user_id and p.rol = 'admin' and coalesce(p.activo, true);
    if jsonb_array_length(subs) > 0 then
      n := coalesce(jsonb_array_length(new.items), 0);
      perform net.http_post(
        url := 'https://daymar-push.daymarsv.workers.dev/enviar',
        body := jsonb_build_object('titulo', case when new.prueba then 'Pedido de PRUEBA en Urbby' else 'Nuevo pedido en Urbby' end,
                  'cuerpo', coalesce(nullif(new.cliente, ''), 'Cliente') || ' · ' || n || (case when n = 1 then ' producto' else ' productos' end) || ' · $' || to_char(new.total, 'FM999990.00'),
                  'url', 'almacenamiento.html#urb', 'subs', subs),
        headers := jsonb_build_object('Content-Type', 'application/json'),
        timeout_milliseconds := 10000);
    end if;
  exception when others then
    begin insert into aviso_errores (detalle) values ('Urbby: ' || left(sqlerrm, 280)); exception when others then null; end;
  end;
  return null;
end $$;
drop trigger if exists urbby_aviso on urbby_pedidos;
create trigger urbby_aviso after insert on urbby_pedidos for each row execute function _urbby_aviso();

-- ---------- entrada del Worker ----------
create or replace function urbby_w(p_clave text, p_accion text, p_datos jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  c urbby_config%rowtype; r record; x jsonb; f jsonb; filas jsonb := '[]'::jsonb; malos jsonb := '[]'::jsonb; n integer := 0;
  u urbby_productos%rowtype;
begin
  select * into c from urbby_config where id = 1;
  if c.clave_hash is null or p_clave is null or encode(digest(p_clave, 'sha256'), 'hex') <> c.clave_hash then
    raise exception 'Clave inválida';
  end if;

  if p_accion = 'evento' then
    -- p_datos = cuerpo del aviso de Urbby (ya verificado con su firma por el Worker)
    if coalesce(p_datos->>'eventId', '') <> '' then
      insert into urbby_eventos (id) values (left(p_datos->>'eventId', 200)) on conflict do nothing;
      if not found then return jsonb_build_object('ok', true, 'repetido', true); end if;
    end if;
    if p_datos->>'event' in ('order_created', 'order_status_changed', 'order_sync') then
      perform _urbby_pedido(p_datos->'order');
    elsif p_datos->>'event' = 'shipment_status_changed' then
      perform _urbby_pedido(p_datos->'order', coalesce(p_datos->>'status', p_datos->>'to', p_datos#>>'{shipment,status}'));
    elsif p_datos->>'event' = 'address_change_status_changed' and coalesce(p_datos->>'fulfillmentId', '') ~* '^[0-9a-f-]{36}$' then
      update urbby_pedidos set datos = coalesce(datos, '{}'::jsonb) || jsonb_build_object('cambio_direccion', p_datos), actualizado = now()
       where id = (p_datos->>'fulfillmentId')::uuid;
    end if;
    delete from urbby_eventos where recibido < now() - interval '30 days';
    return jsonb_build_object('ok', true);

  elsif p_accion = 'pendientes' then
    if not c.activo then return jsonb_build_object('activo', false, 'filas', '[]'::jsonb); end if;
    for r in select ext, ver from urbby_productos where pendiente order by enviado_en nulls first limit greatest(1, least(coalesce((p_datos->>'limite')::integer, 25), 100)) loop
      x := _urbby_fila(r.ext);
      if x ? 'omitir' then
        update urbby_productos set pendiente = false, estado = case when urbby_id is null then 'borrador' else 'archivado' end where ext = r.ext and ver = r.ver;
      elsif x ? 'error' then
        update urbby_productos set pendiente = false, estado = 'error', error = x->>'error', enviado_en = now() where ext = r.ext and ver = r.ver;
      else
        filas := filas || jsonb_build_object('ext', r.ext, 'ver', r.ver, 'firma', x->>'firma', 'fila', x->'fila');
      end if;
    end loop;
    return jsonb_build_object('activo', true, 'filas', filas);

  elsif p_accion = 'resultado' then
    -- p_datos.res = [{ext, ver, firma, status, productId, variants, code, message, fila}]
    for x in select value from jsonb_array_elements(coalesce(p_datos->'res', '[]'::jsonb)) loop
      if x->>'status' in ('created', 'updated') then
        update urbby_productos set
          urbby_id = coalesce(nullif(x->>'productId', '')::uuid, urbby_id), variantes = coalesce(x->'variants', variantes),
          fotos_firma = case when x->'fila' ? 'imageUrls' then x->>'firma' else fotos_firma end,
          ultimo = coalesce(x->'fila', ultimo),
          estado = case x#>>'{fila,status}' when 'archived' then 'archivado' when 'draft' then 'borrador' else 'ok' end,
          error = null, enviado_en = now(),
          pendiente = case when ver = (x->>'ver')::integer then false else pendiente end
        where ext = x->>'ext';
      else
        update urbby_productos set estado = 'error', enviado_en = now(),
          error = left(coalesce(x->>'code', '') || case when coalesce(x->>'message', '') <> '' then ': ' || (x->>'message') else '' end, 400),
          pendiente = case when x->>'code' = 'STOCK_CHANGED' then true when ver = (x->>'ver')::integer then false else pendiente end
        where ext = x->>'ext';
      end if;
      n := n + 1;
    end loop;
    update urbby_config set info = info || jsonb_build_object('sync_en', now(), 'sync_n', n, 'error', null) where id = 1;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_accion = 'info' then
    update urbby_config set info = info || coalesce(p_datos, '{}'::jsonb) || jsonb_build_object('info_en', now()) where id = 1;
    return jsonb_build_object('ok', true);

  elsif p_accion = 'conocidos' then
    -- cuáles de estos pedidos ya están guardados (para el respaldo de pedidos nuevos)
    select coalesce(jsonb_agg(id::text), '[]'::jsonb) into x from urbby_pedidos
      where id::text in (select jsonb_array_elements_text(coalesce(p_datos->'ids', '[]'::jsonb)));
    return jsonb_build_object('ids', x);
  end if;
  raise exception 'Acción desconocida';
end $$;
revoke execute on function urbby_w(text, text, jsonb) from public;
grant execute on function urbby_w(text, text, jsonb) to anon, authenticated;

-- ---------- para la pantalla (administradores) ----------
create or replace function urbby_publicar(p_ids uuid[], p_on boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not es_admin() then raise exception 'Solo un administrador puede publicar en Urbby'; end if;
  insert into urbby_productos (ext, producto_id, publicar, pendiente)
    select p.id::text, p.id, p_on, true from productos p where p.id = any(p_ids)
  on conflict (ext) do update set publicar = excluded.publicar, producto_id = excluded.producto_id, pendiente = true, ver = urbby_productos.ver + 1;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function urbby_publicar(uuid[], boolean) from public, anon;
grant execute on function urbby_publicar(uuid[], boolean) to authenticated;

create or replace function urbby_guardar(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c urbby_config%rowtype;
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar Urbby'; end if;
  select * into c from urbby_config where id = 1 for update;
  update urbby_config set
    activo = coalesce((p->>'activo')::boolean, activo),
    categoria_def = case when p ? 'categoria_def' then nullif(p->>'categoria_def', '')::uuid else categoria_def end,
    categorias = case when p ? 'categorias' and jsonb_typeof(p->'categorias') = 'object' then p->'categorias' else categorias end,
    ajuste_pct = coalesce(nullif(p->>'ajuste_pct', '')::numeric, ajuste_pct),
    actualizado = now()
  where id = 1;
  -- si cambió la categoría o el precio, se vuelven a mandar todos
  if (p ? 'categoria_def' and nullif(p->>'categoria_def', '')::uuid is distinct from c.categoria_def)
     or (p ? 'categorias' and p->'categorias' is distinct from c.categorias)
     or (p ? 'ajuste_pct' and nullif(p->>'ajuste_pct', '')::numeric is distinct from c.ajuste_pct)
     or (coalesce((p->>'activo')::boolean, false) and not c.activo) then
    update urbby_productos set pendiente = true, ver = ver + 1 where publicar or urbby_id is not null;
  end if;
end $$;
revoke execute on function urbby_guardar(jsonb) from public, anon;
grant execute on function urbby_guardar(jsonb) to authenticated;

create or replace function urbby_reintentar() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not es_admin() then raise exception 'Sin permiso'; end if;
  update urbby_productos set pendiente = true, ver = ver + 1 where estado = 'error';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function urbby_reintentar() from public, anon;
grant execute on function urbby_reintentar() to authenticated;

-- Clave del Worker «daymar-urbby» (solo su sha256; la clave vive como secreto en Cloudflare)
update urbby_config set clave_hash = '7c93fe0b6624fc5d55503b097682acc716a5e9e81c3a5e8d95de0ae078a49b82' where id = 1;
