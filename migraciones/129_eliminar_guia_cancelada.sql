-- 129 · Eliminar guías canceladas de la lista de Guías (pedido del dueño, 28 dic 2026: «deslizar para eliminar» como en el correo).
-- Solo administradores y solo guías canceladas (código 5) o de prueba; queda anotado en Actividad.
create or replace function eliminar_envio(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e envios%rowtype;
begin
  if not es_admin() then raise exception 'Solo un administrador puede eliminar guías'; end if;
  select * into e from envios where id = p_id;
  if not found then raise exception 'La guía ya no existe'; end if;
  if coalesce(e.estado_codigo, -1) <> 5 and e.entorno <> 'prueba' then
    raise exception 'Solo se pueden eliminar guías canceladas';
  end if;
  delete from envios where id = p_id;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'envios', 'eliminar',
            'Eliminó la guía ' || e.guia || coalesce(' (' || e.courier || ')', '') || coalesce(' de ' || e.cliente_nombre, ''));
end $$;
revoke execute on function eliminar_envio(uuid) from public, anon;
grant execute on function eliminar_envio(uuid) to authenticated;
