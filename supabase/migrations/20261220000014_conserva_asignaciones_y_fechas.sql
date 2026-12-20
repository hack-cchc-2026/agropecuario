-- El reinicio de la demo conserva la asignación que hizo administración y las
-- fechas CBR registradas, en vez de volver a asociar una vivienda a su dueño ficticio.
alter function reiniciar_demo() rename to reiniciar_demo_sin_asignaciones;
revoke all on function reiniciar_demo_sin_asignaciones() from public, anon, authenticated, api_garantia;

create or replace function reiniciar_demo() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Serializa el snapshot con el consumo/renovación de enlaces. Sin este bloqueo,
  -- una recuperación usada durante el reinicio podría volver a quedar disponible.
  lock table recuperaciones_clave, usuarios in access exclusive mode;
  -- Incluye invitados sin contraseña y propietarios de datos públicos que la API
  -- crea después del núcleo SQL. También conserva la vivienda principal editada.
  create temp table _cuentas_guardadas on commit drop as select * from usuarios;
  create temp table _enlaces_guardados on commit drop as
    select * from recuperaciones_clave where not usada and vence > now();
  create temp table _viviendas_guardadas on commit drop as select * from viviendas;
  create temp table _asignaciones_vivienda on commit drop as
    select id, propietario_id, propietario, ficha->>'fechaInscripcion' as inscripcion from viviendas;

  perform reiniciar_demo_sin_asignaciones();

  insert into usuarios select * from _cuentas_guardadas
    on conflict (id) do update set vivienda_id = excluded.vivienda_id;

  insert into recuperaciones_clave select e.* from _enlaces_guardados e
    where exists (select 1 from usuarios u where u.id = e.usuario_id)
    on conflict (token_hash) do nothing;

  insert into viviendas select v.* from _viviendas_guardadas v
    where v.propietario_id is null or exists (select 1 from usuarios u where u.id = v.propietario_id)
    on conflict (id) do nothing;

  update viviendas v set propietario_id = a.propietario_id, propietario = a.propietario,
    ficha = case when a.inscripcion is null then v.ficha
      else jsonb_set(coalesce(v.ficha, '{}'::jsonb), '{fechaInscripcion}', to_jsonb(a.inscripcion)) end
    from _asignaciones_vivienda a
   where v.id = a.id and (a.propietario_id is null or exists (select 1 from usuarios u where u.id = a.propietario_id));
end;
$$;
revoke all on function reiniciar_demo() from public, anon, authenticated;
grant execute on function reiniciar_demo() to api_garantia;
