-- 156 · Arreglos de seguridad 3 y 4 de la auditoría (pedido del dueño 30 dic 2026)
-- 3 · Correos: solo cuentas ACTIVAS pueden enviar; un vendedor solo puede escribir a clientes registrados,
--     al correo de la factura o al correo de la tienda; límite de envíos por hora.
-- 4 · Invitaciones: una invitación ya usada no sirve para registrarse otra vez, ni se puede registrar un correo
--     que ya tuvo cuenta; al desactivar una cuenta se cierran todas sus sesiones.

-- ---------- 3 · correos ----------
create or replace function _correo_puede(p_para text, p_factura uuid default null) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_mail text := lower(trim(coalesce(p_para,''))); n integer; lim integer;
begin
  if auth.uid() is null or not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  lim := case when es_admin() then 200 else 30 end;
  select count(*) into n from correos_enviados where usuario_id = auth.uid() and created_at > now() - interval '1 hour';
  if n >= lim then raise exception 'Se llegó al límite de correos por hora. Intenta más tarde.'; end if;
  if es_admin() then return; end if;
  -- vendedores: solo a clientes registrados, al correo de la factura o al de la tienda
  if exists (select 1 from clientes where lower(trim(correo)) = v_mail) then return; end if;
  if exists (select 1 from config_correo where id = 1 and lower(trim(coalesce(copia_a,''))) = v_mail) then return; end if;
  if exists (select 1 from profiles where id = auth.uid() and lower(email) = v_mail) then return; end if;
  if p_factura is not null and exists (select 1 from facturas f where f.id = p_factura
       and (lower(trim(coalesce(f.cliente_correo,''))) = v_mail or f.fecha >= ((now() at time zone 'America/El_Salvador')::date - 1))) then return; end if;
  raise exception 'Ese correo no es de un cliente registrado. Agrégalo primero en Clientes.';
end $$;
revoke execute on function _correo_puede(text, uuid) from public, anon, authenticated;

create or replace function enviar_factura_correo(p_factura uuid, p_para text, p_asunto text, p_html text, p_pdf_b64 text, p_nombre text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare req bigint; v_copia text; v_num text;
begin
  if p_para is null or p_para !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El correo no es válido'; end if;
  if not exists (select 1 from facturas where id = p_factura) then raise exception 'Factura no encontrada'; end if;
  perform _correo_puede(p_para, p_factura);
  select copia_a into v_copia from config_correo where id = 1;
  select 'F-' || lpad(numero::text, 6, '0') into v_num from facturas where id = p_factura;
  req := _correo_enviar(p_para, p_asunto, p_html, p_pdf_b64, p_nombre, v_copia, 'factura', v_num);
  update facturas set cliente_correo = p_para, correo_enviado_en = now() where id = p_factura;
  return req;
end $$;

create or replace function enviar_correo_simple(p_para text, p_asunto text, p_html text, p_copia boolean default false, p_tipo text default 'otro', p_ref text default null) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v_copia text;
begin
  if p_para is null or p_para !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El correo no es válido'; end if;
  perform _correo_puede(p_para, null);
  if p_copia then select copia_a into v_copia from config_correo where id = 1; end if;
  return _correo_enviar(p_para, p_asunto, p_html, null, null, v_copia, p_tipo, p_ref);
end $$;

create or replace function enviar_factura_tienda(p_factura uuid, p_asunto text, p_html text, p_pdf_b64 text, p_nombre text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare req bigint; v_copia text; v_num text;
begin
  select nullif(trim(coalesce(copia_a, '')), '') into v_copia from config_correo where id = 1;
  if v_copia is null then return null; end if;
  if not exists (select 1 from facturas where id = p_factura) then raise exception 'Factura no encontrada'; end if;
  perform _correo_puede(v_copia, p_factura);
  select 'F-' || lpad(numero::text, 6, '0') into v_num from facturas where id = p_factura;
  req := _correo_enviar(v_copia, p_asunto, p_html, p_pdf_b64, p_nombre, null, 'factura', v_num);
  update facturas set enviada_tienda_en = now() where id = p_factura;
  return req;
end $$;

-- ---------- 4 · invitaciones y cuentas desactivadas ----------
create or replace function validar_registro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from profiles) = 0 then return new; end if;
  -- un correo que ya tuvo cuenta (activa o desactivada) no se vuelve a registrar
  if exists (select 1 from profiles where lower(email) = lower(new.email)) then
    raise exception 'Ese correo ya tuvo una cuenta. Pide al administrador principal que la reactive.'; end if;
  if exists (select 1 from invitaciones where email = lower(new.email) and not usada) then return new; end if;
  raise exception 'Este correo no tiene invitación. Pide al administrador principal que te invite.';
end $$;

create or replace function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rol rol_usuario; v_nom text;
begin
  select rol, nombre into v_rol, v_nom from invitaciones where email = lower(new.email) and not usada;
  if v_rol is null then
    v_rol := (case when (select count(*) from profiles) = 0 then 'admin' else 'vendedor' end)::rol_usuario;
  else
    update invitaciones set usada = true where email = lower(new.email);
  end if;
  insert into profiles (id, nombre, rol, email)
  values (new.id, coalesce(nullif(trim(v_nom),''), nullif(trim(new.raw_user_meta_data->>'nombre'),''), split_part(new.email,'@',1)), v_rol, lower(new.email));
  return new;
end $$;

-- Quitar invitación: también las ya usadas (antes solo las pendientes)
create or replace function quitar_invitacion(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_principal() then raise exception 'Solo el administrador principal puede quitar invitaciones'; end if;
  delete from invitaciones where email = lower(trim(p_email));
end $$;

-- Desactivar una cuenta cierra todas sus sesiones
create or replace function activar_usuario(p_id uuid, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_principal() then raise exception 'Solo el administrador principal puede activar o desactivar cuentas'; end if;
  if exists (select 1 from profiles where id = p_id and lower(email) = 'aehtobias@gmail.com') then
    raise exception 'La cuenta del administrador principal no se puede modificar'; end if;
  if exists (select 1 from profiles where id = p_id and principal) and not es_dueno() then
    raise exception 'Solo el dueño puede cambiar a otro administrador principal'; end if;
  if p_activo then
    update profiles set activo = true where id = p_id;
  else
    update profiles set activo = false, sesion_desde = now() where id = p_id;
  end if;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if not p_activo then
    begin delete from auth.sessions where user_id = p_id; exception when others then null; end;
  end if;
end $$;
