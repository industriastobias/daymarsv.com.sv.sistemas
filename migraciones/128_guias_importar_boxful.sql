-- 128 · Agregar al sistema guías creadas directamente en app.goboxful.com (pedido del dueño, 28 dic 2026).
-- guardar_envio ahora acepta la fecha real de la guía (p->>'fecha') y no deja repetir una guía que ya está.
create or replace function guardar_envio(p_venta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_fecha timestamptz;
begin
  if not es_admin() then raise exception 'Solo un administrador puede crear guías'; end if;
  if coalesce(trim(p->>'guia'),'') = '' then raise exception 'Falta el número de guía'; end if;
  if exists (select 1 from envios where guia = trim(p->>'guia') and coalesce(estado_codigo, -1) <> 5) then
    raise exception 'Esa guía ya está en el sistema';
  end if;
  begin v_fecha := nullif(p->>'fecha','')::timestamptz; exception when others then v_fecha := null; end;
  if v_fecha is null or v_fecha > now() + interval '1 day' then v_fecha := now(); end if;
  insert into envios (venta_id, entorno, shipment_id, guia, courier, courier_id, costo, comision, cod, cod_monto, label_url, tracking_url, estado, estado_codigo, cliente_nombre, destino, datos, created_at)
  values (p_venta, case when p->>'entorno' = 'real' then 'real' else 'prueba' end, p->>'shipment_id', trim(p->>'guia'), p->>'courier', p->>'courier_id',
          nullif(p->>'costo','')::numeric, nullif(p->>'comision','')::numeric, coalesce((p->>'cod')::boolean, false), coalesce(nullif(p->>'cod_monto','')::numeric, 0),
          p->>'label_url', p->>'tracking_url', coalesce(p->>'estado','Creado en sistema'), coalesce(nullif(p->>'estado_codigo','')::int, -1),
          p->>'cliente_nombre', p->>'destino', p->'datos', v_fecha)
  returning id into v_id;
  if p_venta is not null and coalesce(p->>'courier','') <> '' and coalesce(p->>'entorno','prueba') = 'real' then
    update ventas set empresa_envio = coalesce(nullif(empresa_envio,''), p->>'courier') where id = p_venta;
  end if;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'envios', 'crear',
            case when coalesce((p->'datos'->>'importada')::boolean, false) then 'Agregó la guía de Boxful ' else 'Creó la guía ' end
            || trim(p->>'guia') || coalesce(' (' || (p->>'courier') || ')', '') || case when p->>'entorno' = 'real' then '' else ' · prueba' end);
  return v_id;
end $$;
revoke execute on function guardar_envio(uuid, jsonb) from public, anon;
grant execute on function guardar_envio(uuid, jsonb) to authenticated;
