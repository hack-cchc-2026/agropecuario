"""Regresión local: python3 reinicio_concurrente.py CONTENEDOR_POSTGRES BASE_DE_PRUEBA."""
import subprocess
import sys

cmd = ['docker', 'exec', '-i', sys.argv[1], 'psql', '-X', '-q', '-U', 'postgres', '-d', sys.argv[2], '-v', 'ON_ERROR_STOP=1', '-At']


def sql(query):
    return subprocess.run(cmd, input=query, text=True, capture_output=True, check=True, timeout=20).stdout.strip()


# Instrumenta solo esta base local: pausa después del snapshot y antes del TRUNCATE.
sql("""
insert into recuperaciones_clave (token_hash,usuario_id,vence)
values ('hash-prueba-concurrencia','u-cliente',now()+interval '1 hour');
alter function reiniciar_demo_sin_asignaciones() rename to reiniciar_demo_base_prueba;
create function reiniciar_demo_sin_asignaciones() returns void language plpgsql as $$
begin
  raise notice 'snapshot_listo';
  perform pg_sleep(2);
  perform reiniciar_demo_base_prueba();
end $$;
""")
try:
    reinicio = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    reinicio.stdin.write('select reiniciar_demo();')
    reinicio.stdin.close()
    for line in reinicio.stderr:
        if 'snapshot_listo' in line:
            break
    else:
        raise AssertionError('El reinicio no llegó al snapshot')
    sql("update recuperaciones_clave set usada=true where token_hash='hash-prueba-concurrencia';")
    assert reinicio.wait(timeout=10) == 0, reinicio.stderr.read()
    assert sql("select usada from recuperaciones_clave where token_hash='hash-prueba-concurrencia';") == 't'
    print('PASS: consumir un enlace durante el reinicio no lo reactiva.')
finally:
    sql("""
    drop function reiniciar_demo_sin_asignaciones();
    alter function reiniciar_demo_base_prueba() rename to reiniciar_demo_sin_asignaciones;
    delete from recuperaciones_clave where token_hash='hash-prueba-concurrencia';
    """)
