import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { pasoVisita, visitasActivas } from '../../lib/flujoReclamo.js';
import { diaLargo } from '../../lib/formato.js';
import { useCarga } from '../../lib/useCarga.js';
import {
  Categoria, Criticidad, Estado, GuiaManual, Insignia, Pagina, Prioridad, fechaCorta,
} from '../../components/ui.jsx';

// Texto para el propietario según el estado de su solicitud
const EXPLICACION = {
  recibida: 'El reclamo está guardado. Postventa lo revisará si el asistente no puede hacerlo.',
  en_analisis: 'El asistente está revisando tu garantía y el manual…',
  pendiente_aprobacion: 'El equipo de postventa está revisando la propuesta del asistente.',
  asignada: 'Ya hay un responsable asignado. Postventa coordina la visita.',
  agendada: 'Revisa Mis visitas para ver la confirmación y el horario.',
  cerrada: 'Trabajo terminado.',
  rechazada: 'No está cubierta por la garantía. Revisa el motivo en el detalle o contacta a postventa.',
};

function Resumen({ r }) {
  return (
    <div className="resumen-decision">
      <div className="fila-espaciada">
        <Categoria valor={r.categoria} />
        <span>
          {r.cubierta
            ? `Cubierta por garantía${r.venceGarantia ? ` hasta el ${fechaCorta(r.venceGarantia)}` : ''}`
            : 'No cubierta por garantía'}
        </span>
      </div>
      <p className="sutil">{r.motivo}</p>
      {r.cita && (
        <p className="sutil">
          Manual del propietario, pág. {r.cita.pagina}: «{r.cita.texto}»
        </p>
      )}
    </div>
  );
}

export default function MisSolicitudes() {
  const [params] = useSearchParams();
  const reclamo = params.get('solicitudId');
  const { datos, error, cargando, recargar } = useCarga(() => api.solicitudes(), [], 3000);
  const visitas = useCarga(() => api.visitas(), [], 3000);
  const porReclamo = visitasActivas(visitas.datos || []);

  return (
    <Pagina titulo="Mis solicitudes">
      <Estado cargando={cargando} error={error} reintentar={recargar} vacio={datos?.length === 0 && 'Aún no has reportado problemas.'}>
        <div className="pila">
          {datos?.filter((s) => !reclamo || s.id === reclamo).map((s) => {
            const criticidad = s.criticidad || s.resumen?.criticidad;
            const prioridad = s.prioridad || s.resumen?.prioridad;
            const guiaManual = s.guiaManual || s.resumen?.guiaManual;
            const visita = porReclamo.get(s.id);
            const paso = visita && pasoVisita(visita);
            const coberturaPendiente = s.estado === 'pendiente_aprobacion' || s.estadoDecision === 'pendiente';
            return (
              <article key={s.id} className={`tarjeta ${criticidad ? `fila-${criticidad}` : ''}`}>
                <div className="fila-espaciada">
                  <span className="sutil">Reclamo <span className="mono">{s.id}</span> · {fechaCorta(s.creadaEn)}</span>
                  <div className="acciones">
                    {criticidad && <Criticidad valor={criticidad} />}
                    {prioridad && <Prioridad valor={prioridad} />}
                    {!visita && <Insignia valor={s.estado} />}
                  </div>
                </div>
                <p>{s.descripcion}</p>
                <div className="seguimiento-reclamo" role="status">
                  {s.ordenId && <strong>Orden creada · <span className="mono">{s.ordenId}</span></strong>}
                  {paso ? (
                    <p><strong>{paso.estado}</strong> · {diaLargo(visita.fecha)} a las {visita.hora}. {paso.siguiente} <Link to="/agendar">Ver mis visitas</Link></p>
                  ) : <p>{EXPLICACION[s.estado]}</p>}
                  {coberturaPendiente && (paso || s.estado !== 'pendiente_aprobacion') && (
                    <p><strong>Cobertura en revisión.</strong> {EXPLICACION.pendiente_aprobacion}</p>
                  )}
                </div>
                {s.resumen && <Resumen r={s.resumen} />}
                <GuiaManual guia={guiaManual} criticidad={criticidad} titulo="Guía del manual para tu vivienda" />
              </article>
            );
          })}
        </div>
        {reclamo && <p><Link to="/mis-solicitudes">Ver todos mis reclamos</Link></p>}
      </Estado>
    </Pagina>
  );
}