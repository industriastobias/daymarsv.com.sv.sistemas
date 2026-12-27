-- Eliminar una devolución o cambio (solo administrador principal). Pedido del dueño, 27 dic 2026.
-- p_inventario = true: también deshace lo que la devolución movió en el inventario
--   (lo que volvió al stock se resta y lo que se entregó a cambio se regresa), y queda anotado en el Kardex.
-- p_inventario = false: solo quita el registro (el inventario se queda como está).
-- Al quitarla deja de contar en Devoluciones, Finanzas y el cierre de caja. Se puede correr más de una vez.
create or replace function eliminar_devolucion(p_id uuid, p_inventario boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare d devoluciones%rowtype; it record; v_stock int;
begin
  if not es_principal() then raise exception 'Solo el administrador principal puede eliminar devoluciones'; end if;
  select * into d from devoluciones where id = p_id for update;
  if not found then raise exception 'La devolución ya no existe'; end if;
  if p_inventario then
    for it in select * from devolucion_items where devolucion_id = d.id and regresa_stock and producto_id is not null loop
      if it.direccion = 'entra' then
        select stock into v_stock from productos where id = it.producto_id for update;
        if v_stock is null then continue; end if;
        if v_stock < it.cantidad then raise exception 'No hay suficiente stock de "%" para deshacer la devolución (ya se vendió). Elimínala sin deshacer el inventario.', coalesce(it.nombre,'producto'); end if;
        update productos set stock = stock - it.cantidad where id = it.producto_id returning stock into v_stock;
        insert into movimientos_stock (producto_id, tipo, cantidad, stock_resultante, nota, venta_id, usuario_id)
          values (it.producto_id, 'salida', -it.cantidad, v_stock, 'Se eliminó la devolución #' || d.numero || ' de la venta #' || coalesce(d.venta_numero::text,'—'), d.venta_id, auth.uid());
      else
        if it.variante_id is not null then perform _var_mover(it.variante_id, it.cantidad); end if;
        update productos set stock = stock + it.cantidad where id = it.producto_id returning stock into v_stock;
        if v_stock is null then continue; end if;
        insert into movimientos_stock (producto_id, tipo, cantidad, stock_resultante, nota, venta_id, usuario_id)
          values (it.producto_id, 'entrada', it.cantidad, v_stock, 'Se eliminó el cambio #' || d.numero || ' de la venta #' || coalesce(d.venta_numero::text,'—'), d.venta_id, auth.uid());
      end if;
    end loop;
  end if;
  delete from devolucion_items where devolucion_id = d.id;
  delete from devoluciones where id = d.id;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'devoluciones', 'eliminar',
            'Eliminó ' || case when d.tipo = 'cambio' then 'el cambio' else 'la devolución' end || ' #' || d.numero || ' de la venta #' || coalesce(d.venta_numero::text,'—')
            || case when p_inventario then ' y deshizo el inventario' else ' (sin tocar el inventario)' end);
end $$;
revoke execute on function eliminar_devolucion(uuid, boolean) from public, anon;
grant execute on function eliminar_devolucion(uuid, boolean) to authenticated;
