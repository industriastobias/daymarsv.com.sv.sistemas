-- Conciliación bancaria (Finanzas → pestaña «Bancos», opción «A · lista con casillas», elegida por el dueño el 30 dic 2026)
-- Por cuenta (clave «Banco · 1234», igual que «Entró a») y por mes: saldo según el banco, movimientos del sistema con casilla
-- «sale en el banco», cargos/abonos que solo salen en el estado de cuenta, y cierre del mes.

alter table fin_movimientos add column if not exists banco text;   -- de qué cuenta salió / a qué cuenta entró (salidas y entradas anotadas)

create table if not exists banco_movs (           -- lo que solo sale en el estado de cuenta: comisiones, intereses, depósitos, retiros…
  id uuid primary key default gen_random_uuid(),
  cuenta text not null,
  fecha date not null,
  monto numeric(12,2) not null check (monto <> 0),  -- + entra, − sale
  concepto text not null,
  creado_por uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists banco_movs_cf on banco_movs (cuenta, fecha);

create table if not exists banco_marcas (         -- movimiento del sistema que sí aparece en el banco (y en qué mes)
  tipo text not null, ref text not null,
  cuenta text not null, mes date not null,
  marcado_por uuid default auth.uid(), created_at timestamptz not null default now(),
  primary key (tipo, ref)
);

create table if not exists banco_meses (
  cuenta text not null, mes date not null,
  saldo_inicial numeric(12,2), saldo_banco numeric(12,2),
  cerrado boolean not null default false, cerrado_por uuid, cerrado_en timestamptz,
  primary key (cuenta, mes)
);

alter table banco_movs enable row level security;
alter table banco_marcas enable row level security;
alter table banco_meses enable row level security;
revoke all on banco_movs, banco_marcas, banco_meses from anon, authenticated;

-- Todas las filas de dinero de una cuenta (mismas reglas que fin_donde / Finanzas)
create or replace function _banco_filas(p_cuenta text)
returns table (tipo text, ref text, fecha date, concepto text, detalle text, monto numeric)
language sql stable security definer set search_path = public as $$
  with c as (
    select 'venta'::text tipo, v.id::text ref, (v.created_at at time zone 'America/El_Salvador')::date fecha,
           'Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), '') concepto, v.metodo_pago detalle,
           v.metodo_pago metodo, v.pagos, (v.total - coalesce(v.envio,0))::numeric monto
      from ventas v
     where v.cuenta = p_cuenta
       and ((v.estado = 'completada' and coalesce(v.tipo,'') <> 'cobro_pendiente') or (v.estado = 'pendiente' and v.tipo = 'entrega_pendiente'))
    union all
    select 'venta', v.id::text, (v.created_at at time zone 'America/El_Salvador')::date,
           'Pago inicial · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), v.metodo_pago, v.metodo_pago, null,
           greatest(round((case when v.estado = 'completada' then v.total - coalesce(v.envio,0) else coalesce(v.abonado,0) end)
                    - coalesce((select sum(a.monto) from venta_abonos a where a.venta_id = v.id), 0), 2), 0)::numeric
      from ventas v where v.cuenta = p_cuenta and v.tipo = 'cobro_pendiente' and v.estado in ('completada','pendiente')
    union all
    select 'abono', a.id::text, (a.created_at at time zone 'America/El_Salvador')::date,
           'Abono · Venta #' || v.numero || coalesce(' · ' || nullif(v.cliente_nombre,''), ''), a.metodo, a.metodo, null, a.monto::numeric
      from venta_abonos a join ventas v on v.id = a.venta_id
     where a.cuenta = p_cuenta and v.estado in ('completada','pendiente')
    union all
    select 'reserva', a.id::text, (a.created_at at time zone 'America/El_Salvador')::date,
           'Abono de apartado #' || r.numero || coalesce(' · ' || nullif(r.cliente_nombre,''), ''), a.metodo, a.metodo, null, a.monto::numeric
      from reserva_abonos a join reservas r on r.id = a.reserva_id where a.cuenta = p_cuenta
  )
  select tipo, ref, fecha, concepto, detalle,
         round(case when metodo = 'Mixto' and pagos is not null
                    then monto * (1 - coalesce((pagos->>'Efectivo')::numeric,0) / nullif((select sum(x.value::numeric) from jsonb_each_text(pagos) x),0))
                    else monto end, 2)
    from c
  union all
  select 'fin', m.id::text, m.fecha, coalesce(nullif(m.categoria,''), case when m.tipo = 'ingreso' then 'Entrada' else 'Salida' end),
         coalesce(m.descripcion, case when m.tipo = 'ingreso' then 'Entrada anotada' else 'Salida anotada' end),
         case when m.tipo = 'ingreso' then m.monto else -m.monto end
    from fin_movimientos m where m.banco = p_cuenta and m.abono_id is null
  union all
  select 'banco', b.id::text, b.fecha, b.concepto, 'Anotado del estado de cuenta', b.monto
    from banco_movs b where b.cuenta = p_cuenta;
$$;
revoke execute on function _banco_filas(text) from public, anon, authenticated;

create or replace function _banco_mes_cerrado(p_cuenta text, p_mes date) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select cerrado from banco_meses where cuenta = p_cuenta and mes = date_trunc('month', p_mes)::date), false);
$$;
revoke execute on function _banco_mes_cerrado(text, date) from public, anon, authenticated;

create or replace function banco_conc(p_cuenta text, p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date; m1 date := (date_trunc('month', p_mes) + interval '1 month')::date;
        ini date; prev numeric; mr banco_meses; si numeric; movs jsonb; tot numeric; marc numeric; dif numeric;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver finanzas'; end if;
  if coalesce(p_cuenta,'') = '' then raise exception 'Elige una cuenta'; end if;
  select * into mr from banco_meses where cuenta = p_cuenta and mes = m0;
  select saldo_banco into prev from banco_meses where cuenta = p_cuenta and mes < m0 and cerrado order by mes desc limit 1;
  select least(coalesce(min(mes), m0), m0) into ini from banco_meses where cuenta = p_cuenta;
  si := coalesce(prev, mr.saldo_inicial, 0);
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
  dif := case when mr.saldo_banco is null then null else round(mr.saldo_banco - (si + marc), 2) end;
  return jsonb_build_object('cuenta', p_cuenta, 'mes', m0, 'saldo_inicial', si, 'inicial_fijo', prev is not null,
    'saldo_banco', mr.saldo_banco, 'cerrado', coalesce(mr.cerrado, false), 'cerrado_en', mr.cerrado_en,
    'saldo_sistema', round(si + tot, 2), 'marcado', round(marc, 2), 'diferencia', dif, 'movs', movs,
    'puede', es_principal());
end $$;

create or replace function banco_marcar(p_cuenta text, p_mes date, p_tipo text, p_ref text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  if _banco_mes_cerrado(p_cuenta, m0) then raise exception 'Ese mes ya está cerrado'; end if;
  if p_tipo not in ('venta','abono','reserva','fin') then raise exception 'Movimiento no válido'; end if;
  if p_on then
    if exists (select 1 from banco_marcas where tipo = p_tipo and ref = p_ref and _banco_mes_cerrado(cuenta, mes)) then raise exception 'Ya está conciliado en un mes cerrado'; end if;
    insert into banco_marcas (tipo, ref, cuenta, mes) values (p_tipo, p_ref, p_cuenta, m0)
      on conflict (tipo, ref) do update set cuenta = excluded.cuenta, mes = excluded.mes, marcado_por = auth.uid(), created_at = now();
  else
    delete from banco_marcas where tipo = p_tipo and ref = p_ref and mes = m0;
  end if;
end $$;

create or replace function banco_mes_guardar(p_cuenta text, p_mes date, p_saldo_banco numeric, p_saldo_inicial numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  if coalesce(p_cuenta,'') = '' or length(p_cuenta) > 80 then raise exception 'Cuenta no válida'; end if;
  if _banco_mes_cerrado(p_cuenta, m0) then raise exception 'Ese mes ya está cerrado'; end if;
  insert into banco_meses (cuenta, mes, saldo_banco, saldo_inicial) values (p_cuenta, m0, round(p_saldo_banco, 2), round(p_saldo_inicial, 2))
    on conflict (cuenta, mes) do update set saldo_banco = excluded.saldo_banco,
      saldo_inicial = coalesce(excluded.saldo_inicial, banco_meses.saldo_inicial);
end $$;

create or replace function banco_mov_guardar(p_cuenta text, p_fecha date, p_monto numeric, p_concepto text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  if coalesce(p_cuenta,'') = '' or length(p_cuenta) > 80 then raise exception 'Cuenta no válida'; end if;
  if coalesce(round(p_monto,2), 0) = 0 then raise exception 'Escribe el monto'; end if;
  if coalesce(trim(p_concepto),'') = '' then raise exception 'Escribe qué fue'; end if;
  if _banco_mes_cerrado(p_cuenta, p_fecha) then raise exception 'Ese mes ya está cerrado'; end if;
  insert into banco_movs (cuenta, fecha, monto, concepto) values (p_cuenta, p_fecha, round(p_monto,2), left(trim(p_concepto), 120)) returning id into v;
  return v;
end $$;

create or replace function banco_mov_borrar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b banco_movs;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  select * into b from banco_movs where id = p_id;
  if not found then return; end if;
  if _banco_mes_cerrado(b.cuenta, b.fecha) then raise exception 'Ese mes ya está cerrado'; end if;
  delete from banco_movs where id = p_id;
end $$;

create or replace function banco_cerrar(p_cuenta text, p_mes date, p_cerrar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_mes)::date; r jsonb;
begin
  if not es_principal() then raise exception 'Solo el dueño o un principal pueden conciliar'; end if;
  if p_cerrar then
    r := banco_conc(p_cuenta, m0);
    if r->>'saldo_banco' is null then raise exception 'Escribe primero el saldo que dice el banco'; end if;
    if abs((r->>'diferencia')::numeric) > 0.004 then raise exception 'Todavía no cuadra: diferencia de $%', to_char((r->>'diferencia')::numeric, 'FM999999990.00'); end if;
    update banco_meses set cerrado = true, cerrado_por = auth.uid(), cerrado_en = now() where cuenta = p_cuenta and mes = m0;
  else
    if exists (select 1 from banco_meses where cuenta = p_cuenta and mes > m0 and cerrado) then raise exception 'Primero abre el mes siguiente'; end if;
    update banco_meses set cerrado = false, cerrado_por = null, cerrado_en = null where cuenta = p_cuenta and mes = m0;
  end if;
end $$;

revoke execute on function banco_conc(text, date), banco_marcar(text, date, text, text, boolean), banco_mes_guardar(text, date, numeric, numeric),
  banco_mov_guardar(text, date, numeric, text), banco_mov_borrar(uuid), banco_cerrar(text, date, boolean) from public, anon;
grant execute on function banco_conc(text, date), banco_marcar(text, date, text, text, boolean), banco_mes_guardar(text, date, numeric, numeric),
  banco_mov_guardar(text, date, numeric, text), banco_mov_borrar(uuid), banco_cerrar(text, date, boolean) to authenticated;
notify pgrst, 'reload schema';
