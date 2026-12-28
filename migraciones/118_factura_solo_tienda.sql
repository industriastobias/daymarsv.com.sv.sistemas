-- 118 · Factura solo para la tienda (pedido del dueño, 28 dic 2026).
-- Si al vender se quita la casilla «Emitir factura y enviarla a …», la factura se emite
-- y se envía solo al correo de la tienda (config_correo.copia_a), nunca al cliente.
-- No marca la factura como enviada al cliente (correo_enviado_en queda igual).
create or replace function enviar_factura_tienda(p_factura uuid, p_asunto text, p_html text, p_pdf_b64 text, p_nombre text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare req bigint; v_copia text; v_num text;
begin
  if auth.uid() is null or not exists (select 1 from profiles where id = auth.uid()) then raise exception 'Sin permiso'; end if;
  select nullif(trim(coalesce(copia_a, '')), '') into v_copia from config_correo where id = 1;
  if v_copia is null then return null; end if;
  select 'F-' || lpad(numero::text, 6, '0') into v_num from facturas where id = p_factura;
  req := _correo_enviar(v_copia, p_asunto, p_html, p_pdf_b64, p_nombre, null, 'factura', v_num);
  return req;
end $$;
revoke execute on function enviar_factura_tienda(uuid,text,text,text,text) from public, anon;
grant execute on function enviar_factura_tienda(uuid,text,text,text,text) to authenticated;
