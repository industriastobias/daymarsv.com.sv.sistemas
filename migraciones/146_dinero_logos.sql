-- «Entró a» muestra el logo de cada banco (el de Finanzas → Cuentas), no solo un cuadro de color (pedido del dueño 30 dic 2026)
create or replace function dinero_destinos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_usuario_activo() then raise exception 'Sin permiso'; end if;
  return jsonb_build_object(
    'personas', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'nombre', pr.nombre, 'avatar', pr.avatar) order by (lower(coalesce(u.email,'')) = 'aehtobias@gmail.com') desc, pr.nombre)
                  from profiles pr join auth.users u on u.id = pr.id
                 where pr.activo and pr.rol = 'admin' and (coalesce(pr.principal,false) or lower(coalesce(u.email,'')) = 'aehtobias@gmail.com')), '[]'::jsonb),
    'cuentas', coalesce((select jsonb_agg(jsonb_build_object('banco', c->>'banco', 'numero', right(regexp_replace(coalesce(c->>'numero',''), '\D', '', 'g'), 4), 'color', c->>'color', 'logo', c->>'logo'))
                  from config_negocio cn, jsonb_array_elements(coalesce(cn.cuentas_banco, '[]'::jsonb)) c where coalesce(c->>'banco','') <> ''), '[]'::jsonb));
end $$;
