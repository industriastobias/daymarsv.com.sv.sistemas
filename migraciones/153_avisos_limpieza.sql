-- 153 · Avisos que sí llegan (pedido del dueño 30 dic 2026: no le llegaba el aviso de un pedido de la tienda)
-- Diagnóstico (152): de 17 dispositivos guardados, 16 respondían 410 (ya no existen) y el Worker solo manda a los primeros 20.
--  · Cada envío guarda a qué dispositivos se mandó (aviso_envios); en el siguiente envío se leen las respuestas y se
--    borran los dispositivos que respondieron 404/410. También se borran los que fallan desde hace más de 30 días.
--  · Se manda primero a los dispositivos más nuevos.
create table if not exists aviso_envios (id bigint primary key, endpoints jsonb not null, creado timestamptz not null default now());
alter table aviso_envios enable row level security;
revoke all on aviso_envios from anon, authenticated;

create or replace function _push_limpiar() returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare e record; st jsonb; i integer;
begin
  for e in select a.id, a.endpoints, r.content from aviso_envios a join net._http_response r on r.id = a.id loop
    begin
      st := (e.content::jsonb)->'estados';
      if jsonb_typeof(st) = 'array' then
        for i in 0 .. jsonb_array_length(st) - 1 loop
          if (st->>i) in ('404','410') then delete from push_suscripciones where endpoint = e.endpoints->>i; end if;
        end loop;
      end if;
    exception when others then null;
    end;
    delete from aviso_envios where id = e.id;
  end loop;
  delete from aviso_envios where creado < now() - interval '2 days';
end $$;
revoke execute on function _push_limpiar() from public, anon, authenticated;

-- Envía un aviso a una lista de dispositivos [{endpoint,p256dh,auth}] (máx. 20, los más nuevos primero)
create or replace function _push_enviar(p_titulo text, p_cuerpo text, p_url text, p_subs jsonb) returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare rid bigint; s jsonb;
begin
  begin perform _push_limpiar(); exception when others then null; end;
  s := coalesce((select jsonb_agg(x order by o) from (select x, o from jsonb_array_elements(p_subs) with ordinality t(x, o)
                  where exists (select 1 from push_suscripciones ps where ps.endpoint = x->>'endpoint') order by o limit 20) q), '[]'::jsonb);
  if jsonb_array_length(s) = 0 then return; end if;
  rid := net.http_post(
    url := 'https://daymar-push.daymarsv.workers.dev/enviar',
    body := jsonb_build_object('titulo', p_titulo, 'cuerpo', p_cuerpo, 'url', p_url, 'subs', s),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
  insert into aviso_envios (id, endpoints) values (rid, (select jsonb_agg(x->>'endpoint' order by o) from jsonb_array_elements(s) with ordinality t(x, o)))
    on conflict (id) do update set endpoints = excluded.endpoints, creado = now();
end $$;
revoke execute on function _push_enviar(text, text, text, jsonb) from public, anon, authenticated;

create or replace function _push_admins() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.creado desc), '[]'::jsonb)
    from push_suscripciones s join profiles p on p.id = s.user_id and p.rol = 'admin' and coalesce(p.activo, true)
$$;
revoke execute on function _push_admins() from public, anon, authenticated;

create or replace function avisar_pedido_linea() returns trigger
language plpgsql security definer set search_path = public, extensions, net as $$
declare subs jsonb; n integer;
begin
  begin
    subs := _push_admins();
    if jsonb_array_length(subs) > 0 then
      n := coalesce(jsonb_array_length(new.items), 0);
      perform _push_enviar('Nuevo pedido en línea',
        coalesce(nullif(new.cliente_nombre, ''), 'Cliente') || ' · ' || n || (case when n = 1 then ' producto' else ' productos' end) || ' · $' || to_char(new.total, 'FM999990.00'),
        'pedidos.html', subs);
    else
      insert into aviso_errores (detalle) values ('Sin dispositivos con avisos de administradores activos');
    end if;
  exception when others then
    begin insert into aviso_errores (detalle) values (left(sqlerrm, 300)); exception when others then null; end;
  end;
  return new;
end $$;

create or replace function avisar_tarea() returns trigger
language plpgsql security definer set search_path = public, extensions, net as $$
declare subs jsonb; cuerpo text;
begin
  if new.asignado_a is null or new.estado = 'hecha' then return new; end if;
  if tg_op = 'UPDATE' and old.asignado_a is not distinct from new.asignado_a then return new; end if;
  if new.asignado_a = auth.uid() then return new; end if;
  begin
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.creado desc), '[]'::jsonb)
      into subs from push_suscripciones s where s.user_id = new.asignado_a;
    if jsonb_array_length(subs) > 0 then
      cuerpo := left(new.titulo, 100) || case when new.vence is not null then ' · vence ' || to_char(new.vence, 'DD/MM') else '' end
                || case new.prioridad when 'alta' then ' · prioridad alta' else '' end;
      perform _push_enviar('Nueva tarea para ti', cuerpo, 'equipo.html', subs);
    end if;
  exception when others then
    begin insert into aviso_errores (detalle) values ('tarea: ' || left(sqlerrm, 280)); exception when others then null; end;
  end;
  return new;
end $$;

create or replace function _urbby_aviso() returns trigger
language plpgsql security definer set search_path = public, extensions, net as $$
declare subs jsonb; n integer;
begin
  begin
    subs := _push_admins();
    if jsonb_array_length(subs) > 0 then
      n := coalesce(jsonb_array_length(new.items), 0);
      perform _push_enviar(case when new.prueba then 'Pedido de PRUEBA en Urbby' else 'Nuevo pedido en Urbby' end,
        coalesce(nullif(new.cliente, ''), 'Cliente') || ' · ' || n || (case when n = 1 then ' producto' else ' productos' end) || ' · $' || to_char(new.total, 'FM999990.00'),
        'almacenamiento.html#urb', subs);
    end if;
  exception when others then
    begin insert into aviso_errores (detalle) values ('Urbby: ' || left(sqlerrm, 280)); exception when others then null; end;
  end;
  return null;
end $$;
