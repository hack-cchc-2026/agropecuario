-- Ejecutar sobre una base local con todas las migraciones. No deja datos de prueba.
begin;
insert into usuarios (id,nombre,email,rol,vivienda_id) values
  ('usr-prueba','Dueño de prueba','persona@example.test','cliente','viv-c08'),
  ('u-cliente-2','Dueño de datos públicos','publico@example.test','cliente','viv-pub-prueba');
update viviendas set propietario_id='usr-prueba', propietario='Dueño de prueba',
  ficha=jsonb_set(ficha,'{fechaInscripcion}','"2025-06-01"') where id='viv-c08';
update usuarios set vivienda_id='viv-c08' where id='u-cliente';
insert into viviendas (id,proyecto_id,proyecto_nombre,codigo,fecha_recepcion,propietario_id,ficha) values
  ('viv-pub-prueba','proy-prueba','Proyecto','Casa prueba','2024-01-01','u-cliente-2','{"fechaInscripcion":"2025-07-01"}');
insert into recuperaciones_clave (token_hash,usuario_id,vence) values ('hash-prueba-sin-secreto','usr-prueba',now()+interval '1 hour');
select reiniciar_demo();
do $$ begin
  if not exists (select 1 from viviendas where id='viv-c08' and propietario_id='usr-prueba' and ficha->>'fechaInscripcion'='2025-06-01') then raise exception 'Se perdió asignación o fecha CBR'; end if;
  if not exists (select 1 from viviendas where id='viv-pub-prueba' and propietario_id='u-cliente-2' and ficha->>'fechaInscripcion'='2025-07-01') then raise exception 'Se perdió vivienda con propietario creado por la API'; end if;
  if not exists (select 1 from usuarios where id='usr-prueba' and vivienda_id='viv-c08') then raise exception 'Se perdió invitado sin contraseña'; end if;
  if not exists (select 1 from usuarios where id='u-cliente' and vivienda_id='viv-c08') then raise exception 'Se perdió vivienda principal de cuenta demo'; end if;
  if not exists (select 1 from recuperaciones_clave where token_hash='hash-prueba-sin-secreto' and not usada and vence>now()) then raise exception 'Se invalidó invitación vigente'; end if;
end $$;
rollback;
