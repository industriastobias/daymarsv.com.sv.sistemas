-- 141 · Metas: el envío no suma a la meta (igual que Finanzas; pedido del dueño 30 dic 2026). Solo cambia lo que cuenta cada venta.
create or replace function _metas_filas(p_usuario uuid, p_d0 timestamptz, p_d1 timestamptz)
returns table (venta_id uuid, ts timestamptz, monto numeric, clase text)
language sql stable security definer set search_path = public as $$
  select * from (
    select v.id, v.created_at, (v.total - coalesce(v.envio,0))::numeric, 'venta'::text from ventas v
     where v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente' and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, v.created_at, (v.total - coalesce(v.envio,0))::numeric, 'pagado' from ventas v
     where v.estado = 'pendiente' and v.tipo = 'entrega_pendiente' and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, v.created_at,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric, 'inicial'
      from ventas v where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente') and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, a.created_at, a.monto::numeric, 'abono' from venta_abonos a join ventas v on v.id = a.venta_id
     where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente') and (p_usuario is null or v.usuario_id = p_usuario)
       and a.created_at >= p_d0 and a.created_at < p_d1
  ) x(venta_id, ts, monto, clase) where x.monto > 0
$$;
create or replace function metas_ventas_persona(p_usuario uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tz constant text := 'America/El_Salvador'; r jsonb;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if not es_admin() and p_usuario is distinct from auth.uid() then raise exception 'Sin permiso'; end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 400 then raise exception 'Periodo inválido'; end if;
  with f as (
    select venta_id, max(ts) ts, sum(monto) monto, string_agg(distinct clase, ',') clases
      from _metas_filas(p_usuario, p_desde::timestamp at time zone tz, (p_hasta + 1)::timestamp at time zone tz) group by venta_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', v.id, 'numero', v.numero, 'codigo', v.codigo, 'fecha', f.ts, 'creada', v.created_at,
           'cliente', v.cliente_nombre, 'metodo', v.metodo_pago, 'tipo', v.tipo, 'estado', v.estado,
           'total', v.total - coalesce(v.envio,0), 'cuenta', f.monto, 'clases', f.clases,
           'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', vi.nombre, 'cantidad', vi.cantidad) order by vi.nombre), '[]'::jsonb)
                           from venta_items vi where vi.venta_id = v.id))
         order by f.ts desc), '[]'::jsonb) into r
    from f join ventas v on v.id = f.venta_id;
  return r;
end $$;
revoke execute on function metas_ventas_persona(uuid, date, date) from public, anon;
grant execute on function metas_ventas_persona(uuid, date, date) to authenticated;
