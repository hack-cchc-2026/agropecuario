import { useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Criticidad, Estado, Tarjeta } from '../../components/ui.jsx';
import { HORAS, diaLargo } from '../../lib/formato.js';

// Agenda de postventa en tres pasos: reclamo (urgentes primero) → maestro → día → hora.
// Al elegir un reclamo se recomienda el maestro de la especialidad y su hora libre más próxima.
// Las horas tomadas desaparecen: la base no permite dos visitas del mismo maestro en el mismo bloque.

const GRUPOS = [
  ['urgente', 'Urgentes'],
  ['moderada', 'Moderados'],
  ['leve', 'Leves'],
  [null, 'Sin clasificar todavía'],
];

const primerNombre = (n = '') => n.split(' ')[0];

function ventanaTexto(p) {
  if (!p?.desde) return null;
  const [fd, hd] = p.desde.split(' ');
  const [fh, hh] = (p.hasta || '').split(' ');
  return `${diaLargo(fd)} ${hd} a ${fh && fh !== fd ? `${diaLargo(fh)} ` : ''}${hh || ''}`;
}

export default function AgendaPostventa({ solicitudInicial = '', visitas, alAgendar }) {
  const solicitudes = useCarga(() => api.solicitudes(), [], 30000);
  const maestros = useCarga(() => api.maestros(), []);

  const [soloNuevas, setSoloNuevas] = useState(false);
  const [solId, setSolId] = useState(solicitudInicial);
  const [reco, setReco] = useState(null);
  const [maestroId, setMaestroId] = useState(null);
  const [fecha, setFecha] = useState(null);
  const [hora, setHora] = useState(null);
  const [form, setForm] = useState({});
  const [revisadas, setRevisadas] = useState(() => new Set());
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [error, setError] = useState(null);

  const bloques = useCarga(
    () => (maestroId ? api.bloques({ dias: 8, maestroId }) : Promise.resolve({ bloques: [] })),
    [maestroId],
  );

  // Reclamos con visita activa ya no están en la cola
  const conVisita = useMemo(() => new Set((visitas || [])
    .filter((v) => ['propuesta', 'agendada'].includes(v.estado) && v.solicitudId).map((v) => v.solicitudId)), [visitas]);

  const cola = useMemo(() => (solicitudes.datos || [])
    .filter((s) => !['cerrada', 'rechazada'].includes(s.estado) && s.requiereVisita !== false && !conVisita.has(s.id)),
  [solicitudes.datos, conVisita]);
  const esNueva = (s) => !s.revisadaEn && !revisadas.has(s.id);
  const nuevas = cola.filter(esNueva);
  const visibles = soloNuevas ? nuevas : cola;
  const sinVisita = (solicitudes.datos || []).filter((s) => s.requiereVisita === false && !['cerrada', 'rechazada'].includes(s.estado)).length;

  const reclamo = cola.find((s) => s.id === solId) || (solicitudes.datos || []).find((s) => s.id === solId);

  // fecha → horas libres del maestro elegido
  const dias = useMemo(() => {
    const m = new Map();
    for (const b of bloques.datos?.bloques || []) {
      if (!m.has(b.fecha)) m.set(b.fecha, new Set());
      m.get(b.fecha).add(b.hora);
    }
    return [...m.entries()];
  }, [bloques.datos]);
  const libresDelDia = dias.find(([f]) => f === fecha)?.[1] || new Set();
  const maestro = (maestros.datos || []).find((m) => m.id === maestroId);

  const elegirReclamo = async (s) => {
    setSolId(s.id);
    setMensaje(null);
    setError(null);
    setForm({});
    setReco(null);
    if (esNueva(s)) {
      setRevisadas((r) => new Set(r).add(s.id));
      api.marcarRevisada(s.id).catch(() => {});
    }
    try {
      const r = await api.recomendacion(s.id);
      setReco(r);
      setMaestroId(r.maestroId);
      setFecha(r.fecha);
      setHora(r.hora);
    } catch {
      setReco(null);
      setMaestroId(null);
      setFecha(null);
      setHora(null);
    }
  };

  const elegirMaestro = (id) => { setMaestroId(id); setFecha(null); setHora(null); setMensaje(null); };
  const elegirDia = (f) => { setFecha(f); setHora(null); };

  const valor = (k, porDefecto) => form[k] ?? porDefecto ?? '';
  const datos = {
    direccion: valor('direccion', reclamo?.viviendaDireccion),
    unidad: valor('unidad', reclamo?.viviendaCodigo),
    telefono: valor('telefono', reclamo?.telefono),
    notas: valor('notas', reclamo?.descripcion?.slice(0, 200)),
  };
  const campo = (k) => ({ name: k, value: datos[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  const agendar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const v = await api.agendarVisita({
        maestroId, fecha, hora, ...datos, viviendaId: reclamo?.viviendaId, solicitudId: reclamo?.id,
      });
      const plazo = v.urgente ? '2 horas' : '24 horas';
      setMensaje(`Visita propuesta: ${diaLargo(v.fecha)} a las ${v.hora} con ${v.maestro}. El cliente tiene ${plazo} para aceptarla; si no, se libera la hora y se le ofrece la siguiente.`);
      setSolId('');
      setReco(null);
      setHora(null);
      setForm({});
      solicitudes.recargar();
      bloques.recargar();
      alAgendar?.();
    } catch (err) {
      setError(err.status === 409 ? 'Esa hora se acaba de ocupar. Elige otra.' : err.message);
      bloques.recargar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}

      <Tarjeta
        titulo="1. Reclamos por atender"
        accion={(
          <button
            type="button"
            className={`boton chico ${soloNuevas ? '' : 'secundario'}`}
            aria-pressed={soloNuevas}
            onClick={() => setSoloNuevas(!soloNuevas)}
          >
            Nuevas solicitudes{nuevas.length ? ` (${nuevas.length})` : ''}
          </button>
        )}
      >
        <p className="sutil">
          El orden lo define el triaje de Llavi: urgentes, moderados y leves.
          {sinVisita ? ` ${sinVisita} reclamo(s) no necesitan maestro: Llavi ya le explicó al propietario qué hacer.` : ''}
        </p>
        <Estado
          cargando={solicitudes.cargando}
          error={solicitudes.error}
          reintentar={solicitudes.recargar}
          vacio={visibles.length === 0 && (soloNuevas ? 'No hay solicitudes nuevas.' : 'No hay reclamos esperando visita.')}
        >
          {GRUPOS.map(([crit, titulo]) => {
            const lista = visibles.filter((s) => (s.criticidad || null) === crit);
            if (lista.length === 0) return null;
            return (
              <section key={titulo} className={`cola-grupo cola-${crit || 'sin'}`}>
                <h4>{titulo} <span className="sutil">({lista.length})</span></h4>
                <ul className="cola-reclamos">
                  {lista.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        className={`cola-item ${s.id === solId ? 'elegido' : ''}`}
                        aria-pressed={s.id === solId}
                        onClick={() => elegirReclamo(s)}
                      >
                        <span className="cola-cabeza">
                          <Criticidad valor={s.criticidad} />
                          {esNueva(s) && <span className="insignia-nueva">Nueva</span>}
                          <span className="mono sutil">{s.viviendaCodigo}</span>
                        </span>
                        <span className="cola-texto">{s.descripcion}</span>
                        {s.propuestaVisita?.desde && (
                          <span className="sutil">Llavi le propuso al cliente: {ventanaTexto(s.propuestaVisita)}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </Estado>
      </Tarjeta>

      {reclamo && (
        <Tarjeta titulo="2. Maestro">
          {reco && (
            <p className="recomendacion" role="status">
              <strong>Recomendado: {reco.maestro}</strong> ({reco.especialidad}), {diaLargo(reco.fecha)} a las {reco.hora}. {reco.motivo}
            </p>
          )}
          <Estado cargando={maestros.cargando} error={maestros.error} reintentar={maestros.recargar}>
            <div className="maestros-tarjetas">
              {(maestros.datos || []).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`maestro-tarjeta ${m.id === maestroId ? 'elegido' : ''}`}
                  aria-pressed={m.id === maestroId}
                  onClick={() => elegirMaestro(m.id)}
                >
                  <span className="maestro-avatar" aria-hidden="true">{primerNombre(m.nombre).charAt(0)}</span>
                  <span className="maestro-nombre">{m.nombre}</span>
                  <span className="sutil">{m.especialidad}</span>
                  <span className="sutil">{Number(m.proximas || 0)} visita(s) próximas</span>
                  {reco?.maestroId === m.id && <span className="insignia-reco">Recomendado</span>}
                </button>
              ))}
            </div>
          </Estado>
        </Tarjeta>
      )}

      {reclamo && maestroId && (
        <Tarjeta titulo={`3. Día y hora con ${primerNombre(maestro?.nombre || reco?.maestro || '')}`}>
          <Estado
            cargando={bloques.cargando}
            error={bloques.error}
            reintentar={bloques.recargar}
            vacio={dias.length === 0 && 'Este maestro no tiene horas libres en los próximos días. Elige otro maestro.'}
          >
            <div className="dias-fila" role="group" aria-label="Días con horas libres">
              {dias.map(([f, horas]) => (
                <button
                  key={f}
                  type="button"
                  className={`dia-boton ${f === fecha ? 'elegido' : ''}`}
                  aria-pressed={f === fecha}
                  onClick={() => elegirDia(f)}
                >
                  <span>{diaLargo(f)}</span>
                  <span className="sutil">{horas.size} libre(s)</span>
                </button>
              ))}
            </div>
            {fecha && (
              <div className="horas-fila" role="group" aria-label={`Horas del ${diaLargo(fecha)}`}>
                {HORAS.map((h) => {
                  const libre = libresDelDia.has(h);
                  return (
                    <button
                      key={h}
                      type="button"
                      disabled={!libre}
                      className={`bloque ${!libre ? 'ocupado' : ''} ${h === hora ? 'elegido' : ''}`}
                      aria-pressed={h === hora}
                      onClick={() => setHora(h)}
                    >
                      {h} {!libre && <span className="sutil">ocupada</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </Estado>
        </Tarjeta>
      )}

      {reclamo && maestroId && fecha && hora && (
        <Tarjeta titulo={`Proponer: ${diaLargo(fecha)} a las ${hora} con ${maestro?.nombre || reco?.maestro}`}>
          <form noValidate className="formulario" onSubmit={agendar}>
            <p className="sutil">Reclamo {reclamo.id} · {reclamo.descripcion}</p>
            <label>Dirección<input required placeholder="Calle y número, comuna" {...campo('direccion')} /></label>
            <label>Depto o número de casa<input required placeholder="Ej.: depto 504 o casa 12" {...campo('unidad')} /></label>
            <label>Teléfono del propietario<input required type="tel" placeholder="+56 9 ..." {...campo('telefono')} /></label>
            <label>Notas para el maestro (opcional)<input {...campo('notas')} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="acciones">
              <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : 'Proponer visita al cliente'}</button>
            </div>
          </form>
        </Tarjeta>
      )}
      {!(reclamo && maestroId && fecha && hora) && error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
