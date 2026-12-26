-- 106 · Pago dividido (opción «B · lista de pagos», elegida por el dueño el 26 dic 2026):
-- una venta inmediata puede pagarse con varias formas (ej. $15 en efectivo + $25 con tarjeta).
-- La venta queda con metodo_pago = 'Mixto' y el detalle en ventas.pagos = {"Efectivo":15,"Tarjeta":25}.
-- La caja y el cierre cuentan como efectivo solo la parte en efectivo.

alter table ventas add column if not exists pagos jsonb;
do $$ declare r record; begin
  for r in select conname from pg_constraint where conrelid = 'ventas'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%metodo_pago%' loop
    execute format('alter table ventas drop constraint %I', r.conname);
  end loop;
  alter table ventas add constraint ventas_metodo_pago_check check (metodo_pago in ('Efectivo','Tarjeta','Transferencia','Mixto'));
end $$;

-- Registra la venta normal (registrar_pedido) y luego guarda cuánto se pagó con cada forma. Todo o nada.
create or replace function registrar_pedido_pagos(p_items jsonb, p_opts jsonb, p_pagos jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; it jsonb; v_m numeric; v_met text; v_obj jsonb := '{}'::jsonb; v_sum numeric := 0; v_tot numeric; v_main text; v_max numeric := -1; k text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if coalesce(p_opts->>'tipo','inmediata') <> 'inmediata' then raise exception 'Los pagos divididos son solo para ventas inmediatas'; end if;
  if jsonb_typeof(p_pagos) <> 'array' or jsonb_array_length(p_pagos) < 2 or jsonb_array_length(p_pagos) > 6 then raise exception 'Agrega al menos dos pagos'; end if;
  for it in select value from jsonb_array_elements(p_pagos) loop
    v_met := it->>'metodo';
    if v_met not in ('Efectivo','Transferencia','Tarjeta') then raise exception 'Forma de pago inválida'; end if;
    v_m := round(coalesce((it->>'monto')::numeric, 0), 2);
    if v_m <= 0 then raise exception 'Cada pago debe ser mayor que cero'; end if;
    v_obj := jsonb_set(v_obj, array[v_met], to_jsonb(coalesce((v_obj->>v_met)::numeric, 0) + v_m));
    v_sum := v_sum + v_m;
  end loop;
  for k in select jsonb_object_keys(v_obj) loop
    if (v_obj->>k)::numeric > v_max then v_max := (v_obj->>k)::numeric; v_main := k; end if;
  end loop;
  v_id := registrar_pedido(p_items, (coalesce(p_opts,'{}'::jsonb) - 'pagos') || jsonb_build_object('metodo', v_main));
  select total into v_tot from ventas where id = v_id;
  if abs(v_sum - v_tot) > 0.009 then
    raise exception 'Los pagos suman $% y la venta es de $%', to_char(v_sum,'FM999990.00'), to_char(v_tot,'FM999990.00'); end if;
  if (select count(*) from jsonb_object_keys(v_obj)) > 1 then
    update ventas set metodo_pago = 'Mixto', pagos = v_obj where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function registrar_pedido_pagos(jsonb, jsonb, jsonb) from public, anon;
grant execute on function registrar_pedido_pagos(jsonb, jsonb, jsonb) to authenticated;

-- Efectivo del día (caja): de una venta dividida solo cuenta la parte en efectivo
create or replace function caja_efectivo_dia(p_fecha date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ventas', coalesce((select sum(case when metodo_pago = 'Mixto' then coalesce((pagos->>'Efectivo')::numeric,0) else total end) from ventas where estado = 'completada'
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

-- Cierre de caja: igual que la 105, pero las ventas divididas reparten su total entre efectivo, transferencia y tarjeta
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
  with b as (select * from ventas where estado = 'completada' and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h),
  v as (
    select case when tipo = 'entrega_pendiente' then 'ent' when tipo = 'cod' then 'cod' when tipo = 'cobro_pendiente' then 'cob'
                when metodo_pago = 'Transferencia' then 'tr' when metodo_pago = 'Tarjeta' then 'tj' else 'ef' end as k, total
    from b where not (metodo_pago = 'Mixto' and tipo = 'inmediata' and pagos is not null)
    union all
    select case p.key when 'Transferencia' then 'tr' when 'Tarjeta' then 'tj' else 'ef' end, p.value::numeric
    from b, jsonb_each_text(b.pagos) p where b.metodo_pago = 'Mixto' and b.tipo = 'inmediata' and b.pagos is not null),
  g as (select k, sum(total) t, count(*) n from v group by k)
  select jsonb_object_agg(k, jsonb_build_object('total', t, 'n', n)), coalesce(sum(t),0)
    into v_res, v_tot from g;
  select count(*), coalesce(sum(costo_total),0) into v_n, v_cost from ventas where estado = 'completada' and (created_at at time zone 'America/El_Salvador')::date between p_fecha and v_h;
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
