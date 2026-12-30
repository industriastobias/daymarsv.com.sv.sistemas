-- Nuevo logo de Banco Agrícola (fondo blanco) que mandó el dueño el 30 dic 2026
update config_negocio
   set cuentas_banco = (select jsonb_agg(case when e->>'banco' ilike '%agr%cola%' then e || '{"logo":"bancos/agricola-2.png"}'::jsonb else e end order by o)
                          from jsonb_array_elements(cuentas_banco) with ordinality t(e, o))
 where cuentas_banco is not null and jsonb_typeof(cuentas_banco) = 'array' and jsonb_array_length(cuentas_banco) > 0;
