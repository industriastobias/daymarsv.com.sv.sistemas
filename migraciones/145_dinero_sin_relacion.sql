-- Arreglo urgente: la 144 ligó recibio_id a profiles y la carga de ventas (ventas + profiles)
-- falló con «more than one relationship». Se quita esa liga; la columna y sus datos se quedan.
do $$
declare r record;
begin
  for r in select c.conname, c.conrelid::regclass t
    from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
    where c.contype='f' and a.attname='recibio_id'
      and c.conrelid in ('public.ventas'::regclass,'public.venta_abonos'::regclass,'public.reserva_abonos'::regclass)
  loop execute format('alter table %s drop constraint %I', r.t, r.conname); end loop;
end $$;
notify pgrst, 'reload schema';
