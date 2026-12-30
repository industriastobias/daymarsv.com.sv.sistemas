-- Logo de Banco Agrícola sin fondo que se adapta al color de la tarjeta (oscuro en claras, blanco en oscuras), pedido del dueño 30 dic 2026
update config_negocio
   set cuentas_banco = (select jsonb_agg(case when e->>'banco' ilike '%agr%cola%' then e || '{"logo":"bancos/agricola-mono.png"}'::jsonb else e end order by o)
                          from jsonb_array_elements(cuentas_banco) with ordinality t(e, o))
 where cuentas_banco is not null and jsonb_typeof(cuentas_banco) = 'array' and jsonb_array_length(cuentas_banco) > 0;
