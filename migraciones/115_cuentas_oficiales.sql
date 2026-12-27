-- Cuentas oficiales de DAYMAR JEWELRY y contacto para la imagen de cuentas (datos dados por el dueño, 28 dic 2026).
-- Solo números para recibir transferencias (sin claves ni tarjetas). Solo se llenan si la lista sigue vacía,
-- para no pisar lo que el dueño ya haya escrito en Finanzas → 🏦.
alter table config_negocio add column if not exists cuentas_banco jsonb not null default '[]'::jsonb;
alter table config_negocio add column if not exists cuentas_contacto jsonb not null default '{}'::jsonb;

update config_negocio
   set cuentas_banco = '[
     {"banco":"Banco Cuscatlán","tipo":"Ahorro","numero":"404489000115064","titular":"Alexander Ernesto Hernandez Tobias","logo":null},
     {"banco":"Banco Agrícola","tipo":"Ahorro","numero":"3119252168","titular":"Paola Palacios","logo":null}
   ]'::jsonb
 where id = 1 and (cuentas_banco is null or cuentas_banco = '[]'::jsonb);

update config_negocio
   set cuentas_contacto = '{"whatsapp":"6671-1569","correo":"Daymarsv@gmail.com"}'::jsonb
 where id = 1 and (cuentas_contacto is null or cuentas_contacto = '{}'::jsonb);
