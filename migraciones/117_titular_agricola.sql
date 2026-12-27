-- Nombre completo de la titular de la cuenta de Banco Agrícola (dato del dueño, 28 dic 2026).
update config_negocio set cuentas_banco = (
  select coalesce(jsonb_agg(
    case when e->>'numero' = '3119252168' then e || '{"titular":"Paola Tatiana Palacios Miranda"}'::jsonb else e end
    order by n), '[]'::jsonb)
  from jsonb_array_elements(cuentas_banco) with ordinality as t(e, n))
where id = 1;
