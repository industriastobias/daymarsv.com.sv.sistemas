-- 119 · Saber a quién se envió cada factura (pedido del dueño, 28 dic 2026).
-- facturas.enviada_tienda_en = cuándo se envió solo al correo de la tienda (casilla sin marcar al vender).
alter table facturas add column if not exists enviada_tienda_en timestamptz;
create or replace function enviar_factura_tienda(p_factura uuid, p_asunto text, p_html text, p_pdf_b64 text, p_nombre text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare req bigint; v_copia text; v_num text;
begin
  if auth.uid() is null or not exists (select 1 from profiles where id = auth.uid()) then raise exception 'Sin permiso'; end if;
  select nullif(trim(coalesce(copia_a, '')), '') into v_copia from config_correo where id = 1;
  if v_copia is null then return null; end if;
  select 'F-' || lpad(numero::text, 6, '0') into v_num from facturas where id = p_factura;
  req := _correo_enviar(v_copia, p_asunto, p_html, p_pdf_b64, p_nombre, null, 'factura', v_num);
  update facturas set enviada_tienda_en = now() where id = p_factura;
  return req;
end $$;
revoke execute on function enviar_factura_tienda(uuid,text,text,text,text) from public, anon;
grant execute on function enviar_factura_tienda(uuid,text,text,text,text) to authenticated;
