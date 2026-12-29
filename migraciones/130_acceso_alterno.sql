-- 130 · Entrar con un correo extra o un usuario corto (pedido del dueño 29 dic 2026).
-- Solo para el dueño y los administradores principales. Es la MISMA cuenta (misma contraseña, permisos e historial);
-- al iniciar sesión, si se escribe el correo extra o el usuario corto, el sistema usa el correo principal de esa cuenta.

create table if not exists accesos_alternos (
  alias text primary key,
  usuario_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table accesos_alternos enable row level security;
-- sin políticas: solo se usa a través de las funciones de abajo
revoke all on accesos_alternos from anon, authenticated;

-- Para la pantalla de inicio (sin sesión): ¿con qué correo principal entra este correo extra / usuario?
-- Devuelve null si no existe o si la cuenta está desactivada o ya no es dueño/principal.
create or replace function correo_para_entrar(p_alias text) returns text
language sql stable security definer set search_path = public as $$
  select u.email::text
  from accesos_alternos a
  join auth.users u on u.id = a.usuario_id
  join profiles p on p.id = a.usuario_id
  where a.alias = lower(btrim(coalesce(p_alias,'')))
    and p.activo and p.rol = 'admin'
    and (p.principal or lower(u.email) = 'aehtobias@gmail.com')
  limit 1
$$;
revoke all on function correo_para_entrar(text) from public;
grant execute on function correo_para_entrar(text) to anon, authenticated;

-- Lista para la pantalla de Usuarios (solo dueño o principales)
create or replace function accesos_alternos_lista() returns table(usuario_id uuid, alias text)
language sql stable security definer set search_path = public as $$
  select a.usuario_id, a.alias from accesos_alternos a where es_principal()
$$;
revoke all on function accesos_alternos_lista() from public;
grant execute on function accesos_alternos_lista() to authenticated;

-- Poner, cambiar o quitar (p_alias vacío) el correo extra / usuario corto.
-- El dueño lo pone a sí mismo o a cualquier principal; un principal solo a sí mismo.
create or replace function guardar_acceso_alterno(p_usuario uuid, p_alias text) returns text
language plpgsql security definer set search_path = public as $$
declare v text := lower(btrim(coalesce(p_alias,''))); pr profiles; em text;
begin
  if not es_principal() then raise exception 'Solo el dueño o un administrador principal'; end if;
  if p_usuario <> auth.uid() and not es_dueno() then raise exception 'Solo puedes cambiar tu propio acceso extra'; end if;
  select * into pr from profiles where id = p_usuario;
  if not found then raise exception 'No se encontró la cuenta'; end if;
  select email into em from auth.users where id = p_usuario;
  if not (pr.rol = 'admin' and pr.activo and (pr.principal or lower(em) = 'aehtobias@gmail.com')) then
    raise exception 'Solo el dueño y los administradores principales pueden tener un acceso extra';
  end if;
  if v = '' then
    delete from accesos_alternos where usuario_id = p_usuario;
    insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen) values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'accesos_alternos', 'editar', 'Quitó el acceso extra de ' || coalesce(pr.nombre,''));
    return null;
  end if;
  if length(v) < 3 or length(v) > 80 or v !~ '^[a-z0-9._+@-]+$' then
    raise exception 'Escribe un correo o un usuario de 3 a 80 letras, sin espacios';
  end if;
  if v like '%@%' and v !~ '^[^@]+@[^@]+\.[^@]+$' then raise exception 'Ese correo no es válido'; end if;
  if exists (select 1 from auth.users where lower(email) = v and id <> p_usuario) then
    raise exception 'Ese correo ya es de otra cuenta del sistema';
  end if;
  if lower(em) = v then raise exception 'Ese ya es su correo principal'; end if;
  if exists (select 1 from accesos_alternos where alias = v and usuario_id <> p_usuario) then
    raise exception 'Ese correo o usuario ya lo usa otra persona';
  end if;
  insert into accesos_alternos(alias, usuario_id) values (v, p_usuario)
    on conflict (usuario_id) do update set alias = excluded.alias, created_at = now();
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen) values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'accesos_alternos', 'editar', 'Puso «' || v || '» como acceso extra de ' || coalesce(pr.nombre,''));
  return v;
end $$;
revoke all on function guardar_acceso_alterno(uuid, text) from public;
grant execute on function guardar_acceso_alterno(uuid, text) to authenticated;
