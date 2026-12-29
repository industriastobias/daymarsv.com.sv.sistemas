-- 138 · El seguimiento de la tienda muestra también el logo de la paquetería (pedido del dueño 29 dic 2026).
-- El logo viene de envios.datos.logo (lo da Boxful al crear o agregar la guía). Solo enlaces https.
create or replace function _envio_publico(p_venta uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_venta is null then null else coalesce(
    (select jsonb_build_object('envia', jsonb_strip_nulls(jsonb_build_object('empresa', nullif(e.courier,''), 'guia', e.guia, 'rastreo', nullif(e.tracking_url,''),
              'logo', coalesce(case when coalesce(e.datos->>'logo','') ~* '^https://' then e.datos->>'logo' end,
                (select x.datos->>'logo' from envios x where lower(coalesce(x.courier,'')) = lower(coalesce(e.courier,'')) and coalesce(x.courier,'') <> ''
                    and coalesce(x.datos->>'logo','') ~* '^https://' order by x.created_at desc limit 1)))))
       from envios e where e.venta_id = p_venta and e.entorno = 'real' and coalesce(e.estado_codigo,-1) <> 5
       order by e.created_at desc limit 1),
    (select jsonb_build_object('envia', jsonb_build_object('empresa', v.empresa_envio))
       from ventas v where v.id = p_venta and coalesce(v.empresa_envio,'') <> '')) end
$$;
revoke execute on function _envio_publico(uuid) from public, anon, authenticated;
