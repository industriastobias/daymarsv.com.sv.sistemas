-- 134 · Departamento, municipio y distrito del cliente (pedido del dueño 29 dic 2026)
alter table clientes add column if not exists departamento text;
alter table clientes add column if not exists municipio text;
alter table clientes add column if not exists distrito text;
