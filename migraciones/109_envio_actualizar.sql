-- 109 · Guías Boxful: completar el número de guía cuando Boxful lo asigna después de crearla
-- (en la cuenta de prueba Boxful a veces responde sin «shipmentNumber»; se guarda con su id y luego se completa)
create or replace function envio_actualizar(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede actualizar guías'; end if;
  update envios set
    guia         = coalesce(nullif(trim(p->>'guia'), ''), guia),
    label_url    = coalesce(nullif(p->>'label_url', ''), label_url),
    tracking_url = coalesce(nullif(p->>'tracking_url', ''), tracking_url),
    courier      = coalesce(nullif(p->>'courier', ''), courier),
    datos        = case when nullif(trim(p->>'guia'), '') is not null then coalesce(datos, '{}'::jsonb) - 'sin_numero' else datos end,
    actualizado_en = now()
  where id = p_id;
end $$;
revoke execute on function envio_actualizar(uuid, jsonb) from public, anon;
grant execute on function envio_actualizar(uuid, jsonb) to authenticated;
