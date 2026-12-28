-- 123 · Metas (pedido del dueño, 28 dic 2026):
--  1) Al asignar o cambiar la meta de una persona, le llega como tarea en «Equipo y tareas» (con aviso push).
--  2) Meta diaria automática: si alguien (o la tienda) no tiene meta del día pero sí del mes,
--     su meta de hoy = lo que le falta del mes (sin contar lo de hoy) ÷ los días que quedan del mes (contando hoy).

alter table tareas add column if not exists origen text;

create or replace function guardar_meta_usuario(p_usuario uuid, p_tipo text, p_monto numeric) returns void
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
  if coalesce(p_monto, 0) = 0 then
    delete from metas_usuario where usuario_id = p_usuario and tipo = p_tipo;
  else
    insert into metas_usuario (usuario_id, tipo, monto, actualizado) values (p_usuario, p_tipo, round(p_monto, 2), now())
    on conflict (usuario_id, tipo) do update set monto = excluded.monto, actualizado = now();
  end if;

  -- Aviso en Equipo y tareas (no a uno mismo). Reemplaza el aviso pendiente anterior de esa misma meta.
  if p_usuario is distinct from auth.uid() then
    delete from tareas where asignado_a = p_usuario and origen = 'meta_' || p_tipo and estado <> 'hecha';
    if coalesce(p_monto, 0) > 0 then
      fin := case p_tipo when 'dia' then hoy
                         when 'semana' then (date_trunc('week', hoy) + interval '6 days')::date
                         else (date_trunc('month', hoy) + interval '1 month - 1 day')::date end;
      per := case p_tipo when 'dia' then 'diaria' when 'semana' then 'semanal' else 'del mes' end;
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
revoke execute on function guardar_meta_usuario(uuid, text, numeric) from public, anon;
grant execute on function guardar_meta_usuario(uuid, text, numeric) to authenticated;

create or replace function metas_avance(p_tipo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  loc timestamp := now() at time zone tz;
  d0 timestamptz; d1 timestamptz; m0 timestamptz; quedan int;
  adm boolean := es_admin(); r jsonb; t jsonb; tm numeric; tv numeric; tauto boolean := false;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  d0 := date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc) at time zone tz;
  d1 := (date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc)
         + case p_tipo when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end) at time zone tz;
  m0 := date_trunc('month', loc) at time zone tz;                          -- inicio del mes
  quedan := ((date_trunc('month', loc) + interval '1 month')::date - loc::date);  -- días que quedan, contando hoy
  with v as (
    select usuario_id, sum(total) tot, count(*) n from ventas
     where estado = 'completada' and created_at >= d0 and created_at < d1 group by usuario_id
  ), vm as (   -- vendido en el mes antes de hoy (para la meta diaria automática)
    select usuario_id, sum(total) tot from ventas
     where p_tipo = 'dia' and estado = 'completada' and created_at >= m0 and created_at < d0 group by usuario_id
  ), e0 as (
    select p.id, p.nombre, p.rol, coalesce(p.principal,false) principal, p.avatar,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = p_tipo) meta_fija,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes') meta_mes,
           coalesce(v.tot,0) vendido, coalesce(v.n,0) ventas, coalesce(vm.tot,0) antes
      from profiles p left join v on v.usuario_id = p.id left join vm on vm.usuario_id = p.id
     where p.activo and (adm or p.id = auth.uid())
  ), e as (
    select id, nombre, rol, principal, avatar, vendido, ventas,
           coalesce(meta_fija, case when p_tipo = 'dia' and meta_mes > antes then round((meta_mes - antes) / greatest(quedan,1), 2) end) meta,
           (meta_fija is null and p_tipo = 'dia' and meta_mes > antes) auto,
           case when p_tipo = 'dia' then meta_mes end meta_mes
      from e0
  )
  select coalesce(jsonb_agg(to_jsonb(e) order by e.nombre), '[]'::jsonb) into r
    from e where e.meta is not null or e.vendido > 0 or e.id = auth.uid();
  if adm then
    tm := (select monto from metas_venta where tipo = p_tipo);
    tv := (select coalesce(sum(total),0) from ventas where estado = 'completada' and created_at >= d0 and created_at < d1);
    if tm is null and p_tipo = 'dia' then
      select round((mv.monto - coalesce((select sum(total) from ventas where estado = 'completada' and created_at >= m0 and created_at < d0),0)) / greatest(quedan,1), 2)
        into tm from metas_venta mv where mv.tipo = 'mes';
      if tm is not null and tm <= 0 then tm := null; end if;
      tauto := tm is not null;
    end if;
    t := jsonb_build_object('meta', tm, 'vendido', tv, 'auto', tauto);
  end if;
  return jsonb_build_object('desde', d0, 'hasta', d1, 'quedan', quedan, 'tienda', t, 'equipo', r);
end $$;
revoke execute on function metas_avance(text) from public, anon;
grant execute on function metas_avance(text) to authenticated;
