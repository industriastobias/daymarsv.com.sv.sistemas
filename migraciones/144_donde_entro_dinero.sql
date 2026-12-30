-- 144 · ¿Dónde entró el dinero? (opción «B · un menú más, igual a Pago», elegida por el dueño el 30 dic 2026)
-- Cada cobro guarda quién recibió el efectivo (solo el dueño o un principal) o a qué cuenta de banco entró.
--  · ventas.recibio_id / ventas.cuenta: lo cobrado al registrar la venta (o al confirmar contra entrega).
--  · venta_abonos.recibio_id / cuenta: cada abono de Pend. pago (también el pago completo, que ahora entra como abono).
--  · reserva_abonos: mismas columnas (para apartados y preventas).
-- Finanzas muestra el resumen con fin_donde (por persona, por cuenta y lo que falta que liquiden las paqueterías).
alter table ventas add column if not exists recibio_id uuid references profiles(id) on delete set null;
alter table ventas add column if not exists cuenta text;
alter table venta_abonos add column if not exists recibio_id uuid references profiles(id) on delete set null;
alter table venta_abonos add column if not exists cuenta text;
alter table reserva_abonos add column if not exists recibio_id uuid references profiles(id) on delete set null;
alter table reserva_abonos add column if not exists cuenta text;

-- Quiénes pueden recibir dinero: el dueño y los principales activos
create or replace function _es_receptor(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles pr join auth.users u on u.id = pr.id
                  where pr.id = p and pr.activo and pr.rol = 'admin'
                    and (coalesce(pr.principal,false) or lower(coalesce(u.email,'')) = 'aehtobias@gmail.com'))
$$;
revoke execute on function _es_receptor(uuid) from public, anon, authenticated;

create or replace function dinero_destinos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  return jsonb_build_object(
    'personas', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'avatar', pr.avatar) order by (lower(coalesce(u.email,'')) = 'aehtobias@gmail.com') desc, pr.nombre)
                  from profiles pr join auth.users u on u.id = pr.id
                 where pr.activo and pr.rol = 'admin' and (coalesce(pr.principal,false) or lower(coalesce(u.email,'')) = 'aehtobias@gmail.com')), '[]'::jsonb),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('banco', c->>'banco', 'numero', right(regexp_replace(coalesce(c->>'numero',''), '\D', '', 'g'), 4), 'color', c->>'color'))
                  from config_negocio cn, jsonb_array_elements(coalesce(cn.cuentas_banco, '[]'::jsonb)) c where coalesce(c->>'banco','') <> ''), '[]'::jsonb));
end $$;
revoke execute on function dinero_destinos() from public, anon;
grant execute on function dinero_destinos() to authenticated;

create or replace function _destino_ok(p_recibio uuid, p_cuenta text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_recibio is not null and not _es_receptor(p_recibio) then raise exception 'Solo el dueño o un principal pueden recibir el dinero'; end if;
  if p_cuenta is not null and length(p_cuenta) > 80 then raise exception 'Cuenta no válida'; end if;
end $$;
revoke execute on function _destino_ok(uuid, text) from public, anon, authenticated;

-- Anota a dónde entró el dinero de una venta (justo después de registrarla o de confirmar el cobro).
-- Administradores: cualquier venta; los demás: solo las suyas de los últimos 30 minutos.
create or replace function venta_destino(p_venta uuid, p_recibio uuid default null, p_cuenta text default null, p_metodo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; c text := nullif(trim(coalesce(p_cuenta,'')), '');
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into v from ventas where id = p_venta;
  if not found then raise exception 'La venta no existe'; end if;
  if not es_admin() and (v.usuario_id is distinct from auth.uid() or v.created_at < now() - interval '30 minutes') then raise exception 'Sin permiso'; end if;
  perform _destino_ok(p_recibio, c);
  update ventas set recibio_id = p_recibio, cuenta = c,
         metodo_pago = case when p_metodo in ('Efectivo','Transferencia','Tarjeta') and coalesce(metodo_pago,'') <> 'Mixto' then p_metodo else metodo_pago end
   where id = p_venta;
end $$;
revoke execute on function venta_destino(uuid, uuid, text, text) from public, anon;
grant execute on function venta_destino(uuid, uuid, text, text) to authenticated;

create or replace function abono_destino(p_abono uuid, p_recibio uuid default null, p_cuenta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a venta_abonos%rowtype; c text := nullif(trim(coalesce(p_cuenta,'')), '');
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into a from venta_abonos where id = p_abono;
  if not found then raise exception 'El abono no existe'; end if;
  if not es_admin() and (a.usuario_id is distinct from auth.uid() or a.created_at < now() - interval '30 minutes') then raise exception 'Sin permiso'; end if;
  perform _destino_ok(p_recibio, c);
  update venta_abonos set recibio_id = p_recibio, cuenta = c where id = p_abono;
end $$;
revoke execute on function abono_destino(uuid, uuid, text) from public, anon;
grant execute on function abono_destino(uuid, uuid, text) to authenticated;

-- abonar_venta ahora también devuelve el id del abono
create or replace function abonar_venta(p_venta uuid, p_monto numeric, p_metodo text default 'Efectivo', p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_m numeric; v_pend numeric; v_met text; v_id uuid;
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  select * into v from ventas where id = p_venta for update;
  if not found then raise exception 'La venta no existe'; end if;
  if v.tipo <> 'cobro_pendiente' or v.estado <> 'pendiente' then raise exception 'Solo se puede abonar a un pendiente de pago que no esté pagado'; end if;
  v_m := round(coalesce(p_monto, 0), 2);
  v_pend := round(coalesce(v.pendiente_monto, 0), 2);
  if v_m <= 0 then raise exception 'El abono debe ser mayor que cero'; end if;
  if v_m > v_pend then raise exception 'El abono no puede pasar del saldo pendiente (%)', v_pend; end if;
  v_met := case when p_metodo in ('Transferencia','Tarjeta') then p_metodo else 'Efectivo' end;
  insert into venta_abonos (venta_id, monto, metodo, nota, usuario_id)
  values (p_venta, v_m, v_met, left(nullif(trim(coalesce(p_nota,'')),''), 200), auth.uid()) returning id into v_id;
  if v_pend - v_m <= 0 then
    update ventas set abonado = subtotal, pendiente_monto = 0, estado = 'completada', completada_en = now() where id = p_venta;
  else
    update ventas set abonado = coalesce(abonado,0) + v_m, pendiente_monto = v_pend - v_m where id = p_venta;
  end if;
  return jsonb_build_object('id', v_id, 'abonado', v_m, 'pendiente', greatest(v_pend - v_m, 0), 'pagado', v_pend - v_m <= 0);
end $$;

-- Resumen de Finanzas: dónde entró el dinero del periodo y lo que falta que liquiden las paqueterías
create or replace function fin_donde(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tz constant text := 'America/El_Salvador'; r jsonb; l jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  with c as (
    -- igual que _fin_cobros (migración 139), con quién recibió / cuenta
    select v.recibio_id, v.cuenta, v.metodo_pago metodo, v.pagos, (v.total - coalesce(v.envio,0))::numeric monto, (v.created_at at time zone tz)::date dia
      from ventas v where v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente'
    union all
    select v.recibio_id, v.cuenta, v.metodo_pago, v.pagos, (v.total - coalesce(v.envio,0))::numeric, (v.created_at at time zone tz)::date
      from ventas v where v.estado = 'pendiente' and v.tipo = 'entrega_pendiente'
    union all
    select v.recibio_id, v.cuenta, v.metodo_pago, null,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric,
           (v.created_at at time zone tz)::date
      from ventas v where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    select a.recibio_id, a.cuenta, a.metodo, null, a.monto::numeric, (a.created_at at time zone tz)::date
      from venta_abonos a join ventas v on v.id = a.venta_id where v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    select a.recibio_id, a.cuenta, a.metodo, null, a.monto::numeric, (a.created_at at time zone tz)::date from reserva_abonos a
  ), p as (
    -- separa los pagos divididos: lo de efectivo va a quien lo recibió, lo demás a la cuenta
    select recibio_id, cuenta, 'Efectivo' metodo, round(monto * coalesce((pagos->>'Efectivo')::numeric,0) / nullif((select sum(x.value::numeric) from jsonb_each_text(pagos) x),0), 2) monto, dia
      from c where metodo = 'Mixto' and pagos is not null
    union all
    select recibio_id, cuenta, 'Transferencia', round(monto * (1 - coalesce((pagos->>'Efectivo')::numeric,0) / nullif((select sum(x.value::numeric) from jsonb_each_text(pagos) x),0)), 2), dia
      from c where metodo = 'Mixto' and pagos is not null
    union all
    select recibio_id, cuenta, metodo, monto, dia from c where not (metodo = 'Mixto' and pagos is not null)
  ), g as (
    select case when metodo = 'Efectivo' then 'persona' else 'cuenta' end tipo,
           case when metodo = 'Efectivo' then recibio_id::text else cuenta end clave, sum(monto) monto, count(*) n
      from p where dia between p_desde and p_hasta and monto > 0 group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo', g.tipo, 'clave', g.clave, 'nombre', case when g.tipo = 'persona' then pr.nombre else g.clave end,
           'avatar', pr.avatar, 'monto', round(g.monto, 2), 'n', g.n) order by g.clave is null, g.monto desc), '[]'::jsonb) into r
    from g left join profiles pr on g.tipo = 'persona' and pr.id::text = g.clave;
  -- contra entrega ya entregados (marcados o con la guía entregada) que aún no se cobran
  select coalesce(jsonb_agg(jsonb_build_object('empresa', e, 'monto', m, 'n', n) order by m desc), '[]'::jsonb) into l from (
    select coalesce(nullif(v.empresa_envio,''), (select x.courier from envios x where x.venta_id = v.id and x.entorno = 'real' and coalesce(x.estado_codigo,-1) <> 5 order by x.created_at desc limit 1), 'Paquetería') e,
           round(sum(v.total), 2) m, count(*) n
      from ventas v where v.tipo = 'cod' and v.estado = 'pendiente'
       and (v.entregado_en is not null or _envio_paso(v.id) = 4)
     group by 1) q;
  return jsonb_build_object('destinos', r, 'liquidar', l);
end $$;
revoke execute on function fin_donde(date, date) from public, anon;
grant execute on function fin_donde(date, date) to authenticated;
