-- Solo la API privada puede crear y usar enlaces; nunca los roles del navegador.
begin;
set local role api_garantia;
insert into recuperaciones_clave (token_hash,usuario_id,vence)
values ('hash-prueba-permisos','u-cliente',now()+interval '10 minutes');
do $$ begin
  if not exists (select 1 from recuperaciones_clave where token_hash='hash-prueba-permisos') then raise exception 'API no puede leer su enlace'; end if;
end $$;
update recuperaciones_clave set usada=true where token_hash='hash-prueba-permisos';
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from recuperaciones_clave;
    raise exception 'El navegador anónimo pudo acceder a enlaces privados';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin
    insert into recuperaciones_clave (token_hash,usuario_id,vence)
    values ('hash-no-permitido','u-cliente',now()+interval '10 minutes');
    raise exception 'El navegador autenticado pudo crear enlaces privados';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
