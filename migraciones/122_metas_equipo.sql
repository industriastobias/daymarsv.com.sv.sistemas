-- 122 · Metas por persona (diseño «C2 · Ranking sin colores», elegido por el dueño el 28 dic 2026)
-- Cada persona del equipo puede tener meta por día, semana y mes; la tienda también (metas_venta).
-- El avance se calcula con las ventas completadas que hizo cada persona (ventas.usuario_id).

alter table metas_venta drop constraint if exists metas_venta_tipo_check;
alter table metas_venta add constraint metas_venta_tipo_check check (tipo in ('dia','semana','mes'));

create table if not exists metas_usuario (
  usuario_id uuid not null references profiles(id) on delete cascade,
  tipo text not null check (tipo in ('dia','semana','mes')),
  monto numeric(12,2) not null check (monto > 0),
  actualizado timestamptz not null default now(),
  primary key (usuario_id, tipo)
);
alter table metas_usuario enable row level security;
drop policy if exists metas_usuario_leer on metas_usuario;
create policy metas_usuario_leer on metas_usuario for select to authenticated using (usuario_id = auth.uid() or es_admin());

create or replace function guardar_meta_venta(p_tipo text, p_monto numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar las metas'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  if coalesce(p_monto, -1) < 0 then raise exception 'Monto inválido'; end if;
  insert into metas_venta (tipo, monto, actualizado) values (p_tipo, round(p_monto, 2), now())
  on conflict (tipo) do update set monto = excluded.monto, actualizado = now();
end $$;
revoke execute on function guardar_meta_venta(text, numeric) from public, anon;
grant execute on function guardar_meta_venta(text, numeric) to authenticated;

-- Poner o quitar (monto 0) la meta de una persona: solo el dueño o un principal
create or replace function guardar_meta_usuario(p_usuario uuid, p_tipo text, p_monto numeric) returns void
language plpgsql security definer set search_path = public as $$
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
end $$;
revoke execute on function guardar_meta_usuario(uuid, text, numeric) from public, anon;
grant execute on function guardar_meta_usuario(uuid, text, numeric) to authenticated;

-- Avance del periodo (hora de El Salvador). Administradores: tienda + todo el equipo; vendedores: solo su fila.
create or replace function metas_avance(p_tipo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  loc timestamp := now() at time zone tz;
  d0 timestamptz; d1 timestamptz; adm boolean := es_admin(); r jsonb; t jsonb;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;
  d0 := date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc) at time zone tz;
  d1 := (date_trunc(case p_tipo when 'dia' then 'day' when 'semana' then 'week' else 'month' end, loc)
         + case p_tipo when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end) at time zone tz;
  with v as (
    select usuario_id, sum(total) tot, count(*) n from ventas
     where estado = 'completada' and created_at >= d0 and created_at < d1 group by usuario_id
  ), e as (
    select p.id, p.nombre, p.rol, coalesce(p.principal,false) principal, p.avatar,
           (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = p_tipo) meta,
           coalesce(v.tot,0) vendido, coalesce(v.n,0) ventas
      from profiles p left join v on v.usuario_id = p.id
     where p.activo and (adm or p.id = auth.uid())
  )
  select coalesce(jsonb_agg(to_jsonb(e) order by e.nombre), '[]'::jsonb) into r
    from e where e.meta is not null or e.vendido > 0 or e.id = auth.uid();
  if adm then
    t := jsonb_build_object('meta', (select monto from metas_venta where tipo = p_tipo),
                            'vendido', (select coalesce(sum(total),0) from ventas where estado = 'completada' and created_at >= d0 and created_at < d1));
  end if;
  return jsonb_build_object('desde', d0, 'hasta', d1, 'tienda', t, 'equipo', r);
end $$;
revoke execute on function metas_avance(text) from public, anon;
grant execute on function metas_avance(text) to authenticated;

-- Para la ventana «Poner metas»: todo el equipo activo con sus metas
create or replace function metas_equipo() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not es_admin() then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nombre', p.nombre, 'rol', p.rol, 'principal', coalesce(p.principal,false), 'avatar', p.avatar,
    'dia', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'dia'),
    'semana', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'semana'),
    'mes', (select monto from metas_usuario m where m.usuario_id = p.id and m.tipo = 'mes')) order by p.nombre), '[]'::jsonb) end
  from profiles p where p.activo
$$;
revoke execute on function metas_equipo() from public, anon;
grant execute on function metas_equipo() to authenticated;
