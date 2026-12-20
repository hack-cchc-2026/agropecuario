-- La tabla ya tiene RLS y grants, pero sin política el servidor no puede crear
-- invitaciones ni recuperaciones. Solo el rol privado de la API puede operarla.
create policy api_enlaces_acceso on recuperaciones_clave
  for all to api_garantia using (true) with check (true);
