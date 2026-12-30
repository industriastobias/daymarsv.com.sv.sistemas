-- 140 · Metas: lo vendido cuenta igual que Finanzas (migración 139, pedido del dueño 30 dic 2026):
--  completadas + «Pend. entrega» (ya pagó) el día de la venta + «Pend. cobro» lo dado al registrar y cada abono el día que se recibió.
--  Contra entrega cuenta al confirmarse. Se sigue usando el total de la venta (como antes en Metas).
-- Además «metas_ventas_persona»: al tocar a alguien en el ranking se ven sus ventas del periodo.
create or replace function _metas_filas(p_usuario uuid, p_d0 timestamptz, p_d1 timestamptz)
returns table (venta_id uuid, ts timestamptz, monto numeric, clase text)
language sql stable security definer set search_path = public as $$
  select * from (
    select v.id, v.created_at, v.total::numeric, 'venta'::text from ventas v
     where v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente' and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, v.created_at, v.total::numeric, 'pagado' from ventas v
     where v.estado = 'pendiente' and v.tipo = 'entrega_pendiente' and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, v.created_at,
           greatest(round((case when v.estado = 'completada' then v.total else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric, 'inicial'
      from ventas v where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente') and (p_usuario is null or v.usuario_id = p_usuario)
       and v.created_at >= p_d0 and v.created_at < p_d1
    union all
    select v.id, a.created_at, a.monto::numeric, 'abono' from venta_abonos a join ventas v on v.id = a.venta_id
     where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente') and (p_usuario is null or v.usuario_id = p_usuario)
       and a.created_at >= p_d0 and a.created_at < p_d1
  ) x(venta_id, ts, monto, clase) where x.monto > 0
$$;
revoke execute on function _metas_filas(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function _metas_vendido(p_usuario uuid, p_d0 timestamptz, p_d1 timestamptz) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(monto), 0) from _metas_filas(p_usuario, p_d0, p_d1)
$$;
revoke execute on function _metas_vendido(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function metas_avance(p_tipo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  loc timestamp := now() at time zone tz;
  hoy date := loc::date;
  mi date := date_trunc('month', loc)::date;
  mf date := (date_trunc('month', loc) + interval '1 month - 1 day')::date;
  ps date; pe date; d0 timestamptz; d1 timestamptz;
  adm boolean := es_admin(); r jsonb; t jsonb;
  tm numeric; tv numeric; tauto boolean := false; tsum numeric; tsuma boolean := false;
  tr0 date; tr1 date; tmes numeric; v_ws date; v_we date; v_antes numeric;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  if p_tipo = 'dia' then ps := hoy; pe := hoy;
  elsif p_tipo = 'semana' then ps := date_trunc('week', loc)::date; pe := ps + 6;
  else ps := mi; pe := mf; end if;
  d0 := ps::timestamp at time zone tz; d1 := (pe + 1)::timestamp at time zone tz;

  with mm as (
    select usuario_id, monto, coalesce(desde, mi) r0, coalesce(hasta, mf) r1 from metas_usuario where tipo = 'mes'
  ), e0 as (
    select p.id, p.nombre, p.rol, coalesce(p.principal,false) principal, p.avatar,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = p_tipo and p_tipo <> 'mes') meta_fija,
           mm.monto meta_mes, mm.r0, mm.r1,
           case when p_tipo = 'mes' then
             _metas_vendido(p.id, coalesce(mm.r0, mi)::timestamp at time zone tz, (coalesce(mm.r1, mf) + 1)::timestamp at time zone tz)
           else
             _metas_vendido(p.id, d0, d1)
           end vendido,
           greatest(ps, mm.r0) ws, least(pe, mm.r1) we
      from profiles p left join mm on mm.usuario_id = p.id
     where p.activo and (adm or p.id = auth.uid())
  ), e1 as (
    select e0.*,
           case when p_tipo <> 'mes' and meta_fija is null and meta_mes is not null and ws <= we then
             _metas_vendido(e0.id, r0::timestamp at time zone tz, ws::timestamp at time zone tz)
           end antes
      from e0
  ), e as (
    select id, nombre, rol, principal, avatar, vendido,
           case when p_tipo = 'mes' then meta_mes
                else coalesce(meta_fija, case when antes is not null and meta_mes > antes
                                              then round((meta_mes - antes) * (we - ws + 1)::numeric / greatest(r1 - ws + 1, 1), 2) end) end meta,
           (p_tipo <> 'mes' and meta_fija is null and antes is not null and meta_mes > antes) auto,
           case when meta_mes is not null then r0 end desde,
           case when meta_mes is not null then r1 end hasta
      from e1
  )
  select coalesce(jsonb_agg(to_jsonb(e) order by e.nombre), '[]'::jsonb) into r
    from e where e.meta is not null or e.vendido > 0 or e.id = auth.uid();

  if adm then
    select monto, coalesce(desde, mi), coalesce(hasta, mf) into tmes, tr0, tr1 from metas_venta where tipo = 'mes';
    if p_tipo = 'mes' then
      tm := tmes;
      tv := _metas_vendido(null, coalesce(tr0, mi)::timestamp at time zone tz, (coalesce(tr1, mf) + 1)::timestamp at time zone tz);
    else
      tm := (select monto from metas_venta where tipo = p_tipo);
      tv := _metas_vendido(null, d0, d1);
      if tm is null and tmes is not null then
        v_ws := greatest(ps, tr0); v_we := least(pe, tr1);
        if v_ws <= v_we then
          v_antes := _metas_vendido(null, tr0::timestamp at time zone tz, v_ws::timestamp at time zone tz);
          if tmes > v_antes then tm := round((tmes - v_antes) * (v_we - v_ws + 1)::numeric / greatest(tr1 - v_ws + 1, 1), 2); tauto := true; end if;
        end if;
      end if;
    end if;
    select sum((x->>'meta')::numeric) into tsum from jsonb_array_elements(r) x where x->>'meta' is not null;
    if coalesce(tsum,0) > coalesce(tm,0) then tm := tsum; tsuma := true; tauto := false; end if;
    t := jsonb_build_object('meta', tm, 'vendido', tv, 'auto', tauto, 'suma', tsuma,
                            'desde', case when p_tipo = 'mes' then coalesce(tr0, mi) end,
                            'hasta', case when p_tipo = 'mes' then coalesce(tr1, mf) end);
  end if;
  return jsonb_build_object('hoy', hoy,
                            'desde', case when p_tipo = 'mes' then coalesce(tr0, mi) else ps end,
                            'hasta', case when p_tipo = 'mes' then coalesce(tr1, mf) else pe end,
                            'tienda', t, 'equipo', r);
end $$;
revoke execute on function metas_avance(text) from public, anon;
grant execute on function metas_avance(text) to authenticated;

-- Ventas de una persona en el periodo (lo que suma a su meta). Administradores ven a cualquiera; los demás solo a sí mismos.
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
           'total', v.total, 'cuenta', f.monto, 'clases', f.clases,
           'productos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', vi.nombre, 'cantidad', vi.cantidad) order by vi.nombre), '[]'::jsonb)
                           from venta_items vi where vi.venta_id = v.id))
         order by f.ts desc), '[]'::jsonb) into r
    from f join ventas v on v.id = f.venta_id;
  return r;
end $$;
revoke execute on function metas_ventas_persona(uuid, date, date) from public, anon;
grant execute on function metas_ventas_persona(uuid, date, date) to authenticated;
