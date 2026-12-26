-- 105 · Pedidos del dueño (26 dic 2026):
--  1) Abonos en pendientes de cobro: el cliente va pagando poco a poco (tabla venta_abonos, RPC abonar_venta).
--     Al llegar el saldo a $0 la venta se completa sola. Los abonos en efectivo entran a la caja.
--  2) Pedidos en línea: cambiar un producto que no hay por otro (RPC cambiar_producto_pedido_linea).
--  3) Clientes varios: cliente general para ventas a personas que no están registradas.
--  4) Ya no se importa del sistema anterior: se borra importar_pendientes_cobro.

-- ========== 1) ABONOS EN PENDIENTES DE COBRO ==========
create table if not exists venta_abonos (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references ventas(id) on delete cascade,
  monto numeric(12,2) not null check (monto > 0),
  metodo text not null default 'Efectivo' check (metodo in ('Efectivo','Transferencia','Tarjeta')),
  nota text,
  usuario_id uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists venta_abonos_venta_idx on venta_abonos (venta_id, created_at);
create index if not exists venta_abonos_fecha_idx on venta_abonos (created_at);
alter table venta_abonos enable row level security;
drop policy if exists ver_venta_abonos on venta_abonos;
create policy ver_venta_abonos on venta_abonos for select to authenticated using (es_usuario_activo());

create or replace function abonar_venta(p_venta uuid, p_monto numeric, p_metodo text default 'Efectivo', p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_m numeric; v_pend numeric; v_met text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into v from ventas where id = p_venta for update;
  if not found then raise exception 'La venta no existe'; end if;
  if v.tipo <> 'cobro_pendiente' or v.estado <> 'pendiente' then raise exception 'Solo se puede abonar a un pendiente de cobro que no esté pagado'; end if;
  v_m := round(coalesce(p_monto, 0), 2);
  v_pend := round(coalesce(v.pendiente_monto, 0), 2);
  if v_m <= 0 then raise exception 'El abono debe ser mayor que cero'; end if;
  if v_m > v_pend then raise exception 'El abono no puede pasar del saldo pendiente (%)', v_pend; end if;
  v_met := case when p_metodo in ('Transferencia','Tarjeta') then p_metodo else 'Efectivo' end;
  insert into venta_abonos (venta_id, monto, metodo, nota, usuario_id)
  values (p_venta, v_m, v_met, left(nullif(trim(coalesce(p_nota,'')),''), 200), auth.uid());
  if v_pend - v_m <= 0 then
    update ventas set abonado = subtotal, pendiente_monto = 0, estado = 'completada', completada_en = now() where id = p_venta;
  else
    update ventas set abonado = coalesce(abonado,0) + v_m, pendiente_monto = v_pend - v_m where id = p_venta;
  end if;
  return jsonb_build_object('abonado', v_m, 'pendiente', greatest(v_pend - v_m, 0), 'pagado', v_pend - v_m <= 0);
end $$;
revoke all on function abonar_venta(uuid, numeric, text, text) from public, anon;
grant execute on function abonar_venta(uuid, numeric, text, text) to authenticated;

-- Caja: los abonos en efectivo (de reservas y de pendientes de cobro) suman al efectivo del día
create or replace function caja_efectivo_dia(p_fecha date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ventas', coalesce((select sum(total) from ventas where estado = 'completada'
        and (created_at at time zone 'America/El_Salvador')::date = p_fecha
        and tipo not in ('entrega_pendiente','cod','cobro_pendiente')
        and coalesce(metodo_pago,'Efectivo') not in ('Transferencia','Tarjeta')), 0),
    'devoluciones', coalesce((select sum(diferencia) from devoluciones where fecha = p_fecha and metodo = 'Efectivo'), 0),
    'abonos', coalesce((select sum(monto) from reserva_abonos where metodo = 'Efectivo'
        and (created_at at time zone 'America/El_Salvador')::date = p_fecha), 0)
      + coalesce((select sum(monto) from venta_abonos where metodo = 'Efectivo'
        and (created_at at time zone 'America/El_Salvador')::date = p_fecha), 0))
$$;
revoke all on function caja_efectivo_dia(date) from public, anon;

create or replace function cerrar_caja(p_fecha date, p_contado numeric default null, p_nota text default null, p_hasta date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid(); v_res jsonb; v_n int; v_tot numeric; v_cost numeric; v_anu int; v_esp numeric;
  v_dn int; v_dt numeric; v_dc numeric; v_defe numeric; v_h date := coalesce(p_hasta, p_fecha);
  v_ap caja_aperturas%rowtype; v_tiene_ap boolean := false; v_ab numeric := 0; v_ent numeric := 0; v_sal numeric := 0;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_fecha is null then raise exception 'Falta la fecha'; end if;
  if v_h < p_fecha then raise exception 'La fecha final no puede ser anterior a la inicial'; end if;
  if v_h - p_fecha > 366 then raise exception 'El periodo no puede superar un año'; end if;
  if p_contado is not null and p_contado < 0 then raise exception 'El efectivo contado no puede ser negativo'; end if;
  with v as (
    select case when tipo = 'entrega_pendiente' then 'ent' when tipo = 'cod' then 'cod' when tipo = 'cobro_pendiente' then 'cob'
                when metodo_pago = 'Transferencia' then 'tr' when metodo_pago = 'Tarjeta' then 'tj' else 'ef' end as k, total, costo_total
    from ventas where estado = 'completada' and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h),
  g as (select k, sum(total) t, count(*) n from v group by k)
  select jsonb_object_agg(k, jsonb_build_object('total', t, 'n', n)), coalesce(sum(n),0), coalesce(sum(t),0)
    into v_res, v_n, v_tot from g;
  select coalesce(sum(costo_total),0) into v_cost from ventas where estado = 'completada' and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h;
  select count(*) into v_anu from ventas where estado = 'anulada' and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h;
  select count(*), coalesce(sum(monto_nuevo - monto_devuelto),0), coalesce(sum(costo_nuevo - costo_recuperado),0),
         coalesce(sum(case when metodo = 'Efectivo' then diferencia else 0 end),0)
    into v_dn, v_dt, v_dc, v_defe from devoluciones where fecha between p_fecha and v_h;
  v_res := coalesce(v_res,'{}'::jsonb);
  if v_dn > 0 then v_res := v_res || jsonb_build_object('dev', jsonb_build_object('total', v_dt, 'n', v_dn)); end if;
  v_esp := coalesce((v_res->'ef'->>'total')::numeric, 0) + v_defe;

  select * into v_ap from caja_aperturas where cerrada_en is null and fecha between p_fecha and v_h order by created_at desc limit 1;
  if found then
    v_tiene_ap := true;
    select coalesce(sum(monto),0) into v_ab from reserva_abonos where metodo = 'Efectivo'
      and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h;
    v_ab := v_ab + coalesce((select sum(monto) from venta_abonos where metodo = 'Efectivo'
      and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h), 0);
    select coalesce(sum(monto) filter (where tipo = 'entrada'), 0), coalesce(sum(monto) filter (where tipo = 'salida'), 0)
      into v_ent, v_sal from caja_movimientos where apertura_id = v_ap.id;
    v_esp := v_esp + v_ap.fondo + v_ab + v_ent - v_sal;
    v_res := v_res || jsonb_build_object('caja', jsonb_build_object('fondo', v_ap.fondo, 'abonos', v_ab, 'entradas', v_ent, 'salidas', v_sal,
      'abierta_en', v_ap.created_at, 'apertura_id', v_ap.id));
  end if;

  insert into cierres_caja (id, fecha, fecha_hasta, resumen, n_ventas, total_ventas, costo_total, n_anuladas, esperado_efectivo, efectivo_contado, diferencia, nota, creado_por)
  values (v_id, p_fecha, case when v_h = p_fecha then null else v_h end, v_res, v_n, v_tot + v_dt, v_cost + v_dc, v_anu, v_esp, p_contado, case when p_contado is null then null else p_contado - v_esp end, nullif(trim(p_nota),''), auth.uid());
  if v_tiene_ap then update caja_aperturas set cerrada_en = now(), cierre_id = v_id where id = v_ap.id; end if;
  return v_id;
end $$;

-- ========== 2) CAMBIAR UN PRODUCTO EN UN PEDIDO EN LÍNEA ==========
-- p_codigo_ant: código de la línea que se cambia; p_item: {codigo, nombre, precio, cantidad}
create or replace function cambiar_producto_pedido_linea(p_id uuid, p_codigo_ant text, p_item jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p pedidos_linea%rowtype; v_items jsonb := '[]'::jsonb; it jsonb; v_hecho boolean := false; v_cant int; v_precio numeric; v_sub numeric := 0;
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar productos del pedido'; end if;
  select * into p from pedidos_linea where id = p_id for update;
  if not found or p.estado <> 'nuevo' then raise exception 'Solo se pueden cambiar productos de pedidos por atender'; end if;
  if coalesce(nullif(trim(p_item->>'codigo'),''),'') = '' then raise exception 'Elige el producto nuevo'; end if;
  v_cant := coalesce((p_item->>'cantidad')::int, 0);
  if v_cant < 1 or v_cant > 99 then raise exception 'Cantidad inválida'; end if;
  v_precio := round(coalesce((p_item->>'precio')::numeric, -1), 2);
  if v_precio < 0 or v_precio > 100000 then raise exception 'Precio inválido'; end if;
  for it in select value from jsonb_array_elements(coalesce(p.items,'[]'::jsonb)) loop
    if not v_hecho and it->>'codigo' = p_codigo_ant then
      it := jsonb_build_object('codigo', trim(p_item->>'codigo'), 'nombre', left(coalesce(p_item->>'nombre',''),200),
              'precio', v_precio, 'cantidad', v_cant,
              'cambio_de', coalesce(it->>'cambio_de', it->>'nombre', it->>'codigo'));
      v_hecho := true;
    end if;
    v_items := v_items || jsonb_build_array(it);
    v_sub := v_sub + round(coalesce((it->>'precio')::numeric,0) * coalesce((it->>'cantidad')::int,0), 2);
  end loop;
  if not v_hecho then raise exception 'No encontré ese producto en el pedido'; end if;
  update pedidos_linea set items = v_items, total = v_sub + coalesce(envio,0) where id = p_id;
  return jsonb_build_object('total', v_sub + coalesce(p.envio,0));
end $$;
revoke all on function cambiar_producto_pedido_linea(uuid, text, jsonb) from public, anon;
grant execute on function cambiar_producto_pedido_linea(uuid, text, jsonb) to authenticated;

-- ========== 3) CLIENTES VARIOS ==========
alter table clientes add column if not exists generico boolean not null default false;
insert into clientes (nombre, generico, notas)
select 'Clientes varios', true, 'Cliente general para ventas a personas que no están registradas.'
where not exists (select 1 from clientes where generico);
-- No se puede borrar ni renombrar el cliente general
create or replace function trg_cliente_generico() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.generico then raise exception '«Clientes varios» no se puede borrar'; end if;
    return old;
  end if;
  if old.generico and (new.nombre is distinct from old.nombre or not new.generico) then
    raise exception '«Clientes varios» no se puede renombrar'; end if;
  return new;
end $$;
drop trigger if exists cliente_generico on clientes;
create trigger cliente_generico before update or delete on clientes for each row execute function trg_cliente_generico();

-- ========== 4) SIN IMPORTAR DEL SISTEMA ANTERIOR ==========
drop function if exists importar_pendientes_cobro(jsonb);
