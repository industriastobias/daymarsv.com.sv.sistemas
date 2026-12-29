-- 133 · El código del cliente es solo números: «CL-0003» pasa a «0003» (pedido del dueño 29 dic 2026)
alter table clientes disable trigger cliente_codigo_fijo;
update clientes set codigo = regexp_replace(codigo, '^CL-', '') where codigo like 'CL-%'
  and not exists (select 1 from clientes c2 where c2.codigo = regexp_replace(clientes.codigo, '^CL-', ''));
alter table clientes enable trigger cliente_codigo_fijo;

create or replace function trg_cliente_codigo() returns trigger language plpgsql as $$
declare c text;
begin
  if new.codigo is null or btrim(new.codigo) = '' then
    loop
      c := lpad(nextval('cliente_seq')::text, 4, '0');
      exit when not exists (select 1 from clientes where codigo = c);
    end loop;
    new.codigo := c;
  end if;
  return new;
end $$;
