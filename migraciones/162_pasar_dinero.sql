-- 162 · «Pasar dinero» (pedido del dueño 2 ene 2027, diseño «C3 · paso a paso + comprobante»).
-- El dueño o un principal pasa dinero entre el efectivo de cada persona y las cuentas de banco (Ernesto → Paola, Cuscatlán → Agrícola,
-- efectivo → banco…). Se guardan DOS filas en banco_movs con el mismo «grupo»: una resta en el origen y otra suma en el destino.
-- El total del negocio no cambia; no cuenta como venta ni gasto (banco_movs solo se ve en Bancos y «Dinero de …»).
-- Borrar una de las dos (tocarla en Bancos) borra las dos.

alter table banco_movs add column if not exists grupo uuid;
create index if not exists banco_movs_grupo on banco_movs (grupo) where grupo is not null;

create or replace function _banco_filas(p_cuenta text)
returns table (tipo text, ref text, fecha date, concepto text, detalle text, monto numeric)
language sql stable security definer set search_path = public as $$
  with c as (
    select 'venta'::text tipo, v.id::text ref, ((case when v.tipo = 'cod' then coalesce(v.completada_en, v.created_at) else v.created_at end) at time zone 'America/El_Salvador')::date fecha,
           'Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), '') concepto, v.metodo_pago detalle,
           v.metodo_pago metodo, v.pagos, (case when v.tipo = 'cod' then coalesce(v.subtotal,0) - (case when v.quien_paga = 'client' then 0 else coalesce(v.comision_monto,0) end) else v.total - coalesce(v.envio,0) end)::numeric monto, v.recibio_id, v.cuenta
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
         case when b.grupo is not null then 'Pasar dinero' when p_cuenta like 'efectivo:%' then 'Anotado a mano' else 'Anotado del estado de cuenta' end
           || coalesce(' · ' || (select split_part(pr.nombre, ' ', 1) from profiles pr where pr.id = b.persona), ''), b.monto
    from banco_movs b where b.cuenta = p_cuenta
  union all
  -- retiro / depósito hecho por una persona: lo contrario en su efectivo
  select 'banco', b.id::text, b.fecha, b.concepto || ' · ' || b.cuenta, case when b.monto < 0 then 'Lo sacó del banco' else 'Lo depositó al banco' end, -b.monto
    from banco_movs b where p_cuenta like 'efectivo:%' and b.persona::text = substr(p_cuenta, 10) and b.cuenta <> p_cuenta;
$$;
revoke execute on function _banco_filas(text) from public, anon, authenticated;

-- Nombre visible de una cuenta o del efectivo de una persona (el mismo texto que usa Bancos)
create or replace function _dinero_nombre(p_cuenta text) returns text
language sql stable security definer set search_path = public as $$
  select case when p_cuenta like 'efectivo:%'
              then 'Efectivo · ' || coalesce((select initcap(split_part(pr.nombre, ' ', 1)) from profiles pr where pr.id::text = substr(p_cuenta, 10)), 'Persona')
              else regexp_replace(p_cuenta, '^banco\s+', '', 'i') end
$$;
revoke execute on function _dinero_nombre(text) from public, anon, authenticated;

create or replace function pasar_dinero(p_de text, p_a text, p_monto numeric, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  hoy date := (now() at time zone tz)::date;
  m0 date := date_trunc('month', (now() at time zone tz))::date;
  d jsonb := dinero_destinos(); ok text[] := '{}'; p jsonb; c jsonb;
  mo numeric := round(coalesce(p_monto, 0), 2); s1 numeric; s2 numeric; g uuid := gen_random_uuid();
  n1 text; n2 text; nota text := nullif(left(trim(coalesce(p_nota, '')), 80), '');
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden pasar dinero'; end if;
  for p in select * from jsonb_array_elements(d->'personas') loop ok := ok || ('efectivo:' || (p->>'id')); end loop;
  for c in select * from jsonb_array_elements(d->'cuentas') loop
    ok := ok || ((c->>'banco') || coalesce(' · ' || nullif(c->>'numero', ''), ''));
  end loop;
  if p_de is null or p_a is null or not (p_de = any(ok)) or not (p_a = any(ok)) then raise exception 'Elige de dónde sale y a dónde va'; end if;
  if p_de = p_a then raise exception 'Elige una cuenta distinta para recibir'; end if;
  if mo <= 0 then raise exception 'Escribe el monto'; end if;
  if mo > 1000000 then raise exception 'Monto demasiado grande'; end if;
  if _banco_mes_cerrado(p_de, hoy) or _banco_mes_cerrado(p_a, hoy) then raise exception 'Este mes ya está cerrado en una de las cuentas'; end if;
  s1 := coalesce((banco_conc(p_de, m0)->>'saldo_sistema')::numeric, 0);
  s2 := coalesce((banco_conc(p_a, m0)->>'saldo_sistema')::numeric, 0);
  n1 := _dinero_nombre(p_de); n2 := _dinero_nombre(p_a);
  if mo > s1 then raise exception 'En % solo hay $%', n1, to_char(s1, 'FM999999990.00'); end if;
  insert into banco_movs (cuenta, fecha, monto, concepto, grupo)
    values (p_de, hoy, -mo, left('⇄ Pasó a ' || n2 || coalesce(' · ' || nota, ''), 120), g),
           (p_a,  hoy,  mo, left('⇄ Recibió de ' || n1 || coalesce(' · ' || nota, ''), 120), g);
  return jsonb_build_object('grupo', g, 'monto', mo, 'de', n1, 'a', n2, 'de_antes', s1, 'de_ahora', s1 - mo, 'a_antes', s2, 'a_ahora', s2 + mo,
                            'nota', nota, 'fecha', to_char(now() at time zone tz, 'YYYY-MM-DD"T"HH24:MI'));
end $$;
revoke execute on function pasar_dinero(text, text, numeric, text) from public, anon;
grant execute on function pasar_dinero(text, text, numeric, text) to authenticated;

-- Quitar un movimiento de Bancos: si es un «Pasar dinero», se quitan las dos partes
create or replace function banco_mov_borrar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b banco_movs; x banco_movs;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  select * into b from banco_movs where id = p_id;
  if not found then return; end if;
  for x in select * from banco_movs where id = p_id or (b.grupo is not null and grupo = b.grupo) loop
    if _banco_mes_cerrado(x.cuenta, x.fecha) or (x.persona is not null and _banco_mes_cerrado('efectivo:' || x.persona, x.fecha)) then raise exception 'Ese mes ya está cerrado'; end if;
  end loop;
  delete from banco_movs where id = p_id or (b.grupo is not null and grupo = b.grupo);
end $$;

notify pgrst, 'reload schema';
