-- 126 · «Venta de»: un solo punto de venta, la venta se le cuenta a cualquier persona del equipo
-- (pedido del dueño, 28 dic 2026). Al vender se elige el vendedor y la venta queda a su nombre (ventas.usuario_id),
-- así suma a su meta, a su Historial y a su columna Vendedor.

-- Lista del equipo para elegir (nombre y foto; sin correos). Cualquier usuario activo la puede ver.
create or replace function equipo_vendedores() returns table (id uuid, nombre text, avatar text, rol text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.avatar, p.rol from profiles p
   where p.activo and es_usuario_activo()
   order by (p.id = auth.uid()) desc, p.nombre
$$;
revoke execute on function equipo_vendedores() from public, anon;
grant execute on function equipo_vendedores() to authenticated;

-- Pasa la venta a otra persona. Administradores: cualquier venta. Los demás: solo una venta que ellos mismos
-- acaban de registrar (últimos 15 minutos).
create or replace function asignar_vendedor_venta(p_venta uuid, p_usuario uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v record; antes text; nuevo text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select id, usuario_id, created_at into v from ventas where id = p_venta;
  if not found then raise exception 'Esa venta no existe'; end if;
  if not es_admin() and (v.usuario_id is distinct from auth.uid() or v.created_at < now() - interval '15 minutes') then
    raise exception 'Solo puedes asignar una venta que acabas de registrar';
  end if;
  if not exists (select 1 from profiles where id = p_usuario and activo) then raise exception 'Esa persona no está activa'; end if;
  if v.usuario_id is not distinct from p_usuario then return; end if;
  update ventas set usuario_id = p_usuario where id = p_venta;
end $$;
revoke execute on function asignar_vendedor_venta(uuid, uuid) from public, anon;
grant execute on function asignar_vendedor_venta(uuid, uuid) to authenticated;
