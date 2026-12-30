-- 150 · Efectivo de cada persona y ventas pasadas sin «Entró a» (pedido del dueño 30 dic 2026)
--  · En Finanzas → Bancos, además de las cuentas de banco, cada persona que recibe dinero (dueño y principales) tiene su
--    «cuenta» de efectivo con clave «efectivo:<id>»: suma el efectivo que recibió (ventas, pagos iniciales, abonos) y resta
--    las salidas anotadas en Finanzas con «Salió de: Efectivo · persona» (fin_movimientos.banco = clave).
--  · «Sin asignar»: cobros pasados sin quién lo recibió / a qué cuenta entró, para asignarlos (dinero_asignar).

-- Filas de dinero de una cuenta de banco o del efectivo de una persona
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
  select 'banco', b.id::text, b.fecha, b.concepto, case when p_cuenta like 'efectivo:%' then 'Anotado a mano' else 'Anotado del estado de cuenta' end, b.monto
    from banco_movs b where b.cuenta = p_cuenta;
$$;
revoke execute on function _banco_filas(text) from public, anon, authenticated;

-- Conciliación. En efectivo no hay casillas: todo cuenta y el saldo sigue de mes a mes; «Contado» = lo que la persona tiene en la mano.
create or replace function banco_conc(p_cuenta text, p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date; m1 date := (date_trunc('month', p_mes) + interval '1 month')::date;
        ini date; prev numeric; mr banco_meses; si numeric; movs jsonb; tot numeric; marc numeric; dif numeric;
        ef boolean := p_cuenta like 'efectivo:%'; b0 banco_meses; fijo boolean;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  if coalesce(p_cuenta,'') = '' then raise exception 'Elige una cuenta'; end if;
  select * into mr from banco_meses where cuenta = p_cuenta and mes = m0;
  if ef then
    select * into b0 from banco_meses where cuenta = p_cuenta and saldo_inicial is not null order by mes limit 1;
    ini := coalesce(b0.mes, '1900-01-01'::date);
    fijo := b0.mes is not null and b0.mes < m0;
    si := case when b0.mes is not null and b0.mes > m0 then 0 else coalesce(b0.saldo_inicial, 0) end
          + coalesce((select sum(f.monto) from _banco_filas(p_cuenta) f where f.fecha >= ini and f.fecha < m0), 0);
    with f as (select f.* from _banco_filas(p_cuenta) f where f.monto <> 0 and f.fecha >= m0 and f.fecha < m1)
    select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'fecha', fecha, 'concepto', concepto, 'detalle', detalle, 'monto', monto,
             'ok', true, 'otro', null, 'antes', false) order by fecha desc, concepto), '[]'::jsonb), coalesce(sum(monto), 0)
      into movs, tot from f;
    marc := tot;
  else
    select saldo_banco into prev from banco_meses where cuenta = p_cuenta and mes < m0 and cerrado order by mes desc limit 1;
    select least(coalesce(min(mes), m0), m0) into ini from banco_meses where cuenta = p_cuenta;
    si := coalesce(prev, mr.saldo_inicial, 0);
    fijo := prev is not null;
    with f as (
      select f.*, k.mes km from _banco_filas(p_cuenta) f left join banco_marcas k on k.tipo = f.tipo and k.ref = f.ref
       where f.monto <> 0
         and ((f.fecha >= m0 and f.fecha < m1)
           or (f.tipo <> 'banco' and f.fecha >= ini and f.fecha < m0 and (k.mes is null or k.mes >= m0)))
    )
    select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'fecha', fecha, 'concepto', concepto, 'detalle', detalle, 'monto', monto,
             'ok', tipo = 'banco' or coalesce(km = m0, false), 'otro', case when km is not null and km <> m0 then km end, 'antes', fecha < m0)
             order by fecha desc, concepto), '[]'::jsonb),
           coalesce(sum(monto), 0), coalesce(sum(monto) filter (where tipo = 'banco' or km = m0), 0)
      into movs, tot, marc from f;
  end if;
  dif := case when mr.saldo_banco is null then null else round(mr.saldo_banco - (si + marc), 2) end;
  return jsonb_build_object('cuenta', p_cuenta, 'efectivo', ef, 'mes', m0, 'saldo_inicial', round(si, 2), 'inicial_fijo', fijo,
    'saldo_banco', mr.saldo_banco, 'cerrado', coalesce(mr.cerrado, false), 'cerrado_en', mr.cerrado_en,
    'saldo_sistema', round(si + tot, 2), 'marcado', round(marc, 2), 'diferencia', dif, 'movs', movs,
    'puede', es_principal());
end $$;

-- Cobros (desde siempre) a los que les falta quién recibió el efectivo o a qué cuenta entró
create or replace function dinero_sin_asignar() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  with c as (
    select 'venta'::text tipo, v.id::text ref, v.created_at, 'Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), '') concepto,
           v.metodo_pago metodo, (v.total - coalesce(v.envio,0))::numeric monto, v.recibio_id, v.cuenta
      from ventas v where (v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente') or (v.estado = 'pendiente' and v.tipo = 'entrega_pendiente')
    union all
    select 'venta', v.id::text, v.created_at, 'Pago inicial · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), v.metodo_pago,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric, v.recibio_id, v.cuenta
      from ventas v where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    select 'abono', a.id::text, a.created_at, 'Abono · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), a.metodo, a.monto::numeric, a.recibio_id, a.cuenta
      from venta_abonos a join ventas v on v.id = a.venta_id where v.estado in ('completada','pendiente')
    union all
    select 'reserva', a.id::text, a.created_at, 'Abono de apartado #' || r.numero || coalesce(' · ' || nullif(r.cliente_nombre,''), ''), a.metodo, a.monto::numeric, a.recibio_id, a.cuenta
      from reserva_abonos a join reservas r on r.id = a.reserva_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'fecha', (created_at at time zone 'America/El_Salvador')::date,
           'concepto', concepto, 'metodo', metodo, 'monto', round(monto, 2), 'recibio_id', recibio_id, 'cuenta', cuenta) order by created_at desc), '[]'::jsonb)
    into r
    from (select * from c
           where monto > 0 and coalesce(metodo,'') <> ''
             and case when metodo = 'Efectivo' then recibio_id is null
                      when metodo = 'Mixto' then recibio_id is null or cuenta is null
                      else cuenta is null end
           order by created_at desc limit 500) q;
  return r;
end $$;

-- Asigna quién recibió / a qué cuenta entró, a uno o varios cobros. Solo el dueño o un principal.
-- p_items: [{tipo:'venta'|'abono'|'reserva', ref:id, recibio_id, cuenta}]
create or replace function dinero_asignar(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare it jsonb; rec uuid; cta text; n integer := 0; f date;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden asignar el dinero'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Lista no válida'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    rec := nullif(it->>'recibio_id','')::uuid;
    cta := nullif(trim(coalesce(it->>'cuenta','')), '');
    perform _destino_ok(rec, cta);
    if it->>'tipo' = 'venta' then
      select (created_at at time zone 'America/El_Salvador')::date into f from ventas where id = (it->>'ref')::uuid;
    elsif it->>'tipo' = 'abono' then
      select (created_at at time zone 'America/El_Salvador')::date into f from venta_abonos where id = (it->>'ref')::uuid;
    elsif it->>'tipo' = 'reserva' then
      select (created_at at time zone 'America/El_Salvador')::date into f from reserva_abonos where id = (it->>'ref')::uuid;
    else raise exception 'Movimiento no válido'; end if;
    if f is null then continue; end if;
    if (cta is not null and _banco_mes_cerrado(cta, f)) or (rec is not null and _banco_mes_cerrado('efectivo:' || rec, f)) then
      raise exception 'El mes de % ya está cerrado en Bancos', to_char(f, 'DD/MM/YYYY'); end if;
    if it->>'tipo' = 'venta' then
      update ventas set recibio_id = coalesce(rec, recibio_id), cuenta = coalesce(cta, cuenta) where id = (it->>'ref')::uuid;
    elsif it->>'tipo' = 'abono' then
      update venta_abonos set recibio_id = coalesce(rec, recibio_id), cuenta = coalesce(cta, cuenta) where id = (it->>'ref')::uuid;
    else
      update reserva_abonos set recibio_id = coalesce(rec, recibio_id), cuenta = coalesce(cta, cuenta) where id = (it->>'ref')::uuid;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function dinero_sin_asignar(), dinero_asignar(jsonb) from public, anon;
grant execute on function dinero_sin_asignar(), dinero_asignar(jsonb) to authenticated;
notify pgrst, 'reload schema';
