-- Logos y colores de los bancos para la imagen de cuentas (diseño «3 · tarjetas de banco», imágenes que mandó el dueño, 28 dic 2026).
-- Solo se ponen en las cuentas que todavía no tienen logo, para no pisar lo que el dueño cambie en Finanzas → 🏦.
update config_negocio set cuentas_banco = (
  select coalesce(jsonb_agg(
    case
      when (e->>'logo') is null and e->>'banco' ilike '%cuscatl%' then e || '{"logo":"bancos/cuscatlan.png","color":"#115A7D"}'::jsonb
      when (e->>'logo') is null and e->>'banco' ilike '%agr%cola%' then e || '{"logo":"bancos/agricola.png","color":"#2B2A28"}'::jsonb
      else e end order by n), '[]'::jsonb)
  from jsonb_array_elements(cuentas_banco) with ordinality as t(e, n))
where id = 1;
