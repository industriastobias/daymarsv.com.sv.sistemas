-- 158 · Prueba: la base manda una petición vacía (sin dispositivos) al servidor de avisos con su clave.
-- No le llega ningún aviso a nadie; solo sirve para comprobar que el servidor la acepta.
do $$ declare rid bigint; begin
  rid := net.http_post(url := 'https://daymar-push.daymarsv.workers.dev/enviar',
    body := jsonb_build_object('titulo', 'prueba', 'cuerpo', '', 'url', 'menu.html', 'subs', '[]'::jsonb),
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Clave', (select clave from push_config where id = 1)),
    timeout_milliseconds := 10000);
  raise notice 'prueba enviada (id %)', rid;
exception when others then raise notice 'prueba: %', sqlerrm; end $$;
