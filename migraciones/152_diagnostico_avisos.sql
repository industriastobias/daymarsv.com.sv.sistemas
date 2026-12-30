-- 152 · Diagnóstico: ¿por qué no llegan los avisos de pedidos? (solo escribe en el registro del Action; no cambia nada)
do $$
declare r record;
begin
  raise notice 'Dispositivos con avisos: total %, de administradores activos %',
    (select count(*) from push_suscripciones),
    (select count(*) from push_suscripciones s join profiles p on p.id = s.user_id and p.rol = 'admin' and coalesce(p.activo, true));
  for r in select p.rol, coalesce(p.principal,false) pr, count(*) n, max(s.creado) ult from push_suscripciones s left join profiles p on p.id = s.user_id group by 1,2 loop
    raise notice 'Suscripciones · rol % · principal % · % · última %', r.rol, r.pr, r.n, r.ult;
  end loop;
  for r in select creado, detalle from aviso_errores order by id desc limit 5 loop
    raise notice 'aviso_errores % · %', r.creado, r.detalle;
  end loop;
  for r in select created, status_code, left(coalesce(content,''),200) c, error_msg from net._http_response order by id desc limit 15 loop
    raise notice 'http % · % · % · %', r.created, r.status_code, r.c, r.error_msg;
  end loop;
  for r in select created_at, estado from pedidos_linea order by created_at desc limit 3 loop
    raise notice 'pedido % · %', r.created_at, r.estado;
  end loop;
exception when others then raise notice 'diag error: %', sqlerrm;
end $$;
