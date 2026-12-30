-- 151 · «¿Quién fue?» en los movimientos del banco y «Dinero de cada persona» (pedido del dueño 30 dic 2026)
--  · banco_movs.persona: el dueño o un principal que sacó (retiro) o metió (depósito) el dinero: se refleja al revés en su efectivo.
--  · dinero_resumen(): efectivo de cada persona y saldo (según el sistema) de cada cuenta, con su titular, al día de hoy.
alter table banco_movs add column if not exists persona uuid;

create or replace function _banco_filas(p_cuenta text)
returns table (tipo text, ref text, fecha date, concepto text, detalle text, monto numeric)
language sql stable security definer set search_path = public as $$
  with c as (
    select 'venta'::text tipo, v.id::text ref, (v.created_at at time zone 'America/El_Salvador')::date fecha,
           'Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), '') concepto, v.metodo_pago detalle,
           v.metodo_pago metodo, v.pagos, (v.total - coalesce(v.envio,0))::numeric monto, v.recibio_id, v.cuenta
      from ventas v
     where (v.cuenta = p_cuenta or v.recibio_id::text = substr(p_cuenta, 10))
       and ((v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente') or (v.estado = 'pendiente' and v.tipo = 'entrega_pendiente'))
    union all
    select 'venta', v.id::text, (v.created_at at time zone 'America/El_Salvador')::date,
           'Pago inicial · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), v.metodo_pago, v.metodo_pago, null,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric, v.recibio_id, v.cuenta
      from ventas v where (v.cuenta = p_cuenta or v.recibio_id::text = substr(p_cuenta, 10))
       and v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    select 'abono', a.id::text, (a.created_at at time zone 'America/El_Salvador')::date,
           'Abono · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), a.metodo, a.metodo, null, a.monto::numeric, a.recibio_id, a.cuenta
      from venta_abonos a join ventas v on v.id = a.venta_id
     where (a.cuenta = p_cuenta or a.recibio_id::text = substr(p_cuenta, 10)) and v.estado in ('completada','pendiente')
    union all
    select 'reserva', a.id::text, (a.created_at at time zone 'America/El_Salvador')::date,
           'Abono de apartado #' || r.numero || coalesce(' · ' || nullif(r.cliente_nombre,''), ''), a.metodo, a.metodo, null, a.monto::numeric, a.recibio_id, a.cuenta
      from reserva_abonos a join reservas r on r.id = a.reserva_id
     where (a.cuenta = p_cuenta or a.recibio_id::text = substr(p_cuenta, 10))
  ), s as (
    select c.*, case when metodo = 'Mixto' and pagos is not null
                     then coalesce((pagos->>'Efectivo')::numeric,0) / nullif((select sum(x.value::numeric) from jsonb_each_text(pagos) x),0) end ef
      from c
  )
  -- efectivo de una persona: lo cobrado en efectivo (o su parte en un pago dividido)
  select tipo, ref, fecha, concepto, detalle, round(case when ef is not null then monto * ef else monto end, 2)
    from s where p_cuenta like 'efectivo:%' and recibio_id::text = substr(p_cuenta, 10) and (metodo = 'Efectivo' or ef is not null)
  union all
  -- cuenta de banco: lo que entró a la cuenta (en un pago dividido, lo que no fue efectivo)
  select tipo, ref, fecha, concepto, detalle, round(case when ef is not null then monto * (1 - ef) else monto end, 2)
    from s where p_cuenta not like 'efectivo:%' and cuenta = p_cuenta
  union all
  select 'fin', m.id::text, m.fecha, coalesce(nullif(m.categoria,''), case when m.tipo = 'ingreso' then 'Entrada' else 'Salida' end),
         coalesce(m.descripcion, case when m.tipo = 'ingreso' then 'Entrada anotada' else 'Salida anotada' end),
         case when m.tipo = 'ingreso' then m.monto else -m.monto end
    from fin_movimientos m where m.banco = p_cuenta and m.abono_id is null
  union all
  select 'banco', b.id::text, b.fecha, b.concepto,
         case when p_cuenta like 'efectivo:%' then 'Anotado a mano' else 'Anotado del estado de cuenta' end
           || coalesce(' · ' || (select split_part(pr.nombre, ' ', 1) from profiles pr where pr.id = b.persona), ''), b.monto
    from banco_movs b where b.cuenta = p_cuenta
  union all
  -- retiro / depósito hecho por una persona: lo contrario en su efectivo
  select 'banco', b.id::text, b.fecha, b.concepto || ' · ' || b.cuenta, case when b.monto < 0 then 'Lo sacó del banco' else 'Lo depositó al banco' end, -b.monto
    from banco_movs b where p_cuenta like 'efectivo:%' and b.persona::text = substr(p_cuenta, 10) and b.cuenta <> p_cuenta;
$$;
revoke execute on function _banco_filas(text) from public, anon, authenticated;

drop function if exists banco_mov_guardar(text, date, numeric, text);
create or replace function banco_mov_guardar(p_cuenta text, p_fecha date, p_monto numeric, p_concepto text, p_persona uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  if coalesce(p_cuenta,'') = '' or length(p_cuenta) > 80 then raise exception 'Cuenta no válida'; end if;
  if coalesce(round(p_monto,2), 0) = 0 then raise exception 'Escribe el monto'; end if;
  if coalesce(trim(p_concepto),'') = '' then raise exception 'Escribe qué fue'; end if;
  if p_persona is not null and not _es_receptor(p_persona) then raise exception 'Solo el dueño o un principal'; end if;
  if p_cuenta like 'efectivo:%' and p_persona is not null then raise exception 'Elige quién fue solo en un banco'; end if;
  if _banco_mes_cerrado(p_cuenta, p_fecha) or (p_persona is not null and _banco_mes_cerrado('efectivo:' || p_persona, p_fecha)) then raise exception 'Ese mes ya está cerrado'; end if;
  insert into banco_movs (cuenta, fecha, monto, concepto, persona) values (p_cuenta, p_fecha, round(p_monto,2), left(trim(p_concepto), 120), p_persona) returning id into v;
  return v;
end $$;

create or replace function banco_mov_borrar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b banco_movs;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  select * into b from banco_movs where id = p_id;
  if not found then return; end if;
  if _banco_mes_cerrado(b.cuenta, b.fecha) or (b.persona is not null and _banco_mes_cerrado('efectivo:' || b.persona, b.fecha)) then raise exception 'Ese mes ya está cerrado'; end if;
  delete from banco_movs where id = p_id;
end $$;

-- Dinero de cada persona hoy: su efectivo y cada cuenta de banco (con titular para saber de quién es)
create or replace function dinero_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', (now() at time zone 'America/El_Salvador'))::date; d jsonb := dinero_destinos(); p jsonb; c jsonb; rp jsonb := '[]'; rc jsonb := '[]'; k text;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  for p in select * from jsonb_array_elements(d->'personas') loop
    rp := rp || jsonb_build_object('id', p->>'id', 'nombre', p->>'nombre', 'avatar', p->>'avatar',
                 'efectivo', (banco_conc('efectivo:' || (p->>'id'), m0)->>'saldo_sistema')::numeric);
  end loop;
  for c in select x from config_negocio cn, jsonb_array_elements(coalesce(cn.cuentas_banco, '[]'::jsonb)) x where coalesce(x->>'banco','') <> '' loop
    k := (c->>'banco') || coalesce(' · ' || nullif(right(regexp_replace(coalesce(c->>'numero',''), '\D', '', 'g'), 4), ''), '');
    rc := rc || jsonb_build_object('cuenta', k, 'banco', c->>'banco', 'titular', c->>'titular', 'saldo', (banco_conc(k, m0)->>'saldo_sistema')::numeric);
  end loop;
  return jsonb_build_object('personas', rp, 'cuentas', rc);
end $$;

revoke execute on function banco_mov_guardar(text, date, numeric, text, uuid), banco_mov_borrar(uuid), dinero_resumen() from public, anon;
grant execute on function banco_mov_guardar(text, date, numeric, text, uuid), banco_mov_borrar(uuid), dinero_resumen() to authenticated;
notify pgrst, 'reload schema';
