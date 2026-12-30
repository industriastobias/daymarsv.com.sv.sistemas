-- 159 · Resultado de la prueba 158 (solo el código de respuesta del servidor de avisos: 200 = aceptó la clave).
do $$ declare c int; begin
  select status_code into c from net._http_response order by id desc limit 1;
  raise notice 'respuesta del servidor de avisos: %', c;
exception when others then raise notice 'resultado: %', sqlerrm; end $$;
