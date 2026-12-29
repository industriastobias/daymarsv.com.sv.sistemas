-- 135 · Apartar también productos que ya están en el sistema con unidades (pedido del dueño 29 dic 2026).
-- Antes solo se podían apartar productos en preventa. No se aparta más de lo que hay libre.
create or replace function crear_apartado_preventa(p_producto uuid, p_variante uuid default null, p_cantidad integer default 1,
  p_cliente_id uuid default null, p_nombre text default null, p_telefono text default null,
  p_abono numeric default 0, p_metodo text default 'Efectivo', p_nota text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_st integer; v_apv integer := 0; pr record; vv record; v_ap integer; v_cid uuid; v_nom text; v_tel text; v_precio numeric; v_total numeric; v_id uuid; v_nombre_item text; v_foto text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if coalesce(p_cantidad,0) < 1 or p_cantidad > 99 then raise exception 'Cantidad inválida'; end if;
  perform pg_advisory_xact_lock(hashtext('daymar_preventa'));
  select id, nombre, precio_venta, descuento_pct, preventa, preventa_limite, preventa_llega, foto_url, stock into pr from productos where id = p_producto and activo;
  if pr.id is null then raise exception 'El producto no existe'; end if;
  v_nombre_item := pr.nombre; v_foto := nullif(pr.foto_url,'');
  if p_variante is not null then
    select id, nombre, foto_url into vv from producto_variantes where id = p_variante and producto_id = pr.id;
    if vv.id is null then raise exception 'La variante elegida ya no existe'; end if;
    v_nombre_item := pr.nombre || ' – ' || vv.nombre; v_foto := coalesce(nullif(vv.foto_url,''), v_foto);
  end if;
  if not pr.preventa then
    -- producto con unidades en el sistema: no se aparta más de lo que hay (menos lo ya apartado)
    select coalesce(sum(cant),0) into v_ap from _preventa_apartadas() where producto_id = pr.id;
    if p_variante is not null then
      select stock into v_st from producto_variantes where id = p_variante;
      select coalesce(sum(greatest(coalesce((i.value->>'cantidad')::integer,0),0)),0) into v_apv
        from reservas r cross join lateral jsonb_array_elements(coalesce(r.items,'[]'::jsonb)) i(value)
       where r.preventa and r.cancelada_en is null and r.entregada_en is null and i.value->>'variante_id' = p_variante::text;
      if coalesce(v_st,0) - v_apv < p_cantidad then raise exception 'No hay suficientes unidades de %: quedan % libres', v_nombre_item, greatest(coalesce(v_st,0) - v_apv, 0); end if;
    end if;
    if coalesce(pr.stock,0) - v_ap < p_cantidad then raise exception 'No hay suficientes unidades de %: quedan % libres', pr.nombre, greatest(coalesce(pr.stock,0) - v_ap, 0); end if;
  elsif pr.preventa_limite is not null then
    select coalesce(sum(cant),0) into v_ap from _preventa_apartadas() where producto_id = pr.id;
    if v_ap + p_cantidad > pr.preventa_limite then raise exception 'La preventa de % ya no tiene cupo (quedan %)', pr.nombre, greatest(pr.preventa_limite - v_ap, 0); end if;
  end if;
  v_tel := nullif(left(regexp_replace(coalesce(p_telefono,''), '[^0-9+]', '', 'g'), 20), '');
  if p_cliente_id is not null then select id, nombre, coalesce(v_tel, telefono) into v_cid, v_nom, v_tel from clientes where id = p_cliente_id; end if;
  if v_cid is null then
    v_nom := nullif(trim(coalesce(p_nombre,'')), '');
    if v_nom is null then raise exception 'Escribe el nombre del cliente'; end if;
    if v_tel is not null then select id into v_cid from clientes where telefono = v_tel limit 1; end if;
    if v_cid is null then insert into clientes (nombre, telefono, notas) values (left(v_nom,100), v_tel, 'Creado desde Preventa') returning id into v_cid; end if;
  end if;
  v_precio := round(pr.precio_venta * (1 - coalesce(pr.descuento_pct,0) / 100), 2);
  v_total := round(v_precio * p_cantidad, 2);
  if v_total <= 0 then raise exception 'El producto no tiene precio'; end if;
  if coalesce(p_abono,0) < 0 or coalesce(p_abono,0) > v_total then raise exception 'El pago debe estar entre $0 y $%', to_char(v_total, 'FM999990.00'); end if;
  insert into reservas (cliente_nombre, telefono, producto, imagen_url, precio_total, monto_pagado, notas, vence, preventa, items, cliente_id)
  values (left(v_nom,120), v_tel, left(p_cantidad || '× ' || v_nombre_item, 300), v_foto, v_total, 0,
          left(coalesce(nullif(trim(p_nota),''), case when pr.preventa then 'Preventa · apartado manual' else 'Apartado · producto en stock' end), 300),
          case when pr.preventa and pr.preventa_llega is not null then pr.preventa_llega + 30 end, true,
          jsonb_build_array(jsonb_build_object('producto_id', pr.id, 'variante_id', p_variante, 'cantidad', p_cantidad, 'nombre', v_nombre_item, 'precio', v_precio)), v_cid)
  returning id into v_id;
  if coalesce(p_abono,0) > 0 then
    insert into reserva_abonos (reserva_id, monto, metodo, nota)
    values (v_id, round(p_abono,2), case when p_metodo in ('Efectivo','Transferencia','Tarjeta') then p_metodo else 'Efectivo' end, 'Primer pago');
  end if;
  return v_id;
end $$;
revoke execute on function crear_apartado_preventa(uuid, uuid, integer, uuid, text, text, numeric, text, text) from public, anon;
grant execute on function crear_apartado_preventa(uuid, uuid, integer, uuid, text, text, numeric, text, text) to authenticated;
