-- 139 · Finanzas cuenta el dinero que ya entró aunque el pedido no esté completado (pedido del dueño 30 dic 2026).
--  · «Pend. entrega» (pagó, falta entregar): cuenta desde el día de la venta (sin el envío). Al entregarlo no se cuenta otra vez.
--  · «Pend. cobro»: cuenta lo que dio al registrar la venta ese día y cada abono el día que se recibió.
--    Al completarse ya no se suma el total otra vez (antes contaba el total completo el día de la venta, solo al terminar de pagar).
--  · Los abonos de apartados y preventas ya contaban desde la migración 017 (fin_movimientos «Abonos de reservas»).
-- Una sola función arma las filas, así Resumen, Mes por mes y Movimientos cuadran.
create or replace function _fin_cobros(p_desde date, p_hasta date)
returns table (dia date, venta_id uuid, numero bigint, cliente text, metodo text, monto numeric, costo numeric, n integer, clase text)
language sql stable security definer set search_path = public as $$
  select * from (
    -- ventas completadas (menos las de cobro pendiente, que van abajo)
    select (v.created_at at time zone 'America/El_Salvador')::date, v.id, v.numero::bigint, v.cliente_nombre::text, v.metodo_pago::text,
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

-- Para la lista de Movimientos
create or replace function fin_cobros_ventas(p_desde date, p_hasta date)
returns table (dia date, venta_id uuid, numero bigint, cliente text, metodo text, monto numeric, clase text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  return query select c.dia, c.venta_id, c.numero, c.cliente, c.metodo, c.monto, c.clase from _fin_cobros(p_desde, p_hasta) c where c.monto <> 0;
end $$;
revoke execute on function fin_cobros_ventas(date, date) from public, anon;
grant execute on function fin_cobros_ventas(date, date) to authenticated;

-- Resumen y Mes por mes
create or replace function fin_ventas_mensuales(p_desde date, p_hasta date)
returns table (mes date, ventas numeric, costo numeric, n bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  return query
  select m, coalesce(sum(vt),0), coalesce(sum(ct),0), coalesce(sum(nn),0)::bigint from (
    select date_trunc('month', c.dia)::date as m, c.monto as vt, c.costo as ct, c.n as nn from _fin_cobros(p_desde, p_hasta) c
    union all
    select date_trunc('month', fecha)::date, monto_nuevo - monto_devuelto, costo_nuevo - costo_recuperado, 0
      from devoluciones where fecha between p_desde and p_hasta
  ) x group by m order by m;
end $$;
