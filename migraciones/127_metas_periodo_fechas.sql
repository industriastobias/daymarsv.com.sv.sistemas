-- 127 · Metas con calendario «del … al …» (pedido del dueño, 28 dic 2026).
-- La meta larga (tipo 'mes') puede cubrir cualquier periodo (ej. 28 dic al 31 ene). Sin fechas = el mes en curso.
-- Hoy y Semana se reparten sobre ese periodo: (meta − lo vendido en el periodo antes de hoy/lunes) ÷ días que quedan
-- del periodo × días de hoy/la semana que caen dentro del periodo.

alter table metas_usuario add column if not exists desde date, add column if not exists hasta date;
alter table metas_venta add column if not exists desde date, add column if not exists hasta date;

drop function if exists guardar_meta_usuario(uuid, text, numeric);
create or replace function guardar_meta_usuario(p_usuario uuid, p_tipo text, p_monto numeric, p_desde date default null, p_hasta date default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  hoy date := (now() at time zone tz)::date;
  fin date; nom text; per text;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal puede poner metas'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  if coalesce(p_monto, -1) < 0 then raise exception 'Monto inválido'; end if;
  if not exists (select 1 from profiles where id = p_usuario) then raise exception 'Esa persona no existe'; end if;
  if p_tipo <> 'mes' then p_desde := null; p_hasta := null; end if;
  if (p_desde is null) <> (p_hasta is null) then raise exception 'Elige las dos fechas del periodo'; end if;
  if p_desde is not null and (p_hasta < p_desde or p_hasta - p_desde > 366) then raise exception 'Revisa las fechas: «hasta» debe ser después de «desde» (máximo un año)'; end if;
  if coalesce(p_monto, 0) = 0 then
    delete from metas_usuario where usuario_id = p_usuario and tipo = p_tipo;
  else
    insert into metas_usuario (usuario_id, tipo, monto, desde, hasta, actualizado) values (p_usuario, p_tipo, round(p_monto, 2), p_desde, p_hasta, now())
    on conflict (usuario_id, tipo) do update set monto = excluded.monto, desde = excluded.desde, hasta = excluded.hasta, actualizado = now();
  end if;

  if p_usuario is distinct from auth.uid() then
    delete from tareas where asignado_a = p_usuario and origen = 'meta_' || p_tipo and estado <> 'hecha';
    if coalesce(p_monto, 0) > 0 then
      fin := case p_tipo when 'dia' then hoy
                         when 'semana' then (date_trunc('week', hoy) + interval '6 days')::date
                         else coalesce(p_hasta, (date_trunc('month', hoy) + interval '1 month - 1 day')::date) end;
      per := case p_tipo when 'dia' then 'diaria' when 'semana' then 'semanal'
                         else case when p_desde is not null then 'del ' || to_char(p_desde, 'DD/MM') || ' al ' || to_char(p_hasta, 'DD/MM') else 'del mes' end end;
      select nombre into nom from profiles where id = auth.uid();
      insert into tareas (titulo, detalle, asignado_a, estado, prioridad, vence, origen)
      values (left('🎯 Tu meta ' || per || ': $' || to_char(round(p_monto, 2), 'FM999,999,990.00'), 120),
              left('Te asignaron una meta de venta ' || per || ' de $' || to_char(round(p_monto, 2), 'FM999,999,990.00')
                   || case when nom is not null then ' (' || nom || ')' else '' end
                   || '. Mira tu avance en Punto de venta → Hoy. Márcala como hecha cuando la cumplas.', 600),
              p_usuario, 'pendiente', 'media', fin, 'meta_' || p_tipo);
    end if;
  end if;
end $$;
revoke execute on function guardar_meta_usuario(uuid, text, numeric, date, date) from public, anon;
grant execute on function guardar_meta_usuario(uuid, text, numeric, date, date) to authenticated;

drop function if exists guardar_meta_venta(text, numeric);
create or replace function guardar_meta_venta(p_tipo text, p_monto numeric, p_desde date default null, p_hasta date default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar las metas'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  if coalesce(p_monto, -1) < 0 then raise exception 'Monto inválido'; end if;
  if p_tipo <> 'mes' then p_desde := null; p_hasta := null; end if;
  if (p_desde is null) <> (p_hasta is null) then raise exception 'Elige las dos fechas del periodo'; end if;
  if p_desde is not null and (p_hasta < p_desde or p_hasta - p_desde > 366) then raise exception 'Revisa las fechas: «hasta» debe ser después de «desde» (máximo un año)'; end if;
  insert into metas_venta (tipo, monto, desde, hasta, actualizado) values (p_tipo, round(p_monto, 2), p_desde, p_hasta, now())
  on conflict (tipo) do update set monto = excluded.monto, desde = excluded.desde, hasta = excluded.hasta, actualizado = now();
end $$;
revoke execute on function guardar_meta_venta(text, numeric, date, date) from public, anon;
grant execute on function guardar_meta_venta(text, numeric, date, date) to authenticated;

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
             (select coalesce(sum(total),0) from ventas where usuario_id = p.id and estado = 'completada'
               and created_at >= (coalesce(mm.r0, mi)::timestamp at time zone tz) and created_at < ((coalesce(mm.r1, mf) + 1)::timestamp at time zone tz))
           else
             (select coalesce(sum(total),0) from ventas where usuario_id = p.id and estado = 'completada' and created_at >= d0 and created_at < d1)
           end vendido,
           greatest(ps, mm.r0) ws, least(pe, mm.r1) we
      from profiles p left join mm on mm.usuario_id = p.id
     where p.activo and (adm or p.id = auth.uid())
  ), e1 as (
    select e0.*,
           case when p_tipo <> 'mes' and meta_fija is null and meta_mes is not null and ws <= we then
             (select coalesce(sum(total),0) from ventas where usuario_id = e0.id and estado = 'completada'
               and created_at >= (r0::timestamp at time zone tz) and created_at < (ws::timestamp at time zone tz))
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
      tv := (select coalesce(sum(total),0) from ventas where estado = 'completada'
              and created_at >= (coalesce(tr0, mi)::timestamp at time zone tz) and created_at < ((coalesce(tr1, mf) + 1)::timestamp at time zone tz));
    else
      tm := (select monto from metas_venta where tipo = p_tipo);
      tv := (select coalesce(sum(total),0) from ventas where estado = 'completada' and created_at >= d0 and created_at < d1);
      if tm is null and tmes is not null then
        v_ws := greatest(ps, tr0); v_we := least(pe, tr1);
        if v_ws <= v_we then
          v_antes := (select coalesce(sum(total),0) from ventas where estado = 'completada'
                     and created_at >= (tr0::timestamp at time zone tz) and created_at < (v_ws::timestamp at time zone tz));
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

-- Para la ventana «Poner metas»: también las fechas del periodo de cada meta larga
create or replace function metas_equipo() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not es_admin() then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nombre', p.nombre, 'rol', p.rol, 'principal', coalesce(p.principal,false), 'avatar', p.avatar,
    'dia', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'dia'),
    'semana', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'semana'),
    'mes', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes'),
    'desde', (select desde from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes'),
    'hasta', (select hasta from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes')) order by p.nombre), '[]'::jsonb) end
  from profiles p where p.activo
$$;
revoke execute on function metas_equipo() from public, anon;
grant execute on function metas_equipo() to authenticated;
