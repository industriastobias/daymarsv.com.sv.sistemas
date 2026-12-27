-- 110 · Anular/eliminar una venta que tiene productos de «venta rápida» (sin producto en el inventario).
-- Antes fallaba con «null value in column producto_id of relation movimientos_stock»: ahora esos
-- productos se saltan (no tienen stock que devolver) y los demás regresan al inventario como siempre.
create or replace function anular_venta(p_venta uuid) returns void
language plpgsql security definer set search_path = public as $$
declare it record; v_stock integer;
begin
  if not es_admin() then raise exception 'Solo un administrador puede anular ventas'; end if;
  if exists (select 1 from devoluciones where venta_id = p_venta) then
    raise exception 'Esta venta ya tiene devoluciones o cambios: no se puede anular. Puedes eliminarla si fue un error.'; end if;
  perform 1 from ventas where id = p_venta and estado in ('completada','pendiente') for update;
  if not found then raise exception 'La venta no existe o ya fue anulada'; end if;
  for it in select producto_id, cantidad from venta_items where venta_id = p_venta and producto_id is not null loop
    update productos set stock = stock + it.cantidad where id = it.producto_id returning stock into v_stock;
    if not found then continue; end if;  -- el producto ya no existe en el inventario
    insert into movimientos_stock (producto_id, tipo, cantidad, stock_resultante, nota, venta_id, usuario_id)
      values (it.producto_id, 'devolucion', it.cantidad, v_stock, 'Venta anulada', p_venta, auth.uid());
  end loop;
  update facturas set estado = 'anulada' where p_venta = any(venta_ids) and estado = 'emitida';
  update ventas set estado = 'anulada', anulada_por = auth.uid(), anulada_en = now() where id = p_venta;
end $$;
revoke execute on function anular_venta(uuid) from public, anon;
grant execute on function anular_venta(uuid) to authenticated;
