-- Cuentas de banco del negocio para que los clientes paguen por transferencia (pedido del dueño, 28 dic 2026).
-- Lista JSON: [{"banco":"…","tipo":"Ahorro","numero":"…","titular":"…"}]. Solo datos para recibir pagos (sin claves ni tarjetas).
-- La ven los usuarios activos (política ver_config) y la cambian los administradores (política admin_config).
alter table config_negocio add column if not exists cuentas_banco jsonb not null default '[]'::jsonb;
