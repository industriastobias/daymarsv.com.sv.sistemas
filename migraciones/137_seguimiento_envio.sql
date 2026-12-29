-- 137 · El seguimiento de la tienda («Consultar mi pedido») muestra con qué empresa se envió y el número de guía
-- (pedido del dueño 29 dic 2026). Solo guías reales y no canceladas; si no hay guía, la empresa de envío de la venta.
create or replace function _envio_publico(p_venta uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_venta is null then null else coalesce(
    (select jsonb_build_object('envia', jsonb_strip_nulls(jsonb_build_object('empresa', nullif(e.courier,''), 'guia', e.guia, 'rastreo', nullif(e.tracking_url,''))))
       from envios e where e.venta_id = p_venta and e.entorno = 'real' and coalesce(e.estado_codigo,-1) <> 5
       order by e.created_at desc limit 1),
    (select jsonb_build_object('envia', jsonb_build_object('empresa', v.empresa_envio))
       from ventas v where v.id = p_venta and coalesce(v.empresa_envio,'') <> '')) end
$$;
revoke execute on function _envio_publico(uuid) from public, anon, authenticated;

create or replace function tienda_pedido_estado(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p pedidos_linea%rowtype; v ventas%rowtype; v_c text; v_est text; v_vest text; v_vseg text; v_vtipo text; v_vab numeric; v_vpen numeric; v_it jsonb;
  rs reservas%rowtype; v_env jsonb;
begin
  v_c := upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_c) not in (8, 10) then return null; end if;
  select * into p from pedidos_linea where replace(codigo,'-','') = v_c;
  if found then
    if p.venta_id is not null then select estado, seguimiento, tipo, abonado, pendiente_monto into v_vest, v_vseg, v_vtipo, v_vab, v_vpen from ventas where id = p.venta_id; end if;
    if p.preventa and p.estado = 'aceptado' then select * into rs from reservas where pedido_linea_id = p.id order by created_at desc limit 1; end if;
    v_est := case
      when p.estado = 'nuevo' then 'recibido'
      when p.estado = 'aceptado' and rs.id is not null and rs.cancelada_en is not null and p.venta_id is null then 'cancelado'
      when p.estado = 'aceptado' and rs.id is not null and rs.entregada_en is null and rs.cancelada_en is null then 'preventa'
      when p.estado = 'aceptado' and rs.id is not null and p.venta_id is null and rs.entregada_en is not null then 'entregado'
      when p.estado = 'aceptado' and v_vest = 'completada' then 'entregado'
      when p.estado = 'aceptado' and v_vest = 'anulada' then 'cancelado'
      when p.estado = 'aceptado' and coalesce(p.seguimiento, v_vseg) is not null then coalesce(p.seguimiento, v_vseg)
      when p.estado = 'aceptado' and v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then 'pago_pendiente'
      when p.estado = 'aceptado' then 'aceptado'
      when coalesce(p.nota,'') like '%Vencido autom%' then 'vencido'
      else 'rechazado' end;
    select coalesce(jsonb_agg(jsonb_build_object('nombre', i->>'nombre', 'cantidad', (i->>'cantidad')::int, 'precio', (i->>'precio')::numeric)), '[]'::jsonb)
      into v_it from jsonb_array_elements(p.items) i;
    v_env := _envio_publico(p.venta_id);
    return coalesce(v_env, '{}'::jsonb) || jsonb_build_object('codigo', p.codigo, 'estado', v_est, 'creado', p.created_at, 'actualizado', coalesce(p.seguimiento_en, p.atendido_en),
      'items', v_it, 'envio', p.envio, 'total', p.total,
      'saldo', case when v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then coalesce(v_vpen, 0)
                    when v_est = 'preventa' then greatest(rs.precio_total - rs.monto_pagado, 0) end,
      'abonado', case when v_vest = 'pendiente' and v_vtipo = 'cobro_pendiente' then coalesce(v_vab, 0)
                      when v_est = 'preventa' then rs.monto_pagado end,
      'llega', case when v_est = 'preventa' then (select max(pp.preventa_llega) from productos pp
                     where pp.id in (select (x->>'producto_id')::uuid from jsonb_array_elements(coalesce(rs.items,'[]'::jsonb)) x)) end);
  end if;
  select * into v from ventas where replace(codigo,'-','') = v_c;
  if not found then return null; end if;
  v_est := case
    when v.estado = 'anulada' then 'cancelado'
    when v.estado = 'completada' then 'entregado'
    when v.seguimiento is not null then v.seguimiento
    when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then 'pago_pendiente'
    else 'aceptado' end;
  select coalesce(jsonb_agg(jsonb_build_object('nombre', vi.nombre, 'cantidad', vi.cantidad, 'precio', vi.precio_unit)), '[]'::jsonb)
    into v_it from venta_items vi where vi.venta_id = v.id;
  v_env := _envio_publico(v.id);
  return coalesce(v_env, '{}'::jsonb) || jsonb_build_object('codigo', v.codigo, 'estado', v_est, 'creado', v.created_at, 'actualizado', v.seguimiento_en,
    'items', v_it, 'envio', greatest(round(coalesce(v.total,0) - coalesce(v.subtotal,0), 2), 0), 'total', v.total,
    'saldo', case when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then coalesce(v.pendiente_monto, 0) end,
    'abonado', case when v.estado = 'pendiente' and v.tipo = 'cobro_pendiente' then coalesce(v.abonado, 0) end);
end $$;
revoke execute on function tienda_pedido_estado(text) from public;
grant execute on function tienda_pedido_estado(text) to anon, authenticated;
