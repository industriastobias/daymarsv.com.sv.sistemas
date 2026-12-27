-- 112 · Finanzas «ver abonos» (opción A elegida por el dueño, 28 dic 2026)
-- Cada cobro/pago de una cuenta (fin_cuentas) queda ligado a su cuenta para poder ver su historial de abonos.
alter table fin_movimientos add column if not exists cuenta_id uuid references fin_cuentas(id) on delete set null;
create index if not exists fin_mov_cuenta_idx on fin_movimientos (cuenta_id) where cuenta_id is not null;

create or replace function abonar_cuenta(p_id uuid, p_monto numeric) returns void
language plpgsql security definer set search_path = public as $$
declare c fin_cuentas%rowtype;
begin
  if not es_admin() then raise exception 'Solo un administrador puede registrar abonos'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El abono debe ser mayor a cero'; end if;
  select * into c from fin_cuentas where id = p_id for update;
  if not found then raise exception 'Cuenta no encontrada'; end if;
  if c.estado = 'pagada' then raise exception 'Esta cuenta ya está pagada'; end if;
  if c.abonado + p_monto > c.monto then raise exception 'El abono supera el saldo (%)', c.monto - c.abonado; end if;
  update fin_cuentas set abonado = abonado + p_monto, estado = case when abonado + p_monto >= monto then 'pagada' else 'pendiente' end where id = p_id;
  insert into fin_movimientos (tipo, categoria, descripcion, monto, creado_por, cuenta_id)
  values (case when c.tipo = 'cobrar' then 'ingreso' else 'gasto' end,
          case when c.tipo = 'cobrar' then 'Cobro de cuenta' else 'Pago de cuenta' end,
          c.tercero || coalesce(' · ' || c.concepto,''), p_monto, auth.uid(), p_id);
end $$;
revoke execute on function abonar_cuenta(uuid, numeric) from public, anon;
grant execute on function abonar_cuenta(uuid, numeric) to authenticated;

-- Abonos anteriores: se ligan solo cuando la descripción coincide con UNA sola cuenta del mismo tipo
update fin_movimientos m set cuenta_id = x.id
  from (select m2.id mid, min(c.id::text)::uuid id, count(*) n
          from fin_movimientos m2
          join fin_cuentas c on m2.descripcion = c.tercero || coalesce(' · ' || c.concepto,'')
                            and ((m2.categoria = 'Cobro de cuenta' and c.tipo = 'cobrar') or (m2.categoria = 'Pago de cuenta' and c.tipo = 'pagar'))
         where m2.cuenta_id is null and m2.categoria in ('Cobro de cuenta','Pago de cuenta')
         group by m2.id) x
 where m.id = x.mid and x.n = 1;
