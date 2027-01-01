-- 163 · Metas anteriores («C · gráfica por mes», elegida por el dueño el 2 ene 2027).
-- Antes solo se guardaba la meta actual: al cambiarla se perdía la anterior. Ahora cada vez que se abre Metas
-- se guarda una «foto» de la meta de la tienda y de cada persona del periodo actual (día, semana y mes) en metas_historial.
-- metas_historia(p_tipo, p_n) devuelve los últimos p_n periodos (sin el actual) con lo vendido y la meta que tenían
-- (los periodos antes de esta migración salen sin meta). Lo vendido se cuenta igual que siempre (_metas_vendido).

create table if not exists metas_historial (
  tipo text not null check (tipo in ('dia','semana','mes')),
  inicio date not null,
  fin date not null,
  quien text not null,               -- 'tienda' o el id de la persona
  meta numeric(12,2) not null,
  auto boolean not null default false,
  actualizado timestamptz not null default now(),
  primary key (tipo, inicio, quien)
);
alter table metas_historial enable row level security;   -- solo por las funciones de abajo

create or replace function metas_historia(p_tipo text, p_n int default 6) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tz constant text := 'America/El_Salvador';
  loc timestamp := now() at time zone tz;
  t text; a jsonb; x jsonb; ps date; pe date; d0 timestamptz; d1 timestamptz; i int; n int := least(greatest(coalesce(p_n, 6), 1), 24);
  cur date; res jsonb := '[]'::jsonb; tm numeric; eq jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador puede ver metas anteriores'; end if;
  if p_tipo not in ('dia','semana','mes') then raise exception 'Tipo de meta inválido'; end if;

  -- foto de las metas del periodo actual (día, semana y mes)
  foreach t in array array['dia','semana','mes'] loop
    a := metas_avance(t);
    delete from metas_historial where tipo = t and inicio = (a->>'desde')::date;
    if (a->'tienda'->>'meta') is not null and (a->'tienda'->>'meta')::numeric > 0 then
      insert into metas_historial (tipo, inicio, fin, quien, meta, auto)
      values (t, (a->>'desde')::date, (a->>'hasta')::date, 'tienda', (a->'tienda'->>'meta')::numeric, coalesce((a->'tienda'->>'auto')::boolean, false));
    end if;
    for x in select * from jsonb_array_elements(coalesce(a->'equipo', '[]'::jsonb)) loop
      if (x->>'meta') is not null and (x->>'meta')::numeric > 0 then
        insert into metas_historial (tipo, inicio, fin, quien, meta, auto)
        values (t, (a->>'desde')::date, (a->>'hasta')::date, x->>'id', (x->>'meta')::numeric, coalesce((x->>'auto')::boolean, false))
        on conflict (tipo, inicio, quien) do update set meta = excluded.meta, fin = excluded.fin, auto = excluded.auto, actualizado = now();
      end if;
    end loop;
  end loop;

  -- periodos anteriores del calendario
  cur := case p_tipo when 'dia' then loc::date when 'semana' then date_trunc('week', loc)::date else date_trunc('month', loc)::date end;
  for i in reverse n..1 loop
    if p_tipo = 'dia' then ps := cur - i; pe := ps;
    elsif p_tipo = 'semana' then ps := cur - 7 * i; pe := ps + 6;
    else ps := (cur - make_interval(months => i))::date; pe := (ps + interval '1 month - 1 day')::date; end if;
    d0 := ps::timestamp at time zone tz; d1 := (pe + 1)::timestamp at time zone tz;
    select h.meta into tm from metas_historial h where h.tipo = p_tipo and h.quien = 'tienda' and h.inicio between ps and pe order by h.actualizado desc limit 1;
    if not found then tm := null; end if;
    select coalesce(jsonb_agg(to_jsonb(e) order by e.nombre), '[]'::jsonb) into eq from (
      select p.id, p.nombre, p.avatar,
             (select h.meta from metas_historial h where h.tipo = p_tipo and h.quien = p.id::text and h.inicio between ps and pe order by h.actualizado desc limit 1) meta,
             _metas_vendido(p.id, d0, d1) vendido
        from profiles p
    ) e where e.meta is not null or e.vendido > 0;
    res := res || jsonb_build_array(jsonb_build_object('desde', ps, 'hasta', pe, 'meta', tm, 'vendido', _metas_vendido(null, d0, d1), 'equipo', eq));
  end loop;
  return jsonb_build_object('periodos', res);
end $$;
revoke execute on function metas_historia(text, int) from public, anon;
grant execute on function metas_historia(text, int) to authenticated;

notify pgrst, 'reload schema';
