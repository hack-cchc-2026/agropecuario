import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita } from '../../lib/flujoReclamo.js';
import { Disponibilidad } from '../maestro/MiAgenda.jsx';

// Trabajador de postventa: agenda de los 3 maestros. Las urgencias que propone el asistente
// quedan "por confirmar": el trabajador tiene la última palabra (confirma o reasigna).
// Solo se cierra una visita cuando ya llegó su hora
const yaEmpezo = (v) => new Date(`${v.fecha}T${v.hora}`) <= new Date();

export default function AgendaMaestros() {
  const [params] = useSearchParams();
  const solicitudId = params.get('solicitudId');
  const [filtro, setFiltro] = useState(solicitudId ? 'todas' : 'activas');
  const { datos, error, cargando, recargar } = useCarga(() => api.visitas(), [], 20000);
  const maestros = useCarga(() => api.maestros(), []);
  const avisos = useCarga(() => api.estadoAvisos(), []);
  const [verMaestro, setVerMaestro] = useState('');
  const [fallo, setFallo] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [reasignando, setReasignando] = useState(null);

  const accion = async (fn, ok) => {
    setFallo(null);
    setMensaje(null);
    try {
      await fn();
      if (ok) setMensaje(ok);
      recargar();
    } catch (e) {
      setFallo(e.message);
    }
  };

  const lista = (datos || []).filter((v) => {
    if (solicitudId && v.solicitudId !== solicitudId) return false;
    if (filtro === 'activas') return ['propuesta', 'agendada'].includes(v.estado);
    if (filtro === 'historial') return ['realizada', 'cancelada'].includes(v.estado);
    return true;
  });
  const propuestas = lista.filter((v) => v.estado === 'propuesta' && v.urgente);

  return (
    <Pagina
      titulo="Agenda de visitas"
      subtitulo="Lunes a viernes, 9:00 a 17:30. Visitas de 1 hora a las 9, 11, 13 y 15 h, con tiempo de traslado entre visitas."
    >
      {propuestas.length > 0 && (
        <Tarjeta titulo={`Urgencias por confirmar (${propuestas.length})`} className="alerta-critica">
          <p className="sutil">Hay bloques propuestos para reclamos urgentes. Confirma, reasigna o cancela: tú decides.</p>
        </Tarjeta>
      )}
      {avisos.datos && (
        <p className="sutil">
          Avisos: llamada {avisos.datos.llamada} · WhatsApp {avisos.datos.whatsapp} · correo {avisos.datos.email}
        </p>
      )}
      {fallo && <p className="error" role="alert">{fallo}</p>}
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      {solicitudId && <p>Reclamo <span className="mono">{solicitudId}</span> · <Link to="/agenda">Ver todas las visitas</Link></p>}

      <div className="filtros">
        {[['activas', 'Pendientes de realizar'], ['historial', 'Historial'], ['todas', 'Todas']].map(([k, t]) => (
          <button key={k} className={`boton chico ${filtro === k ? '' : 'secundario'}`} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t}</button>
        ))}
      </div>

      <Tarjeta>
        <Estado cargando={cargando} error={error} reintentar={recargar} vacio={lista.length === 0 && 'No hay visitas en esta vista.'}>
          <table className="tabla">
            <thead><tr><th>Visita</th><th>Lugar, motivo y acciones</th></tr></thead>
            <tbody>
              {lista.map((v) => (
                <tr key={v.id} className={v.urgente ? 'fila-urgente' : ''}>
                  <td className="sin-corte">{diaLargo(v.fecha)} · {v.hora}<br /><span className="sutil">{v.maestro}</span></td>
                  <td className="celda-ancha">
                    <strong>{v.viviendaCodigo || v.direccion}</strong> <span className="sutil">· {v.cliente}</span>
                    {v.solicitudId && <div className="mono sutil">Reclamo {v.solicitudId}</div>}
                    <div className="recorte">{v.descripcion || v.notas || '—'}</div>
                    {v.motivoUrgencia && <div className="error">{v.motivoUrgencia}</div>}
                    <div className="visita-estado">
                    <Etiqueta tono={TONO_VISITA[v.estado]}>{pasoVisita(v).estado}</Etiqueta>
                    {v.urgente && <> <Etiqueta tono="mal">urgente</Etiqueta></>}
                    {v.confirmacionCliente && <span className="sutil"> cliente: {v.confirmacionCliente}</span>}
                    </div>
                    <p>{pasoVisita(v).siguiente}</p>
                    <div className="acciones">
                      {v.estado === 'propuesta' && (
                        <button className="boton chico" onClick={() => accion(() => api.confirmarVisita(v.id), 'Bloque agendado. Falta la respuesta del cliente.')}>Confirmar bloque</button>
                      )}
                      {['propuesta', 'agendada'].includes(v.estado) && (
                        <>
                          <button className="boton chico secundario" onClick={() => setReasignando(reasignando === v.id ? null : v.id)}>Reasignar</button>
                          {v.estado === 'agendada' && <button className="boton chico secundario" onClick={() => accion(() => api.llamarCliente(v.id), 'Solicitud de llamada registrada. El cliente puede confirmar marcando 1.')}>Llamar</button>}
                          <button className="boton chico peligro" onClick={() => accion(() => api.cancelarVisita(v.id, 'Cancelada por postventa'))}>Cancelar</button>
                        </>
                      )}
                      {v.estado === 'agendada' && yaEmpezo(v) && (
                        <button className="boton chico secundario" onClick={() => accion(() => api.visitaRealizada(v.id))}>Realizada</button>
                      )}
                    </div>
                    {reasignando === v.id && (
                      <Reasignar visita={v} onListo={() => { setReasignando(null); recargar(); }} onError={setFallo} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Estado>
      </Tarjeta>

      <Tarjeta titulo="Disponibilidad de cada maestro">
        <label className="en-linea">
          Maestro{' '}
          <select value={verMaestro} onChange={(e) => setVerMaestro(e.target.value)}>
            <option value="">Elige un maestro</option>
            {(maestros.datos || []).map((m) => <option key={m.id} value={m.id}>{m.nombre} · {m.especialidad}</option>)}
          </select>
        </label>
      </Tarjeta>
      {verMaestro && (
        <Disponibilidad
          maestroId={verMaestro}
          titulo={`Semana de ${(maestros.datos || []).find((m) => m.id === verMaestro)?.nombre || 'maestro'}`}
        />
      )}
    </Pagina>
  );
}

function Reasignar({ visita, onListo, onError }) {
  const { datos } = useCarga(() => api.bloques({ dias: 5 }), []);
  const [valor, setValor] = useState('');
  const bloques = datos?.bloques || [];

  const guardar = async () => {
    const b = bloques[Number(valor)];
    if (!b) return;
    try {
      await api.reasignarVisita(visita.id, { maestroId: b.maestroId, fecha: b.fecha, hora: b.hora });
      onListo();
    } catch (e) {
      onError(e.message);
    }
  };

  return (
    <div className="acciones reasignar">
      <select value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Nuevo bloque">
        <option value="">Nuevo bloque…</option>
        {bloques.slice(0, 40).map((b, i) => (
          <option key={`${b.fecha}${b.hora}${b.maestroId}`} value={i}>{diaLargo(b.fecha)} {b.hora} · {b.maestro} ({b.especialidad})</option>
        ))}
      </select>
      <button className="boton chico" disabled={valor === ''} onClick={guardar}>Guardar</button>
    </div>
  );
}
