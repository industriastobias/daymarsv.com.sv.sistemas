-- 125 · Metas: la meta del mes se reparte sola en la semana y en el día según el avance (pedido del dueño, 28 dic 2026).
-- Si alguien (o la tienda) no tiene meta de la semana / del día pero sí del mes:
--   meta = (meta del mes − lo vendido en el mes antes del periodo) ÷ días que quedan del mes (desde el inicio del periodo)
--          × días del periodo que caen dentro del mes.
-- Hoy: 1 día. Semana (lunes a domingo): solo cuentan los días de la semana que son de este mes.
-- La meta de la tienda sigue siendo la mayor entre la puesta a mano (o la automática) y la suma de las metas del equipo.

create or replace function metas_avance(p_tipo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  loc timestamp := now() at time zone tz;
  hoy date := loc::date;
  mi date := date_trunc('month', loc)::date;                              -- primer día del mes
  mf date := (date_trunc('month', loc) + interval '1 month - 1 day')::date; -- último día del mes
  d0 timestamptz; d1 timestamptz; m0 timestamptz; a0 timestamptz;
  ws date; we date; quedan int; dias int; fac numeric;
  adm boolean := es_admin(); r jsonb; t jsonb; tm numeric; tv numeric; tauto boolean := false; tsum numeric; tsuma boolean := false;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  d0 := date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc) at time zone tz;
  d1 := (date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc)
         + case p_tipo when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end) at time zone tz;
  m0 := mi::timestamp at time zone tz;
  -- parte del periodo que cae dentro de este mes
  if p_tipo = 'dia' then ws := hoy; we := hoy;
  elsif p_tipo = 'semana' then ws := greatest(date_trunc('week', loc)::date, mi); we := least((date_trunc('week', loc) + interval '6 days')::date, mf);
  else ws := mi; we := mf; end if;
  a0 := ws::timestamp at time zone tz;              -- lo vendido antes de esto ya cuenta para el mes
  quedan := mf - ws + 1; dias := we - ws + 1;
  fac := case when p_tipo = 'mes' then null else dias::numeric / greatest(quedan,1) end;
  with v as (
    select usuario_id, sum(total) tot, count(*) n from ventas
     where estado = 'completada' and created_at >= d0 and created_at < d1 group by usuario_id
  ), vm as (
    select usuario_id, sum(total) tot from ventas
     where fac is not null and estado = 'completada' and created_at >= m0 and created_at < a0 group by usuario_id
  ), e0 as (
    select p.id, p.nombre, p.rol, coalesce(p.principal,false) principal, p.avatar,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = p_tipo) meta_fija,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes') meta_mes,
           coalesce(v.tot,0) vendido, coalesce(v.n,0) ventas, coalesce(vm.tot,0) antes
      from profiles p left join v on v.usuario_id = p.id left join vm on vm.usuario_id = p.id
     where p.activo and (adm or p.id = auth.uid())
  ), e as (
    select id, nombre, rol, principal, avatar, vendido, ventas,
           coalesce(meta_fija, case when fac is not null and meta_mes > antes then round((meta_mes - antes) * fac, 2) end) meta,
           (meta_fija is null and fac is not null and meta_mes > antes) auto,
           case when fac is not null then meta_mes end meta_mes
      from e0
  )
  select coalesce(jsonb_agg(to_jsonb(e) order by e.nombre), '[]'::jsonb) into r
    from e where e.meta is not null or e.vendido > 0 or e.id = auth.uid();
  if adm then
    tm := (select monto from metas_venta where tipo = p_tipo);
    tv := (select coalesce(sum(total),0) from ventas where estado = 'completada' and created_at >= d0 and created_at < d1);
    if tm is null and fac is not null then
      select round((mv.monto - coalesce((select sum(total) from ventas where estado = 'completada' and created_at >= m0 and created_at < a0),0)) * fac, 2)
        into tm from metas_venta mv where mv.tipo = 'mes';
      if tm is not null and tm <= 0 then tm := null; end if;
      tauto := tm is not null;
    end if;
    select sum((x->>'meta')::numeric) into tsum from jsonb_array_elements(r) x where x->>'meta' is not null;
    if coalesce(tsum,0) > coalesce(tm,0) then tm := tsum; tsuma := true; tauto := false; end if;
    t := jsonb_build_object('meta', tm, 'vendido', tv, 'auto', tauto, 'suma', tsuma);
  end if;
  return jsonb_build_object('desde', d0, 'hasta', d1, 'quedan', quedan, 'tienda', t, 'equipo', r);
end $$;
revoke execute on function metas_avance(text) from public, anon;
grant execute on function metas_avance(text) to authenticated;
