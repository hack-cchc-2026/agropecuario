import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import {
  Categoria, Criticidad, GuiaManual, Insignia, Prioridad, Responsable, fechaCorta,
} from './ui.jsx';

// Hoja lateral con la evidencia de un reclamo: foto del reporte, decisión del
// agente con su cita, guía manual y la orden con su cierre.
export default function DetalleReclamo({ id, onCerrar }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const dialogo = useRef(null);
  const cerrar = useRef(null);

  useEffect(() => {
    setS(null);
    setError('');
    api.solicitud(id).then(setS).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    const panel = dialogo.current;
    const origen = document.activeElement;
    panel.showModal();
    cerrar.current.focus();
    return () => {
      panel.close();
      if (origen?.isConnected) origen.focus();
    };
  }, []);

  const r = s?.resumen;
  const o = s?.orden;
  const criticidad = s?.criticidad || r?.criticidad;
  const prioridad = s?.prioridad || r?.prioridad;
  const guiaManual = s?.guiaManual || r?.guiaManual;

  return (
    <dialog ref={dialogo} className="hoja-fondo" aria-label={`Reclamo ${id}`} onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <aside className="hoja">
        <header className="hoja-cabecera">
          <div>
            <span className="mono sutil">{id}</span>
            <h2>{s ? s.viviendaCodigo : 'Cargando…'}</h2>
          </div>
          <button ref={cerrar} className="agente-cerrar" onClick={onCerrar} aria-label="Cerrar">×</button>
        </header>

        {error && <p className="error" role="alert">{error}</p>}
        {s && (
          <div className="hoja-cuerpo">
            <section>
              <div className="fila-meta">
                <Insignia valor={s.estado} />
                {criticidad && <Criticidad valor={criticidad} />}
                {prioridad && <Prioridad valor={prioridad} />}
                <span className="sutil">Reportado el {fechaCorta(s.creadaEn)}{s.proyectoNombre ? ` · ${s.proyectoNombre}` : ''}</span>
              </div>
              <p>{s.descripcion}</p>
              {s.disponibilidad && <p className="sutil">Disponibilidad: {s.disponibilidad}</p>}
            </section>

            <section>
              <h3>Evidencia del reporte</h3>
              {s.fotoUrl
                ? <a href={s.fotoUrl} target="_blank" rel="noreferrer"><img className="evidencia" src={s.fotoUrl} alt="Foto enviada por el propietario" /></a>
                : <p className="sutil">{s.fotoKey ? 'La foto no está disponible en este entorno.' : 'El reporte llegó sin foto.'}</p>}
            </section>

            <section>
              <h3>Decisión del asistente</h3>
              {!s.decisionId && <p className="sutil">Todavía sin decisión.</p>}
              {s.decisionId && !r && (
                <p className="sutil">
                  {s.estadoDecision === 'pendiente' ? 'Espera aprobación en la bandeja.' : 'Decisión rechazada.'}
                  {s.categoria && <> Propuesta: <Categoria valor={s.categoria} />, <Responsable valor={s.responsable} />.</>}
                </p>
              )}
              {r && (
                <dl className="datos">
                  <dt>Categoría</dt><dd><Categoria valor={r.categoria} /></dd>
                  {criticidad && <><dt>Criticidad</dt><dd><Criticidad valor={criticidad} /></dd></>}
                  {prioridad && <><dt>Prioridad</dt><dd><Prioridad valor={prioridad} /></dd></>}
                  <dt>Garantía</dt><dd>{r.cubierta ? `Cubierta hasta el ${fechaCorta(r.venceGarantia)}` : 'No cubierta'}</dd>
                  <dt>Responsable</dt><dd><Responsable valor={s.responsable} /></dd>
                  {r.fechaPropuesta && <><dt>Fecha orientativa</dt><dd>{fechaCorta(r.fechaPropuesta)} (no es una reserva)</dd></>}
                  <dt>Motivo</dt><dd>{r.motivo}</dd>
                  {r.cita && <><dt>Cita</dt><dd className="cita">Manual del propietario, pág. {r.cita.pagina}: «{r.cita.texto}»</dd></>}
                </dl>
              )}
              <GuiaManual guia={guiaManual} criticidad={criticidad} titulo="Guía manual entregada al cliente" />
            </section>

            {o && (
              <section>
                <h3>Orden de trabajo</h3>
                <dl className="datos">
                  <dt>Orden</dt><dd className="mono">{o.id}</dd>
                  <dt>Estado</dt><dd><Insignia valor={o.estado} /></dd>
                  <dt>Responsable</dt><dd><Responsable valor={o.responsable} /></dd>
                  <dt>Visita</dt><dd>{fechaCorta(o.fechaVisita || o.fechaPropuesta)}</dd>
                  {o.diagnostico && <><dt>Diagnóstico</dt><dd>{o.diagnostico}</dd></>}
                  {o.observaciones && <><dt>Cierre</dt><dd>{o.observaciones}</dd></>}
                </dl>
                {o.fotoCierreUrl && <img className="evidencia" src={o.fotoCierreUrl} alt="Foto de cierre de la orden" />}
              </section>
            )}
          </div>
        )}
      </aside>
    </dialog>
  );
}