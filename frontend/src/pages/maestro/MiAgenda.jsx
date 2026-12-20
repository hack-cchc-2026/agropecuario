import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { DIAS_HABILES, Etiqueta, HORAS, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita } from '../../lib/flujoReclamo.js';

// Maestro: sus visitas (próximas e historial) y su disponibilidad semanal.
export default function MiAgenda() {
  const { datos, error, cargando, recargar } = useCarga(() => api.visitas(), [], 30000);
  const [notas, setNotas] = useState({});
  const [fallo, setFallo] = useState(null);

  const realizada = async (id) => {
    setFallo(null);
    try {
      await api.visitaRealizada(id, notas[id] || undefined);
      recargar();
    } catch (e) {
      setFallo(e.message);
    }
  };

  const lista = datos || [];
  const proximas = lista.filter((v) => ['propuesta', 'agendada'].includes(v.estado));
  const historial = lista.filter((v) => ['realizada', 'cancelada'].includes(v.estado));

  return (
    <Pagina titulo="Mis visitas" subtitulo="Después de la hora agendada puedes registrar la visita realizada. Postventa verifica la reparación y cierra la orden con una foto del trabajo terminado.">
      {fallo && <p className="error" role="alert">{fallo}</p>}
      <Tarjeta titulo="Visitas pendientes de realizar">
        <Estado cargando={cargando} error={error} reintentar={recargar} vacio={proximas.length === 0 && 'No tienes visitas agendadas.'}>
          <ul className="lista-visitas">
            {proximas.map((v) => (
              <li key={v.id} className={v.urgente ? 'urgente' : ''}>
                <div>
                  <strong>{diaLargo(v.fecha)} · {v.hora}</strong> — {v.direccion} {v.unidad}
                  {v.solicitudId && <div className="mono sutil">Reclamo {v.solicitudId}</div>}
                  <div className="sutil">
                    {[v.cliente || 'Cliente', v.telefono, v.descripcion].filter(Boolean).join(' · ')}
                  </div>
                  {v.notas && <div className="sutil">Notas: {v.notas}</div>}
                  <div className="sutil">{pasoVisita(v).siguiente}</div>
                </div>
                <div className="acciones">
                  {v.urgente && <Etiqueta tono="mal">urgente</Etiqueta>}
                  <Etiqueta tono={TONO_VISITA[v.estado]}>{pasoVisita(v).estado}</Etiqueta>
                  {v.estado === 'agendada' && new Date(`${v.fecha}T${v.hora}`) <= new Date() && (
                    <>
                      <input
                        className="nota-corta"
                        placeholder="Qué se hizo"
                        aria-label="Notas de la visita"
                        value={notas[v.id] || ''}
                        onChange={(e) => setNotas({ ...notas, [v.id]: e.target.value })}
                      />
                      <button className="boton chico" onClick={() => realizada(v.id)}>Marcar realizada</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Estado>
      </Tarjeta>

      <Disponibilidad />

      {historial.length > 0 && (
        <Tarjeta titulo="Historial">
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Dirección</th><th>Estado</th><th>Notas</th></tr></thead>
            <tbody>
              {historial.map((v) => (
                <tr key={v.id}>
                  <td>{diaLargo(v.fecha)} {v.hora}</td>
                  <td>{v.direccion} {v.unidad}</td>
                  <td><Etiqueta tono={TONO_VISITA[v.estado]}>{v.estado}</Etiqueta></td>
                  <td className="sutil">{v.notas || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      )}
    </Pagina>
  );
}

// Grilla lunes a viernes × 4 bloques. El maestro (o postventa) marca cuándo puede atender.
export function Disponibilidad({ maestroId, titulo = 'Mi disponibilidad semanal' }) {
  const { usuario } = useAuth();
  const id = maestroId || usuario.id;
  const [marcados, setMarcados] = useState(null);
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    setMarcados(null);
    api.disponibilidad(id)
      .then((l) => setMarcados(new Set(l.map((b) => `${b.diaSemana}|${b.hora}`))))
      .catch((e) => setEstado(e.message));
  }, [id]);

  const alternar = (clave) => {
    const s = new Set(marcados);
    if (s.has(clave)) s.delete(clave);
    else s.add(clave);
    setMarcados(s);
    setEstado(null);
  };

  const guardar = async () => {
    const bloques = [...marcados].map((k) => {
      const [d, h] = k.split('|');
      return { diaSemana: Number(d), hora: h };
    });
    try {
      await api.guardarDisponibilidad(id, bloques);
      setEstado('Disponibilidad guardada');
    } catch (e) {
      setEstado(e.message);
    }
  };

  return (
    <Tarjeta titulo={titulo}>
      {!marcados ? <p className="sutil">{estado || 'Cargando…'}</p> : (
        <>
          <table className="tabla disponibilidad">
            <thead><tr><th>Hora</th>{DIAS_HABILES.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>
              {HORAS.map((h) => (
                <tr key={h}>
                  <td>{h}</td>
                  {DIAS_HABILES.map((d, i) => {
                    const clave = `${i + 1}|${h}`;
                    return (
                      <td key={d}>
                        <label className="casilla">
                          <input type="checkbox" checked={marcados.has(clave)} onChange={() => alternar(clave)} aria-label={`${d} ${h}`} />
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="acciones">
            <button className="boton" onClick={guardar}>Guardar disponibilidad</button>
            {estado && <span className={estado.startsWith('Disponibilidad') ? 'ok-texto' : 'error'}>{estado}</span>}
          </div>
        </>
      )}
    </Tarjeta>
  );
}
