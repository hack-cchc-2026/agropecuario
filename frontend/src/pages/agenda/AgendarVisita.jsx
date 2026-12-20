import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita } from '../../lib/flujoReclamo.js';
import VisitaClara from '../../components/VisitaClara.jsx';
import LlamadaVisita from '../../components/LlamadaVisita.jsx';
import AgendaPostventa from './AgendaPostventa.jsx';

// Postventa agenda la visita a partir del reclamo triado por el agente (los urgentes primero).
// El cliente o arrendatario no agenda: ve sus visitas y confirma o pide cambiar la hora.


export default function AgendarVisita() {
  const [params] = useSearchParams();
  const solicitudId = params.get('solicitudId') || '';
  return <AgendaPorReclamo key={solicitudId} solicitudId={solicitudId} />;
}

function AgendaPorReclamo({ solicitudId }) {
  const { usuario } = useAuth();
  const postventa = ['trabajador', 'superadmin'].includes(usuario.rol);
  const visitas = useCarga(() => api.visitas(), [], 30000);
  const [mensaje, setMensaje] = useState(null);
  const [error, setError] = useState(null);

  const responder = async (id, digito) => {
    try {
      await api.responderVisita(id, digito);
      setError(null);
      setMensaje(digito === '1' ? 'Confirmaste la visita.' : 'Postventa recibió tu solicitud de cambio.');
      visitas.recargar();
    } catch (err) {
      setError(err.message);
    }
  };

  const proximas = (visitas.datos || []).filter((v) => ['propuesta', 'agendada'].includes(v.estado));
  const historial = (visitas.datos || []).filter((v) => ['realizada', 'cancelada'].includes(v.estado));

  return (
    <Pagina
      titulo={postventa ? 'Agendar visita' : 'Mis visitas'}
      subtitulo={postventa
        ? 'Elige el reclamo (urgentes primero), el maestro, el día y la hora. Llavi recomienda el maestro y la hora más próxima.'
        : 'Aquí ves quién irá a tu casa, qué día y para qué. Dinos si puedes recibirlo o necesitas otra hora.'}
    >
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}

      {!postventa && proximas.length > 0 && <div className="visitas-tarjetas">{proximas.map((v) => (
        <article className="visita-con-llamada" key={v.id}>
          <VisitaClara visita={v} />
          <LlamadaVisita visita={v} onCambio={visitas.recargar} />
        </article>
      ))}</div>}

      {postventa && <AgendaPostventa solicitudInicial={solicitudId} visitas={visitas.datos} alAgendar={visitas.recargar} />}

      {postventa && proximas.length > 0 && (
        <Tarjeta titulo="Visitas ya propuestas o confirmadas">
          <ul className="lista-visitas">
            {proximas.map((v) => (
              <li key={v.id} className={v.urgente ? 'urgente' : ''}>
                <div>
                  <strong>{diaLargo(v.fecha)} · {v.hora}</strong> — {v.maestro} <span className="sutil">({v.especialidad})</span>
                  <div className="sutil">{v.direccion} {v.unidad}{v.descripcion ? ` · ${v.descripcion}` : ''}</div>
                  {v.solicitudId && <div className="mono sutil">Reclamo {v.solicitudId}</div>}
                  <div>{pasoVisita(v).siguiente}</div>
                </div>
                <div className="acciones">
                  {v.urgente && <Etiqueta tono="mal">urgente</Etiqueta>}
                  <Etiqueta tono={TONO_VISITA[v.estado]}>{pasoVisita(v).estado}</Etiqueta>
                  {postventa ? null : v.confirmacionCliente === 'confirmada' ? (
                    <Etiqueta tono="ok">confirmaste</Etiqueta>
                  ) : (
                    <>
                      <button className="boton chico" onClick={() => responder(v.id, '1')}>Confirmo</button>
                      <button className="boton chico secundario" onClick={() => responder(v.id, '2')}>Cambiar hora</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      {!postventa && (visitas.cargando || visitas.error) && (
        <Estado cargando={visitas.cargando} error={visitas.error} reintentar={visitas.recargar} />
      )}
      {!postventa && proximas.length === 0 && !visitas.cargando && !visitas.error && (
        <Tarjeta titulo="Sin visitas por ahora">
          <p>Cuando tu problema necesite un maestro, el equipo de ayuda buscará una hora. Aquí podrás verla y confirmarla.</p>
          <Link className="boton" to="/reportar">Contar un problema en mi casa</Link>
        </Tarjeta>
      )}

      {!postventa && error && <p className="error" role="alert">{error}</p>}

      {historial.length > 0 && (
        <Tarjeta titulo="Historial de visitas">
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Maestro</th><th>Estado</th><th>Detalle</th></tr></thead>
            <tbody>
              {historial.map((v) => (
                <tr key={v.id}>
                  <td>{diaLargo(v.fecha)} {v.hora}</td>
                  <td>{v.maestro}</td>
                  <td><Etiqueta tono={TONO_VISITA[v.estado]}>{v.estado === 'realizada' ? 'Visita realizada' : v.estado}</Etiqueta></td>
                  <td className="sutil">{v.notas || v.descripcion || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      )}
    </Pagina>
  );
}
