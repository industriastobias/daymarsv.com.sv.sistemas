-- 142 · El seguimiento se actualiza solo con Boxful (pedido del dueño 30 dic 2026).
--  · El Worker «daymar-envios» revisa cada 30 min las guías reales activas y guarda su estado (envios_w; la clave vive como
--    secreto ENVIOS_DB_CLAVE del Worker y aquí solo se guarda su sha256).
--  · Cuando la guía pasa a Recolectado / En ruta / En locker, el pedido queda «En camino» en Pendientes y en la tienda.
--  · Cuando Boxful la entrega, la tienda muestra «Entregado» (o «Entregado · pago pendiente» si falta pagar).
--    En el sistema la venta no se completa sola: el dinero se confirma como siempre.
create table if not exists envios_config (id int primary key default 1 check (id = 1), clave_hash text);
alter table envios_config enable row level security;
insert into envios_config (id, clave_hash) values (1, '945d585d9189b776ac02bd0d5ba6988a63242b3a95ffbce749556bd09669383f') on conflict (id) do update set clave_hash = excluded.clave_hash;

create or replace function envios_w(p_clave text, p_accion text, p_datos jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c envios_config%rowtype; n int;
begin
  select * into c from envios_config where id = 1;
  if c.clave_hash is null or p_clave is null or encode(digest(p_clave, 'sha256'), 'hex') <> c.clave_hash then
    raise exception 'Clave inválida';
  end if;
  if p_accion = 'activas' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'guia', e.guia, 'codigo', e.estado_codigo) order by e.created_at desc)
      from (select * from envios e where e.entorno = 'real' and coalesce(e.guia,'') ~ '^[A-Za-z0-9_-]{1,64}$'
              and coalesce(e.estado_codigo,-1) not in (4,5,7,9) and e.created_at > now() - interval '60 days'
              and not coalesce((e.datos->>'sin_numero')::boolean, false)
              and (e.shipment_id is null or e.guia <> e.shipment_id)
            order by e.created_at desc limit 120) e), '[]'::jsonb);
  elsif p_accion = 'estado' then
    update envios set estado = left(coalesce(nullif(p_datos->>'estado',''), estado), 80), estado_codigo = (p_datos->>'codigo')::int, actualizado_en = now()
     where id = (p_datos->>'id')::uuid and entorno = 'real' and coalesce(estado_codigo,-1) <> 5
       and coalesce(estado_codigo,-1) <> (p_datos->>'codigo')::int;
    get diagnostics n = row_count;
    return jsonb_build_object('cambio', n > 0);
  end if;
  raise exception 'Acción no válida';
end $$;
revoke execute on function envios_w(text, text, jsonb) from public, authenticated;
grant execute on function envios_w(text, text, jsonb) to anon;

-- Estado de la guía activa más reciente del pedido (null si no hay)
create or replace function _envio_paso(p_venta uuid) returns int
language sql stable security definer set search_path = public as $$
  select e.estado_codigo from envios e where p_venta is not null and e.venta_id = p_venta and e.entorno = 'real' and coalesce(e.estado_codigo,-1) <> 5
   order by e.created_at desc limit 1
$$;
revoke execute on function _envio_paso(uuid) from public, anon, authenticated;

-- Al recolectarse la guía, el pedido pasa solo a «En camino» (Pendientes y tienda)
create or replace function trg_envio_en_camino() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.venta_id is not null and new.entorno = 'real' and new.estado_codigo in (2,3,11)
     and (tg_op = 'INSERT' or coalesce(old.estado_codigo,-1) is distinct from new.estado_codigo) then
    update ventas set seguimiento = 'envio', seguimiento_en = now()
     where id = new.venta_id and estado = 'pendiente' and coalesce(seguimiento,'') not in ('envio','entregado_pago');
    update pedidos_linea set seguimiento = 'envio', seguimiento_en = now()
     where venta_id = new.venta_id and seguimiento is not null and seguimiento <> 'envio';
  end if;
  return null;
end $$;
drop trigger if exists envio_en_camino on envios;
create trigger envio_en_camino after insert or update of estado_codigo on envios for each row execute function trg_envio_en_camino();

-- La tienda también recibe el estado de la guía
create or replace function _envio_publico(p_venta uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_venta is null then null else coalesce(
    (select jsonb_build_object('envia', jsonb_strip_nulls(jsonb_build_object('empresa', nullif(e.courier,''), 'guia', e.guia, 'rastreo', nullif(e.tracking_url,''), 'estado', nullif(e.estado,''),
              'logo', coalesce(case when coalesce(e.datos->>'logo','') ~* '^https://' then e.datos->>'logo' end,
                (select x.datos->>'logo' from envios x where lower(coalesce(x.courier,'')) = lower(coalesce(e.courier,'')) and coalesce(x.courier,'') <> ''
                    and coalesce(x.datos->>'logo','') ~* '^https://' order by x.created_at desc limit 1)))))
       from envios e where e.venta_id = p_venta and e.entorno = 'real' and coalesce(e.estado_codigo,-1) <> 5
       order by e.created_at desc limit 1),
    (select jsonb_build_object('envia', jsonb_build_object('empresa', v.empresa_envio))
       from ventas v where v.id = p_venta and coalesce(v.empresa_envio,'') <> '')) end
$$;

create or replace function tienda_pedido_estado(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p pedidos_linea%rowtype; v ventas%rowtype; v_c text; v_est text; v_vest text; v_vseg text; v_vtipo text; v_vab numeric; v_vpen numeric; v_it jsonb;
  rs reservas%rowtype; v_env jsonb; v_g int;
begin
  v_c := upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_c) not in (8, 10) then return null; end if;
  select * into p from pedidos_linea where replace(codigo,'-','') = v_c;
  if found then
    if p.venta_id is not null then select estado, seguimiento, tipo, abonado, pendiente_monto into v_vest, v_vseg, v_vtipo, v_vab, v_vpen from ventas where id = p.venta_id; end if;
    if p.preventa and p.estado = 'aceptado' then select * into rs from reservas where pedido_linea_id = p.id order by created_at desc limit 1; end if;
    v_est := case
      when p.estado = 'nuevo' then 'recibido'
      when p.estado = 'aceptado' and rs.id is not null and rs.cancelada_en is not null and p.venta_id is null then 'cancelado'
      when p.estado = 'aceptado' and rs.id is not null and rs.entregada_en is null and rs.cancelada_en is null then 'preventa'
      when p.estado = 'aceptado' and rs.id is not null and p.venta_id is null and rs.entregada_en is not null then 'entregado'
      when p.estado = 'aceptado' and v_vest = 'completada' then 'entregado'
      when p.estado = 'aceptado' and v_vest = 'anulada' then 'cancelado'
      when p.estado = 'aceptado' and coalesce(p.seguimiento, v_vseg) is not null then coalesce(p.seguimiento, v_vseg)
      when p.estado = 'aceptado' and v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then 'pago_pendiente'
      when p.estado = 'aceptado' then 'aceptado'
      when coalesce(p.nota,'') like '%Vencido autom%' then 'vencido'
      else 'rechazado' end;
    select coalesce(jsonb_agg(jsonb_build_object('nombre', i->>'nombre', 'cantidad', (i->>'cantidad')::int, 'precio', (i->>'precio')::numeric)), '[]'::jsonb)
      into v_it from jsonb_array_elements(p.items) i;
    v_env := _envio_publico(p.venta_id);
    -- la guía de Boxful manda: recolectada / en ruta = En camino; entregada = Entregado
    v_g := _envio_paso(p.venta_id);
    if v_g = 4 and v_est in ('aceptado','preparacion','listo','envio','pago_pendiente') then v_est := case when v_vtipo = 'cobro_pendiente' and v_vest = 'pendiente' then 'entregado_pago' else 'entregado' end;
    elsif v_g in (2,3,11) and v_est in ('aceptado','preparacion','listo') then v_est := 'envio'; end if;
    return coalesce(v_env, '{}'::jsonb) || jsonb_build_object('codigo', p.codigo, 'estado', v_est, 'creado', p.created_at, 'actualizado', coalesce(p.seguimiento_en, p.atendido_en),
      'items', v_it, 'envio', p.envio, 'total', p.total,
      'saldo', case when v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then coalesce(v_vpen, 0)
                    when v_est = 'preventa' then greatest(rs.precio_total - rs.monto_pagado, 0) end,
      'abonado', case when v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then coalesce(v_vab, 0)
                      when v_est = 'preventa' then rs.monto_pagado end,
      'llega', case when v_est = 'preventa' then (select max(pp.preventa_llega) from productos pp
                     where pp.id in (select (x->>'producto_id')::uuid from jsonb_array_elements(coalesce(rs.items,'[]'::jsonb)) x)) end);
  end if;
  select * into v from ventas where replace(codigo,'-','') = v_c;
  if not found then return null; end if;
  v_est := case
    when v.estado = 'anulada' then 'cancelado'
    when v.estado = 'completada' then 'entregado'
    when v.seguimiento is not null then v.seguimiento
    when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then 'pago_pendiente'
    else 'aceptado' end;
  select coalesce(jsonb_agg(jsonb_build_object('nombre', vi.nombre, 'cantidad', vi.cantidad, 'precio', vi.precio_unit)), '[]'::jsonb)
    into v_it from venta_items vi where vi.venta_id = v.id;
  v_env := _envio_publico(v.id);
  v_g := _envio_paso(v.id);
  if v_g = 4 and v_est in ('aceptado','preparacion','listo','envio','pago_pendiente') then v_est := case when v.tipo = 'cobro_pendiente' and v.estado = 'pendiente' then 'entregado_pago' else 'entregado' end;
  elsif v_g in (2,3,11) and v_est in ('aceptado','preparacion','listo') then v_est := 'envio'; end if;
  return coalesce(v_env, '{}'::jsonb) || jsonb_build_object('codigo', v.codigo, 'estado', v_est, 'creado', v.created_at, 'actualizado', v.seguimiento_en,
    'items', v_it, 'envio', greatest(round(coalesce(v.total,0) - coalesce(v.subtotal,0), 2), 0), 'total', v.total,
    'saldo', case when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then coalesce(v.pendiente_monto, 0) end,
    'abonado', case when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then coalesce(v.abonado, 0) end);
end $$;
