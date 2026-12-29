-- 136 · Ligar una guía de Boxful que ya está en el sistema a un pedido de Pendientes (pedido del dueño 29 dic 2026).
-- Las guías nuevas se ligan con guardar_envio(p_venta, ...); esta función es para las que se agregaron antes sin pedido.
create or replace function ligar_envio_venta(p_envio uuid, p_venta uuid, p_costo numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare e envios%rowtype; v_num integer;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ligar guías'; end if;
  select * into e from envios where id = p_envio for update;
  if not found then raise exception 'La guía no existe'; end if;
  if e.venta_id is not null and e.venta_id <> p_venta then
    select numero into v_num from ventas where id = e.venta_id;
    raise exception 'Esa guía ya está ligada a otro pedido (venta #%)', coalesce(v_num::text, '?');
  end if;
  select numero into v_num from ventas where id = p_venta;
  if v_num is null then raise exception 'El pedido no existe'; end if;
  update envios set venta_id = p_venta,
         costo = coalesce(case when p_costo is not null and p_costo >= 0 then round(p_costo, 2) end, costo),
         actualizado_en = now()
   where id = e.id;
  if e.entorno = 'real' and coalesce(e.courier,'') <> '' then
    update ventas set empresa_envio = coalesce(nullif(empresa_envio,''), e.courier) where id = p_venta;
  end if;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'envios', 'editar',
            'Ligó la guía ' || e.guia || ' a la venta #' || v_num);
end $$;
revoke execute on function ligar_envio_venta(uuid, uuid, numeric) from public, anon;
grant execute on function ligar_envio_venta(uuid, uuid, numeric) to authenticated;
