-- 155 · Diagnóstico de avisos 3: códigos de respuesta de los últimos envíos (sin direcciones ni textos)
do $$
declare r record;
begin
  for r in select h.created c, h.status_code s, (h.content::jsonb)->'estados' e, (h.content::jsonb)->'total' t, left(coalesce(h.error_msg,''),80) m
           from net._http_response h order by h.id desc limit 8 loop
    raise notice 'envio · % · http % · total % · estados % · %', r.c, r.s, r.t, r.e, r.m;
  end loop;
  for r in select creado, left(detalle,120) d from aviso_errores order by id desc limit 5 loop raise notice 'error · % · %', r.creado, r.d; end loop;
  raise notice 'aviso_envios pendientes: %', (select count(*) from aviso_envios);
  for r in select created_at from pedidos_linea order by created_at desc limit 3 loop raise notice 'pedido · %', r.created_at; end loop;
exception when others then raise notice 'diag error: %', sqlerrm;
end $$;
