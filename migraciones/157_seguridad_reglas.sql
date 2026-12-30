-- 157 · Arreglos de seguridad 7, 11 y 13 de la auditoría (pedido del dueño 30 dic 2026).
-- Reglas que antes solo estaban en la pantalla ahora también las revisa la base de datos.

-- ===================== 7 · Finanzas: editar y borrar solo el dueño o un principal =====================
drop policy if exists admin_fin_mov on fin_movimientos;
drop policy if exists admin_fin_cuentas on fin_cuentas;
drop policy if exists fin_mov_ver on fin_movimientos; drop policy if exists fin_mov_crear on fin_movimientos;
drop policy if exists fin_mov_editar on fin_movimientos; drop policy if exists fin_mov_borrar on fin_movimientos;
drop policy if exists fin_cue_ver on fin_cuentas; drop policy if exists fin_cue_crear on fin_cuentas;
drop policy if exists fin_cue_editar on fin_cuentas; drop policy if exists fin_cue_borrar on fin_cuentas;
create policy fin_mov_ver    on fin_movimientos for select to authenticated using (es_admin());
create policy fin_mov_crear  on fin_movimientos for insert to authenticated with check (es_admin());
create policy fin_mov_editar on fin_movimientos for update to authenticated using (es_principal()) with check (es_principal());
create policy fin_mov_borrar on fin_movimientos for delete to authenticated using (es_principal());
create policy fin_cue_ver    on fin_cuentas for select to authenticated using (es_admin());
create policy fin_cue_crear  on fin_cuentas for insert to authenticated with check (es_admin());
create policy fin_cue_editar on fin_cuentas for update to authenticated using (es_principal()) with check (es_principal());
create policy fin_cue_borrar on fin_cuentas for delete to authenticated using (es_principal());

-- ¿Está cerrado el mes del dinero (cuenta de banco o efectivo de una persona)?
create or replace function _dest_cerrado(p_recibio uuid, p_cuenta text, p_fecha timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_fecha is not null and (
           (p_cuenta is not null and _banco_mes_cerrado(p_cuenta, (p_fecha at time zone 'America/El_Salvador')::date))
        or (p_recibio is not null and _banco_mes_cerrado('efectivo:' || p_recibio::text, (p_fecha at time zone 'America/El_Salvador')::date))), false)
$$;
revoke execute on function _dest_cerrado(uuid, text, timestamptz) from public, anon, authenticated;

-- Salidas y entradas anotadas en Finanzas con banco: no se tocan si el mes de esa cuenta está cerrado
create or replace function trg_fin_mov_banco() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op in ('UPDATE','DELETE') and old.banco is not null and _banco_mes_cerrado(old.banco, old.fecha) then
    raise exception 'Ese mes ya está cerrado en Bancos. Ábrelo de nuevo para cambiarlo.'; end if;
  if tg_op in ('INSERT','UPDATE') and new.banco is not null and _banco_mes_cerrado(new.banco, new.fecha) then
    raise exception 'Ese mes ya está cerrado en Bancos. Ábrelo de nuevo para cambiarlo.'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists fin_mov_banco on fin_movimientos;
create trigger fin_mov_banco before insert or update or delete on fin_movimientos for each row execute function trg_fin_mov_banco();

-- ===================== 7 · ¿Dónde entró el dinero? =====================
create or replace function venta_destino(p_venta uuid, p_recibio uuid default null, p_cuenta text default null, p_metodo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; c text := nullif(trim(coalesce(p_cuenta,'')), '');
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into v from ventas where id = p_venta;
  if not found then raise exception 'La venta no existe'; end if;
  if not es_admin() and (v.usuario_id is distinct from auth.uid() or v.created_at < now() - interval '30 minutes') then raise exception 'Sin permiso'; end if;
  -- cambiar a dónde entró un cobro ya anotado (pasada media hora): solo el dueño o un principal
  if not es_principal() and (v.recibio_id is not null or v.cuenta is not null)
     and v.created_at < now() - interval '30 minutes' and coalesce(v.completada_en, v.created_at) < now() - interval '30 minutes' then
    raise exception 'Solo el dueño o un principal puede cambiar a dónde entró el dinero'; end if;
  if _dest_cerrado(v.recibio_id, v.cuenta, v.created_at) or _dest_cerrado(p_recibio, c, v.created_at) then
    raise exception 'Ese mes ya está cerrado en Bancos. Ábrelo de nuevo para cambiarlo.'; end if;
  perform _destino_ok(p_recibio, c);
  update ventas set recibio_id = p_recibio, cuenta = c,
         metodo_pago = case when p_metodo in ('Efectivo','Transferencia','Tarjeta') and coalesce(metodo_pago,'') <> 'Mixto' then p_metodo else metodo_pago end
   where id = p_venta;
end $$;

create or replace function abono_destino(p_abono uuid, p_recibio uuid default null, p_cuenta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a venta_abonos%rowtype; c text := nullif(trim(coalesce(p_cuenta,'')), '');
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into a from venta_abonos where id = p_abono;
  if not found then raise exception 'El abono no existe'; end if;
  if not es_admin() and (a.usuario_id is distinct from auth.uid() or a.created_at < now() - interval '30 minutes') then raise exception 'Sin permiso'; end if;
  if not es_principal() and a.created_at < now() - interval '30 minutes' and (a.recibio_id is not null or a.cuenta is not null) then
    raise exception 'Solo el dueño o un principal puede cambiar a dónde entró el dinero'; end if;
  if _dest_cerrado(a.recibio_id, a.cuenta, a.created_at) or _dest_cerrado(p_recibio, c, a.created_at) then
    raise exception 'Ese mes ya está cerrado en Bancos. Ábrelo de nuevo para cambiarlo.'; end if;
  perform _destino_ok(p_recibio, c);
  update venta_abonos set recibio_id = p_recibio, cuenta = c where id = p_abono;
end $$;

-- Abonos de apartados: quién y cuándo los pone la base; el destino se revisa; meses cerrados no se tocan
create or replace function trg_reserva_abono_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    new.usuario_id := auth.uid();
    new.created_at := now();
    new.cuenta := nullif(trim(coalesce(new.cuenta,'')), '');
    perform _destino_ok(new.recibio_id, new.cuenta);
    if _dest_cerrado(new.recibio_id, new.cuenta, new.created_at) then
      raise exception 'Ese mes ya está cerrado en Bancos'; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if not es_principal() then raise exception 'Solo el dueño o un principal puede cambiar un abono'; end if;
    new.usuario_id := old.usuario_id; new.created_at := old.created_at;
    if _dest_cerrado(old.recibio_id, old.cuenta, old.created_at) or _dest_cerrado(new.recibio_id, new.cuenta, old.created_at) then
      raise exception 'Ese mes ya está cerrado en Bancos'; end if;
    return new;
  end if;
  if _dest_cerrado(old.recibio_id, old.cuenta, old.created_at) then
    raise exception 'Ese mes ya está cerrado en Bancos. Ábrelo de nuevo para borrar este abono.'; end if;
  return old;
end $$;
drop trigger if exists reserva_abono_guard on reserva_abonos;
create trigger reserva_abono_guard before insert or update or delete on reserva_abonos for each row execute function trg_reserva_abono_guard();

-- ===================== 7 · Apartados: un vendedor no marca pagado ni baja el precio =====================
create or replace function trg_reserva_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- solo cambios hechos directo desde la app por alguien que no es administrador
  if auth.uid() is null or pg_trigger_depth() > 1 or es_admin() then return new; end if;
  if new.monto_pagado is distinct from old.monto_pagado then
    raise exception 'Lo pagado de un apartado solo cambia con abonos'; end if;
  if new.precio_total is distinct from old.precio_total and old.monto_pagado > 0 then
    raise exception 'Solo un administrador puede cambiar el precio de un apartado que ya tiene abonos'; end if;
  if new.entregada_en is not null and old.entregada_en is null and new.monto_pagado < new.precio_total then
    raise exception 'Solo se entrega un apartado pagado completo'; end if;
  if old.cancelada_en is not null and new.cancelada_en is null
     and exists (select 1 from fin_movimientos where reserva_id = old.id and abono_id is null) then
    raise exception 'Solo un administrador puede reactivar un apartado al que se le devolvió el dinero'; end if;
  if new.imagen_path is distinct from old.imagen_path and new.imagen_path is not null and new.imagen_path !~ '^reservas/' then
    raise exception 'Foto no válida'; end if;
  return new;
end $$;
drop trigger if exists reserva_guard on reservas;
create trigger reserva_guard before update on reservas for each row execute function trg_reserva_guard();

create or replace function trg_reserva_foto_nueva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not es_admin() and new.imagen_path is not null and new.imagen_path !~ '^reservas/' then
    raise exception 'Foto no válida'; end if;
  return new;
end $$;
drop trigger if exists reserva_foto_nueva on reservas;
create trigger reserva_foto_nueva before insert on reservas for each row execute function trg_reserva_foto_nueva();

create or replace function cancelar_reserva(p_id uuid, p_motivo text default null, p_devolver boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare r reservas%rowtype; v_dev numeric;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if p_devolver and not es_admin() then raise exception 'Solo un administrador puede devolver el dinero de un apartado'; end if;
  select * into r from reservas where id = p_id for update;
  if not found then raise exception 'La reserva no existe'; end if;
  if r.cancelada_en is not null then raise exception 'La reserva ya está cancelada'; end if;
  update reservas set cancelada_en = now(),
         cancelada_motivo = nullif(trim(coalesce(p_motivo,'') || case when r.monto_pagado > 0 then case when p_devolver then ' [abono devuelto]' else ' [abono retenido]' end else '' end),'')
   where id = p_id;
  if p_devolver and r.monto_pagado > 0 then
    v_dev := r.monto_pagado;
    insert into fin_movimientos (fecha, tipo, categoria, descripcion, monto, metodo, referencia, reserva_id, creado_por)
    values ((now() at time zone 'America/El_Salvador')::date, 'gasto', 'Devolución de abonos',
            'Devolución reserva #' || r.numero || ' – ' || r.cliente_nombre, v_dev, 'Efectivo', 'Reserva #' || r.numero, p_id, auth.uid());
  end if;
end $$;

-- ===================== 7 · Ventas fiadas: «pagado» solo con abonos (o un administrador) =====================
create or replace function completar_pedido(p_venta uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_tipo text;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select tipo into v_tipo from ventas where id = p_venta and estado = 'pendiente' for update;
  if not found then raise exception 'El pedido no existe o ya fue completado'; end if;
  if v_tipo = 'cobro_pendiente' and not es_admin() then raise exception 'Registra el pago con «Abonar»'; end if;
  update ventas set estado = 'completada', completada_en = now(),
         abonado = case when tipo = 'cobro_pendiente' then subtotal else abonado end,
         pendiente_monto = 0
   where id = p_venta;
end $$;

-- ===================== 7 · Guías: cancelar solo administradores =====================
create or replace function envio_estado(p_id uuid, p_estado text, p_codigo int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  if not es_admin() then
    if p_codigo = 5 then raise exception 'Solo un administrador puede cancelar una guía'; end if;
    if exists (select 1 from envios where id = p_id and estado_codigo in (4, 5)) then return; end if;
  end if;
  update envios set estado = left(coalesce(p_estado, estado), 80), estado_codigo = coalesce(p_codigo, estado_codigo), actualizado_en = now() where id = p_id;
end $$;

-- ===================== 13 · Metas y tareas solo para cuentas activas =====================
drop policy if exists metas_leer on metas_venta;
create policy metas_leer on metas_venta for select to authenticated using (es_usuario_activo());

create or replace function estado_tarea(p_id uuid, p_estado text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_estado not in ('pendiente','en_curso','hecha') then raise exception 'Estado inválido'; end if;
  if not (es_admin() or (es_usuario_activo() and exists (select 1 from tareas where id = p_id and asignado_a = auth.uid()))) then raise exception 'Esa tarea no es tuya'; end if;
  update tareas set estado = p_estado, hecha_en = case when p_estado = 'hecha' then now() else null end where id = p_id;
end $$;

do $$ begin revoke execute on function codigo_equipo_nuevo() from public, anon, authenticated; exception when others then null; end $$;

-- ===================== 13 · Usuario corto: el correo solo sale con la contraseña correcta =====================
create table if not exists alias_intentos (alias text not null, creado timestamptz not null default now());
create index if not exists alias_intentos_idx on alias_intentos (alias, creado);
alter table alias_intentos enable row level security;
revoke all on alias_intentos from anon, authenticated;

drop function if exists correo_para_entrar(text);
create or replace function correo_para_entrar(p_alias text, p_clave text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare a text := lower(btrim(coalesce(p_alias,''))); uid uuid; em text; pw text;
begin
  if a = '' or coalesce(p_clave,'') = '' then return null; end if;
  delete from alias_intentos where creado < now() - interval '1 day';
  if (select count(*) from alias_intentos where alias = a and creado > now() - interval '1 hour') >= 10 then return null; end if;
  select x.usuario_id into uid from accesos_alternos x where x.alias = a limit 1;
  if uid is not null and _es_receptor(uid) then
    select u.email::text, u.encrypted_password into em, pw from auth.users u where u.id = uid;
  end if;
  if em is null or pw is null or crypt(p_clave, pw) <> pw then
    insert into alias_intentos (alias) values (a);
    return null;
  end if;
  return em;
end $$;
revoke all on function correo_para_entrar(text, text) from public;
grant execute on function correo_para_entrar(text, text) to anon, authenticated;

-- ===================== 13 · Intentos fallidos y accesos anotados por la base =====================
create or replace function registrar_acceso_fallido(p_email text, p_dispositivo text, p_sistema text, p_navegador text) returns void
language plpgsql security definer set search_path = public as $$
declare pr profiles%rowtype; v_ip text := _ip_cliente(); v_m text := lower(trim(coalesce(p_email,'')));
begin
  select * into pr from profiles where lower(email) = v_m;
  if not found then
    select p.* into pr from accesos_alternos x join profiles p on p.id = x.usuario_id where x.alias = v_m limit 1;
    if not found then return; end if;
  end if;
  -- cada conexión (IP) puede anotar pocos intentos, para que nadie llene el registro de otra persona
  if (select count(*) from accesos where usuario_id = pr.id and not exito and ip is not distinct from v_ip and created_at > now() - interval '1 hour') >= 5 then return; end if;
  if (select count(*) from accesos where usuario_id = pr.id and not exito and created_at > now() - interval '1 hour') >= 50 then return; end if;
  insert into accesos (usuario_id, email, nombre, exito, dispositivo, sistema, navegador, ip)
  values (pr.id, pr.email, pr.nombre, false, left(p_dispositivo,30), left(p_sistema,40), left(p_navegador,40), v_ip);
end $$;

-- Cada inicio de sesión queda anotado por la base (aunque no se use la pantalla de inicio)
create or replace function trg_sesion_acceso() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr profiles%rowtype; ua text;
begin
  begin
    select * into pr from profiles where id = new.user_id;
    if found then
      ua := to_jsonb(new)->>'user_agent';
      insert into accesos (usuario_id, email, nombre, exito, dispositivo, sistema, navegador, ip)
      values (pr.id, pr.email, pr.nombre, true, 'Sesión',
              case when ua ~* 'iphone|ipad' then 'iOS' when ua ~* 'android' then 'Android' when ua ~* 'windows' then 'Windows' when ua ~* 'mac os' then 'macOS' when ua ~* 'linux' then 'Linux' else 'Otro' end,
              case when ua ~* 'edg/' then 'Edge' when ua ~* 'chrome|crios' then 'Chrome' when ua ~* 'firefox|fxios' then 'Firefox' when ua ~* 'safari' then 'Safari' else 'Otro' end,
              left(to_jsonb(new)->>'ip', 60));
    end if;
  exception when others then null;
  end;
  return new;
end $$;
do $$ begin
  drop trigger if exists sesion_acceso on auth.sessions;
  create trigger sesion_acceso after insert on auth.sessions for each row execute function trg_sesion_acceso();
exception when others then raise notice 'No se pudo poner el registro de sesiones: %', sqlerrm;
end $$;

-- La pantalla de inicio completa el registro que puso la base (dispositivo y huella) en vez de duplicarlo
create or replace function registrar_acceso(p_dispositivo text, p_sistema text, p_navegador text, p_huella text) returns boolean
language plpgsql security definer set search_path = public as $$
declare pr profiles%rowtype; v_prev boolean; v_nuevo boolean; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  select * into pr from profiles where id = auth.uid();
  if not found then return false; end if;
  select exists(select 1 from accesos where usuario_id = pr.id and exito and huella is not null) into v_prev;
  v_nuevo := v_prev and not exists(select 1 from accesos where usuario_id = pr.id and exito and huella = left(p_huella, 80));
  select id into v_id from accesos where usuario_id = pr.id and exito and huella is null and dispositivo = 'Sesión'
     and created_at > now() - interval '5 minutes' order by created_at desc limit 1;
  if v_id is not null then
    update accesos set dispositivo = left(p_dispositivo,30), sistema = left(p_sistema,40), navegador = left(p_navegador,40),
           huella = left(p_huella,80), nuevo = v_nuevo, ip = coalesce(ip, _ip_cliente()) where id = v_id;
  else
    insert into accesos (usuario_id, email, nombre, exito, dispositivo, sistema, navegador, huella, nuevo, ip)
    values (pr.id, pr.email, pr.nombre, true, left(p_dispositivo,30), left(p_sistema,40), left(p_navegador,40), left(p_huella,80), v_nuevo, _ip_cliente());
  end if;
  delete from accesos where created_at < now() - interval '180 days';
  return v_nuevo;
end $$;

-- ===================== 13 · Avisos: el servidor de avisos solo obedece a la base =====================
create table if not exists push_config (id int primary key default 1 check (id = 1), clave text not null);
alter table push_config enable row level security;
revoke all on push_config from anon, authenticated;
insert into push_config (id, clave) values (1, encode(extensions.gen_random_bytes(32), 'hex')) on conflict (id) do nothing;
do $$ begin
  -- solo la huella (sha256) de la clave sale en el registro; la clave queda guardada en la base
  raise notice 'PUSH_HASH=%', encode(extensions.digest((select clave from push_config where id = 1), 'sha256'), 'hex');
end $$;

create or replace function _push_enviar(p_titulo text, p_cuerpo text, p_url text, p_subs jsonb) returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare rid bigint; s jsonb;
begin
  begin perform _push_limpiar(); exception when others then null; end;
  s := coalesce((select jsonb_agg(x order by o) from (select x, o from jsonb_array_elements(p_subs) with ordinality t(x, o)
                  where exists (select 1 from push_suscripciones ps where ps.endpoint = x->>'endpoint') order by o limit 20) q), '[]'::jsonb);
  if jsonb_array_length(s) = 0 then return; end if;
  rid := net.http_post(
    url := 'https://daymar-push.daymarsv.workers.dev/enviar',
    body := jsonb_build_object('titulo', p_titulo, 'cuerpo', p_cuerpo, 'url', p_url, 'subs', s),
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Clave', (select clave from push_config where id = 1)),
    timeout_milliseconds := 10000);
  insert into aviso_envios (id, endpoints) values (rid, (select jsonb_agg(x->>'endpoint' order by o) from jsonb_array_elements(s) with ordinality t(x, o)))
    on conflict (id) do update set endpoints = excluded.endpoints, creado = now();
end $$;
revoke execute on function _push_enviar(text, text, text, jsonb) from public, anon, authenticated;

-- «Probar aviso» en Configuración: manda el aviso de prueba solo al dispositivo propio
create or replace function probar_aviso(p_endpoint text) returns boolean
language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select jsonb_build_array(jsonb_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)) into s
    from push_suscripciones ps where ps.endpoint = p_endpoint and ps.user_id = auth.uid() limit 1;
  if s is null then return false; end if;
  perform _push_enviar('Aviso de prueba', 'Así te llegarán los avisos del sistema.', 'menu.html', s);
  return true;
end $$;
revoke execute on function probar_aviso(text) from public, anon;
grant execute on function probar_aviso(text) to authenticated;

-- ===================== 13 · Cierre del efectivo: el mes cerrado queda congelado =====================
create or replace function banco_conc(p_cuenta text, p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date; m1 date := (date_trunc('month', p_mes) + interval '1 month')::date;
        ini date; prev numeric; mr banco_meses; si numeric; movs jsonb; tot numeric; marc numeric; dif numeric;
        ef boolean := p_cuenta like 'efectivo:%'; b0 banco_meses; fijo boolean;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  if coalesce(p_cuenta,'') = '' then raise exception 'Elige una cuenta'; end if;
  select * into mr from banco_meses where cuenta = p_cuenta and mes = m0;
  if ef then
    -- 157: si hay un mes anterior cerrado, se parte de lo que se contó al cerrarlo (queda congelado)
    select * into b0 from banco_meses where cuenta = p_cuenta and mes < m0 and cerrado and saldo_banco is not null order by mes desc limit 1;
    if found then
      fijo := true;
      si := b0.saldo_banco + coalesce((select sum(f.monto) from _banco_filas(p_cuenta) f where f.fecha >= (b0.mes + interval '1 month')::date and f.fecha < m0), 0);
    else
    select * into b0 from banco_meses where cuenta = p_cuenta and saldo_inicial is not null order by mes limit 1;
    ini := coalesce(b0.mes, '1900-01-01'::date);
    fijo := b0.mes is not null and b0.mes < m0;
    si := case when b0.mes is not null and b0.mes > m0 then 0 else coalesce(b0.saldo_inicial, 0) end
          + coalesce((select sum(f.monto) from _banco_filas(p_cuenta) f where f.fecha >= ini and f.fecha < m0), 0);
    end if;
    with f as (select f.* from _banco_filas(p_cuenta) f where f.monto <> 0 and f.fecha >= m0 and f.fecha < m1)
    select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'fecha', fecha, 'concepto', concepto, 'detalle', detalle, 'monto', monto,
             'ok', true, 'otro', null, 'antes', false) order by fecha desc, concepto), '[]'::jsonb), coalesce(sum(monto), 0)
      into movs, tot from f;
    marc := tot;
  else
    select saldo_banco into prev from banco_meses where cuenta = p_cuenta and mes < m0 and cerrado order by mes desc limit 1;
    select least(coalesce(min(mes), m0), m0) into ini from banco_meses where cuenta = p_cuenta;
    si := coalesce(prev, mr.saldo_inicial, 0);
    fijo := prev is not null;
    with f as (
      select f.*, k.mes km from _banco_filas(p_cuenta) f left join banco_marcas k on k.tipo = f.tipo and k.ref = f.ref
       where f.monto <> 0
         and ((f.fecha >= m0 and f.fecha < m1)
           or (f.tipo <> 'banco' and f.fecha >= ini and f.fecha < m0 and (k.mes is null or k.mes >= m0)))
    )
    select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'fecha', fecha, 'concepto', concepto, 'detalle', detalle, 'monto', monto,
             'ok', tipo = 'banco' or coalesce(km = m0, false), 'otro', case when km is not null and km <> m0 then km end, 'antes', fecha < m0)
             order by fecha desc, concepto), '[]'::jsonb),
           coalesce(sum(monto), 0), coalesce(sum(monto) filter (where tipo = 'banco' or km = m0), 0)
      into movs, tot, marc from f;
  end if;
  dif := case when mr.saldo_banco is null then null else round(mr.saldo_banco - (si + marc), 2) end;
  return jsonb_build_object('cuenta', p_cuenta, 'efectivo', ef, 'mes', m0, 'saldo_inicial', round(si, 2), 'inicial_fijo', fijo,
    'saldo_banco', mr.saldo_banco, 'cerrado', coalesce(mr.cerrado, false), 'cerrado_en', mr.cerrado_en,
    'saldo_sistema', round(si + tot, 2), 'marcado', round(marc, 2), 'diferencia', dif, 'movs', movs,
    'puede', es_principal());
end $$;
