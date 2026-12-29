-- 132 · «Venta de» muestra el código de 4 dígitos de cada persona (pedido del dueño 29 dic 2026)
drop function if exists equipo_vendedores();
create function equipo_vendedores() returns table (id uuid, nombre text, avatar text, rol text, codigo text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.avatar, p.rol, p.codigo from profiles p
   where p.activo and es_usuario_activo()
   order by (p.id = auth.uid()) desc, p.nombre
$$;
revoke execute on function equipo_vendedores() from public, anon;
grant execute on function equipo_vendedores() to authenticated;
