-- 113 · Eliminar cuentas del equipo (pedido del dueño, 28 dic 2026)
-- Borra el usuario (ya no puede entrar y desaparece de Usuarios) pero conserva todo lo que hizo:
-- ventas, gastos, actividad, etc. quedan sin vendedor (o con su nombre guardado donde ya estaba).
create or replace function eliminar_cuenta_equipo(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_p profiles%rowtype; r record; v_nullable boolean; v_cascade boolean;
begin
  if not es_principal() then raise exception 'Solo el administrador principal puede eliminar cuentas'; end if;
  select * into v_p from profiles where id = p_id;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if lower(coalesce(v_p.email,'')) = 'aehtobias@gmail.com' then raise exception 'La cuenta del dueño no se puede eliminar'; end if;
  if p_id = auth.uid() then raise exception 'No puedes eliminar tu propia cuenta'; end if;
  if v_p.principal and not es_dueno() then raise exception 'Solo el dueño puede eliminar a otro administrador principal'; end if;

  -- Quita la referencia a esta persona en todas las tablas que la mencionan (sin borrar los registros)
  for r in
    select c.conrelid::regclass as tbl, a.attname as col, c.confdeltype as del, a.attnotnull as nn
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and array_length(c.conkey,1) = 1
       and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       and c.conrelid not in ('public.profiles'::regclass)
       and c.conrelid::regclass::text not like 'auth.%'
  loop
    if r.del = 'c' then continue; end if;            -- ya se borra solo (accesos, avisos)
    if r.nn then raise exception 'No se puede eliminar: % la necesita. Desactívala en su lugar.', r.tbl; end if;
    execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using p_id;
  end loop;

  delete from invitaciones where email = lower(coalesce(v_p.email,''));
  begin delete from auth.sessions where user_id = p_id; exception when others then null; end;
  delete from profiles where id = p_id;
  delete from auth.users where id = p_id;

  insert into bitacora (usuario_id, usuario_nombre, tabla, accion, resumen)
    values (auth.uid(), (select nombre from profiles where id = auth.uid()), 'profiles', 'eliminar',
            'Eliminó la cuenta de ' || coalesce(v_p.nombre, v_p.email, 'un usuario') || coalesce(' (' || v_p.email || ')',''));
end $$;

revoke all on function eliminar_cuenta_equipo(uuid) from public, anon;
grant execute on function eliminar_cuenta_equipo(uuid) to authenticated;
