-- Guías de envío con Boxful (pedido del dueño, 27 dic 2026; diseño «B · paso a paso»).
-- La guía se crea en Boxful a través del Worker «daymar-envios» (la contraseña de Boxful vive solo en Cloudflare).
-- Aquí se guarda el resultado: número de guía, paquetería, etiqueta, rastreo y estado. Se puede correr más de una vez.
create table if not exists envios (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid references ventas(id) on delete set null,
  proveedor text not null default 'boxful',
  entorno text not null default 'prueba' check (entorno in ('prueba','real')),
  shipment_id text,
  guia text not null,
  courier text,
  courier_id text,
  costo numeric(10,2),
  comision numeric(10,2),
  cod boolean not null default false,
  cod_monto numeric(10,2) not null default 0,
  label_url text,
  tracking_url text,
  estado text,
  estado_codigo int,
  cliente_nombre text,
  destino text,
  datos jsonb,
  creado_por uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  actualizado_en timestamptz
);
create index if not exists envios_venta_idx on envios (venta_id);
create index if not exists envios_fecha_idx on envios (created_at desc);
alter table envios enable row level security;
drop policy if exists ver_envios on envios;
create policy ver_envios on envios for select to authenticated using (es_usuario_activo());
-- se escribe solo con las funciones de abajo

-- Guarda la guía recién creada y anota la paquetería en la venta (para «Marcar entregado» / liquidaciones)
create or replace function guardar_envio(p_venta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not es_admin() then raise exception 'Solo un administrador puede crear guías'; end if;
  if coalesce(trim(p->>'guia'),'') = '' then raise exception 'Falta el número de guía'; end if;
  insert into envios (venta_id, entorno, shipment_id, guia, courier, courier_id, costo, comision, cod, cod_monto, label_url, tracking_url, estado, estado_codigo, cliente_nombre, destino, datos)
  values (p_venta, case when p->>'entorno' = 'real' then 'real' else 'prueba' end, p->>'shipment_id', trim(p->>'guia'), p->>'courier', p->>'courier_id',
          nullif(p->>'costo','')::numeric, nullif(p->>'comision','')::numeric, coalesce((p->>'cod')::boolean, false), coalesce(nullif(p->>'cod_monto','')::numeric, 0),
          p->>'label_url', p->>'tracking_url', coalesce(p->>'estado','Creado en sistema'), coalesce(nullif(p->>'estado_codigo','')::int, -1),
          p->>'cliente_nombre', p->>'destino', p->'datos')
  returning id into v_id;
  if p_venta is not null and coalesce(p->>'courier','') <> '' and coalesce(p->>'entorno','prueba') = 'real' then
    update ventas set empresa_envio = coalesce(nullif(empresa_envio,''), p->>'courier') where id = p_venta;
  end if;
  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'envios', 'crear',
            'Creó la guía ' || trim(p->>'guia') || coalesce(' (' || (p->>'courier') || ')', '') || case when p->>'entorno' = 'real' then '' else ' · prueba' end);
  return v_id;
end $$;
revoke execute on function guardar_envio(uuid, jsonb) from public, anon;
grant execute on function guardar_envio(uuid, jsonb) to authenticated;

-- Actualiza el estado de una guía (al consultar el rastreo)
create or replace function envio_estado(p_id uuid, p_estado text, p_codigo int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  update envios set estado = left(coalesce(p_estado, estado), 80), estado_codigo = coalesce(p_codigo, estado_codigo), actualizado_en = now() where id = p_id;
end $$;
revoke execute on function envio_estado(uuid, text, int) from public, anon;
grant execute on function envio_estado(uuid, text, int) to authenticated;
