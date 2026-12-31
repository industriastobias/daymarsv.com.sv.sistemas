-- 160 · Contra entrega: en Finanzas y en Bancos el cobro sale el día en que se confirmó (completada_en),
-- no el día de la venta (pedido del dueño 31 dic 2026). Lo demás no cambia.
create or replace function _fin_cobros(p_desde date, p_hasta date)
returns table (dia date, venta_id uuid, numero bigint, cliente text, metodo text, monto numeric, costo numeric, n integer, clase text)
language sql stable security definer set search_path = public as $$
  select * from (
    -- ventas completadas (menos las de cobro pendiente, que van abajo)
    select ((case when v.tipo = 'cod' then coalesce(v.completada_en, v.created_at) else v.created_at end) at time zone 'America/El_Salvador')::date, v.id, v.numero::bigint, v.cliente_nombre::text, v.metodo_pago::text,
           (v.total - coalesce(v.envio,0))::numeric, coalesce(v.costo_total,0)::numeric, 1, 'venta'
      from ventas v where v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente'
    union all
    -- pend. entrega: ya pagó, falta entregar
    select (v.created_at at time zone 'America/El_Salvador')::date, v.id, v.numero::bigint, v.cliente_nombre::text, v.metodo_pago::text,
           (v.total - coalesce(v.envio,0))::numeric, coalesce(v.costo_total,0)::numeric, 1, 'pagado'
      from ventas v where v.estado = 'pendiente' and v.tipo = 'entrega_pendiente'
    union all
    -- pend. cobro: lo que dio al registrar la venta (lo demás llega como abonos)
    select (v.created_at at time zone 'America/El_Salvador')::date, v.id, v.numero::bigint, v.cliente_nombre::text, v.metodo_pago::text,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0),
           (case when v.estado = 'completada' then coalesce(v.costo_total,0) else 0 end)::numeric,
           case when v.estado = 'completada' then 1 else 0 end, 'inicial'
      from ventas v where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    -- abonos de pend. cobro, el día que se recibieron
    select (a.created_at at time zone 'America/El_Salvador')::date, v.id, v.numero::bigint, v.cliente_nombre::text, a.metodo::text,
           a.monto::numeric, 0::numeric, 0, 'abono'
      from venta_abonos a join ventas v on v.id = a.venta_id
     where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
  ) x(dia, venta_id, numero, cliente, metodo, monto, costo, n, clase)
  where x.dia between p_desde and p_hasta and (x.monto <> 0 or x.n > 0)
$$;
revoke execute on function _fin_cobros(date, date) from public, anon, authenticated;

create or replace function _banco_filas(p_cuenta text)
returns table (tipo text, ref text, fecha date, concepto text, detalle text, monto numeric)
language sql stable security definer set search_path = public as $$
  with c as (
    select 'venta'::text tipo, v.id::text ref, ((case when v.tipo = 'cod' then coalesce(v.completada_en, v.created_at) else v.created_at end) at time zone 'America/El_Salvador')::date fecha,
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
