import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, HORAS, ORDEN_PRIORIDAD, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita, visitasActivas } from '../../lib/flujoReclamo.js';
import VisitaClara from '../../components/VisitaClara.jsx';
import LlamadaVisita from '../../components/LlamadaVisita.jsx';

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
  const bloques = useCarga(() => (postventa ? api.bloques({ dias: 6 }) : Promise.resolve({ bloques: [] })), []);
  const visitas = useCarga(() => api.visitas(), [], 30000);
  const solicitudes = useCarga(() => (postventa ? api.solicitudes() : Promise.resolve([])), []);

  const [elegido, setElegido] = useState(null);
  const [form, setForm] = useState({ telefono: '', solicitudId });
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [error, setError] = useState(null);

  // fecha → hora → [bloques de cada maestro]
  const porDia = useMemo(() => {
    const m = new Map();
    for (const b of bloques.datos?.bloques || []) {
      if (!m.has(b.fecha)) m.set(b.fecha, new Map(HORAS.map((h) => [h, []])));
      m.get(b.fecha).get(b.hora)?.push(b);
    }
    return [...m.entries()];
  }, [bloques.datos]);

  // Solo los reclamos que de verdad necesitan maestro; los demás se resuelven con instrucciones
  const abiertas = (solicitudes.datos || [])
    .filter((s) => !['cerrada', 'rechazada'].includes(s.estado) && s.requiereVisita !== false)
    .sort((a, b) => (ORDEN_PRIORIDAD[a.prioridad] ?? 2) - (ORDEN_PRIORIDAD[b.prioridad] ?? 2) || (b.urgente ? 1 : 0) - (a.urgente ? 1 : 0));
  const sinVisita = (solicitudes.datos || []).filter((s) => s.requiereVisita === false && !['cerrada', 'rechazada'].includes(s.estado)).length;
  const reclamo = abiertas.find((s) => s.id === form.solicitudId);
  const datosVisita = {
    direccion: form.direccion ?? reclamo?.viviendaDireccion ?? '',
    unidad: form.unidad ?? reclamo?.viviendaCodigo ?? '',
    notas: form.notas ?? reclamo?.descripcion?.slice(0, 200) ?? '',
  };
  const campo = (k) => ({ name: k, value: form[k] ?? datosVisita[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const visitaActiva = visitasActivas(visitas.datos || []).get(form.solicitudId);

  const elegirReclamo = (id) => {
    setForm({ telefono: form.telefono, solicitudId: id });
  };

  const agendar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const v = await api.agendarVisita({
        maestroId: elegido.maestroId, fecha: elegido.fecha, hora: elegido.hora,
        ...datosVisita, telefono: form.telefono,
        viviendaId: reclamo?.viviendaId, solicitudId: reclamo?.id,
      });
      setMensaje(`Visita propuesta para el ${diaLargo(v.fecha)} a las ${v.hora} con ${v.maestro}. La hora todavía debe confirmarse.`);
      solicitudes.recargar();
      setElegido(null);
      bloques.recargar();
      visitas.recargar();
    } catch (err) {
      setError(err.status === 409 ? 'Ese bloque se acaba de ocupar. Elige otro.' : err.message);
      bloques.recargar();
    } finally {
      setEnviando(false);
    }
  };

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
        ? `Elige el reclamo (los urgentes van primero) y un bloque libre del maestro. ${sinVisita ? `${sinVisita} reclamo(s) no necesitan visita: el asistente ya le explicó al propietario qué hacer.` : ''}`
        : 'Aquí ves quién irá a tu casa, qué día y para qué. Dinos si puedes recibirlo o necesitas otra hora.'}
    >
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}

      {!postventa && proximas.length > 0 && <div className="visitas-tarjetas">{proximas.map((v) => (
        <article className="visita-con-llamada" key={v.id}>
          <VisitaClara visita={v} />
          <LlamadaVisita visita={v} onCambio={visitas.recargar} />
        </article>
      ))}</div>}

      {postventa && proximas.length > 0 && (
        <Tarjeta titulo="Visitas pendientes de realizar">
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

      {postventa && (
      <Tarjeta titulo="Horas disponibles">
        <Estado cargando={bloques.cargando} error={bloques.error} reintentar={bloques.recargar} vacio={porDia.length === 0 && 'No hay bloques libres en los próximos días hábiles.'}>
          <div className="agenda-grilla" role="grid" aria-label="Bloques libres por día">
            {porDia.map(([fecha, horas]) => (
              <div key={fecha} className="agenda-dia" role="row">
                <h4>{diaLargo(fecha)}</h4>
                {[...horas.entries()].map(([hora, lista]) => (
                  <div key={hora} className="agenda-hora">
                    <span className="sutil">{hora}</span>
                    {lista.length === 0 ? (
                      <span className="bloque ocupado">ocupado</span>
                    ) : (
                      lista.map((b) => {
                        const activo = elegido && elegido.fecha === b.fecha && elegido.hora === b.hora && elegido.maestroId === b.maestroId;
                        return (
                          <button
                            key={b.maestroId}
                            type="button"
                            className={`bloque ${activo ? 'elegido' : ''}`}
                            aria-pressed={activo}
                            onClick={() => { setElegido(b); setMensaje(null); }}
                            title={`${b.maestro} · ${b.especialidad}`}
                          >
                            {b.maestro.split(' ')[0]} <span className="sutil">{b.especialidad?.split(' ')[0]}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Estado>
      </Tarjeta>
      )}

      {postventa && elegido && (
        <Tarjeta titulo={`Proponer: ${diaLargo(elegido.fecha)} a las ${elegido.hora} con ${elegido.maestro}`}>
          <form noValidate className="formulario" onSubmit={agendar}>
            {(abiertas.length > 0 || form.solicitudId) && (
              <label>
                Reclamo
                <select name="solicitudId" value={form.solicitudId} onChange={(e) => elegirReclamo(e.target.value)}>
                  <option value="">Visita sin reclamo</option>
                  {form.solicitudId && !reclamo && <option value={form.solicitudId}>Reclamo {form.solicitudId}</option>}
                  {abiertas.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} · {(s.prioridad || 'sin triaje').toUpperCase()} · {s.viviendaCodigo} · {s.descripcion?.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>Dirección<input required placeholder="Calle y número, comuna" {...campo('direccion')} /></label>
            <label>Depto o número de casa<input required placeholder="Ej.: depto 504 o casa 12" {...campo('unidad')} /></label>
            <label>Teléfono del propietario<input required type="tel" placeholder="+56 9 ..." {...campo('telefono')} /></label>
            <label>Notas para el maestro (opcional)<input {...campo('notas')} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            {visitaActiva && <p>Ya existe una visita para este reclamo. <Link to={`/agenda?solicitudId=${encodeURIComponent(form.solicitudId)}`}>Ver en agenda</Link></p>}
            {solicitudes.error && <Estado error={solicitudes.error} reintentar={solicitudes.recargar} />}
            {form.solicitudId && !reclamo && !solicitudes.cargando && !solicitudes.error && <p role="status">Este reclamo no está disponible para agendar.</p>}
            <div className="acciones">
              <button className="boton" disabled={enviando || Boolean(visitaActiva || (form.solicitudId && !reclamo))}>{enviando ? 'Guardando…' : 'Proponer visita'}</button>
              <button type="button" className="boton secundario" onClick={() => setElegido(null)}>Elegir otro bloque</button>
            </div>
          </form>
        </Tarjeta>
      )}
      {!elegido && error && <p className="error" role="alert">{error}</p>}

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
