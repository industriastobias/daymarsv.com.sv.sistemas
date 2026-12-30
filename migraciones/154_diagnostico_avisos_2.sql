-- 154 · Diagnóstico de avisos (solo cuenta dispositivos y códigos de respuesta; no muestra direcciones ni textos)
do $$
declare r record;
begin
  for r in select p.rol, s.dispositivo, s.creado, left(split_part(s.endpoint,'/',3),40) host from push_suscripciones s left join profiles p on p.id = s.user_id order by s.creado desc limit 10 loop
    raise notice 'disp · % · % · % · %', r.rol, r.dispositivo, r.creado, r.host;
  end loop;
  for r in select r.created, r.status_code, (r.content::jsonb)->'estados' est, left(coalesce(r.error_msg,''),80) err
           from net._http_response r order by r.id desc limit 8 loop
    raise notice 'envio · % · http % · estados % · %', r.created, r.status_code, r.est, r.err;
  end loop;
  for r in select creado, left(detalle,120) d from aviso_errores order by id desc limit 5 loop
    raise notice 'error · % · %', r.creado, r.d;
  end loop;
  raise notice 'aviso_envios pendientes: %', (select count(*) from aviso_envios);
  for r in select created_at from pedidos_linea order by created_at desc limit 3 loop raise notice 'pedido · %', r.created_at; end loop;
exception when others then raise notice 'diag error: %', sqlerrm;
end $$;
