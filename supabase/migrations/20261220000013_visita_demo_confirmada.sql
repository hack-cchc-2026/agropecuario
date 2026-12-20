alter function reiniciar_demo() rename to reiniciar_demo_cartera;
revoke all on function reiniciar_demo_cartera() from public, anon, authenticated, api_garantia;

create function reiniciar_demo() returns void
language plpgsql security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'America/Santiago')::date;
  fecha_demo date := hoy - case extract(isodow from hoy) when 1 then 3 when 7 then 2 else 1 end;
begin
  perform reiniciar_demo_cartera();

  update ordenes set fecha_propuesta = fecha_demo, fecha_visita = fecha_demo where id = 'ord-002';
  update decisiones set fecha_propuesta = fecha_demo where id = 'dec-000';

  insert into visitas (id, solicitud_id, vivienda_id, maestro_id, cliente_id, fecha, hora, estado,
                       direccion, unidad, confirmacion_cliente, creada_en)
  select 'vis-demo-002', s.id, v.id, 'u-maestro-3', v.propietario_id, fecha_demo, time '15:00', 'agendada',
         v.direccion, v.codigo, 'confirmada', s.creada_en
    from solicitudes s join viviendas v on v.id = s.vivienda_id
   where s.id = 'sol-000';
end;
$$;

revoke all on function reiniciar_demo() from public, anon, authenticated;
grant execute on function reiniciar_demo() to api_garantia;
