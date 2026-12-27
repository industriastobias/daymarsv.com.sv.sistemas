-- 111 · Pedidos en línea: asignar un cliente (existente o nuevo) a un pedido que llegó sin nombre.
-- Actualiza los datos del pedido y, si ya se aceptó, también la venta y el apartado de preventa ligados.
create or replace function asignar_cliente_pedido_linea(p_id uuid, p_cliente uuid, p_nuevo jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_cid uuid; c record; pl record; v_nom text;
begin
  if not es_admin() then raise exception 'Solo un administrador puede asignar clientes a pedidos'; end if;
  select id, venta_id into pl from pedidos_linea where id = p_id for update;
  if not found then raise exception 'El pedido no existe'; end if;
  if p_cliente is not null then
    v_cid := p_cliente;
  else
    v_nom := nullif(trim(coalesce(p_nuevo->>'nombre','')), '');
    if v_nom is null then raise exception 'Escribe el nombre del cliente'; end if;
    insert into clientes (nombre, telefono, correo, direccion, notas, creado_por)
      values (left(v_nom,100), nullif(trim(coalesce(p_nuevo->>'telefono','')),''), nullif(lower(trim(coalesce(p_nuevo->>'correo',''))),''),
              nullif(trim(coalesce(p_nuevo->>'direccion','')),''), 'Creado desde Pedidos en línea', auth.uid())
      returning id into v_cid;
  end if;
  select id, nombre, telefono, correo, direccion, coalesce(generico,false) generico into c from clientes where id = v_cid;
  if not found then raise exception 'El cliente no existe'; end if;
  update pedidos_linea set cliente_nombre = c.nombre,
    cliente_telefono  = coalesce(nullif(c.telefono,''), cliente_telefono),
    cliente_correo    = coalesce(nullif(c.correo,''), cliente_correo),
    cliente_direccion = coalesce(nullif(c.direccion,''), cliente_direccion)
  where id = p_id;
  if pl.venta_id is not null then
    update ventas set cliente_id = c.id, cliente_nombre = c.nombre where id = pl.venta_id;
  end if;
  update reservas set cliente_id = c.id, cliente_nombre = c.nombre where pedido_linea_id = p_id;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'pedidos_linea', 'editar',
            'Asignó el cliente ' || c.nombre || ' a un pedido en línea');
  return c.id;
end $$;
revoke execute on function asignar_cliente_pedido_linea(uuid, uuid, jsonb) from public, anon;
grant execute on function asignar_cliente_pedido_linea(uuid, uuid, jsonb) to authenticated;
