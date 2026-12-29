-- 131 · Código de identificación de 4 dígitos para cada persona del equipo y
--       el dueño (o un principal) puede cambiar el nombre y la foto de los demás (pedido del dueño 29 dic 2026).

alter table profiles add column if not exists codigo text;

-- Número al azar de 4 dígitos (1000–9999) que nadie más tenga
create or replace function codigo_equipo_nuevo() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text; n int := 0;
begin
  loop
    c := (1000 + floor(random() * 9000))::int::text;
    exit when not exists (select 1 from profiles where codigo = c);
    n := n + 1;
    if n > 200 then raise exception 'No quedan códigos libres'; end if;
  end loop;
  return c;
end $$;

-- A las cuentas que ya existen
do $$ declare r record; begin
  for r in select id from profiles where codigo is null loop
    update profiles set codigo = codigo_equipo_nuevo() where id = r.id;
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_codigo_4') then
    alter table profiles add constraint profiles_codigo_4 check (codigo ~ '^[0-9]{4}$');
  end if;
end $$;
create unique index if not exists profiles_codigo_uq on profiles(codigo);

-- A las cuentas nuevas se les pone solo
create or replace function profiles_codigo_auto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.codigo is null or new.codigo !~ '^[0-9]{4}$' then new.codigo := codigo_equipo_nuevo(); end if;
  return new;
end $$;
drop trigger if exists profiles_codigo_auto on profiles;
create trigger profiles_codigo_auto before insert on profiles for each row execute function profiles_codigo_auto();

-- El código no se cambia a mano (solo lo pone el sistema)
create or replace function profiles_codigo_fijo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.codigo is not null and new.codigo is distinct from old.codigo then new.codigo := old.codigo; end if;
  return new;
end $$;
drop trigger if exists profiles_codigo_fijo on profiles;
create trigger profiles_codigo_fijo before update on profiles for each row execute function profiles_codigo_fijo();

-- Cambiar nombre y foto de otra persona del equipo.
-- Dueño o principal; nadie cambia la cuenta del dueño (salvo él mismo) y solo el dueño cambia a otro principal.
create or replace function editar_perfil_equipo(p_id uuid, p_nombre text, p_avatar text default null, p_quitar_avatar boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare pr profiles; em text;
begin
  if not es_principal() then raise exception 'Solo el dueño o un administrador principal'; end if;
  select * into pr from profiles where id = p_id;
  if not found then raise exception 'No se encontró la cuenta'; end if;
  select lower(email) into em from auth.users where id = p_id;
  if em = 'aehtobias@gmail.com' and p_id <> auth.uid() then raise exception 'Nadie puede cambiar la cuenta del dueño'; end if;
  if pr.principal and p_id <> auth.uid() and not es_dueno() then raise exception 'Solo el dueño cambia a otro principal'; end if;
  if p_nombre is null or length(btrim(p_nombre)) < 1 or length(btrim(p_nombre)) > 60 then
    raise exception 'El nombre debe tener entre 1 y 60 caracteres'; end if;
  if p_avatar is not null and (left(p_avatar, 11) <> 'data:image/' or length(p_avatar) > 300000) then
    raise exception 'La foto no es válida o es demasiado grande'; end if;
  update profiles
     set nombre = btrim(p_nombre),
         avatar = case when p_quitar_avatar then null when p_avatar is not null then p_avatar else avatar end
   where id = p_id;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'profiles', 'editar',
            'Cambió ' || case when p_avatar is not null or p_quitar_avatar then 'el nombre o la foto' else 'el nombre' end
            || ' de ' || coalesce(pr.nombre,'') || case when pr.nombre is distinct from btrim(p_nombre) then ' → ' || btrim(p_nombre) else '' end);
end $$;
revoke all on function editar_perfil_equipo(uuid, text, text, boolean) from public, anon;
grant execute on function editar_perfil_equipo(uuid, text, text, boolean) to authenticated;
