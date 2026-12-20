import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { pasoVisita, visitasActivas } from '../../lib/flujoReclamo.js';
import { diaLargo } from '../../lib/formato.js';
import { useCarga } from '../../lib/useCarga.js';
import { Categoria, Estado, Insignia, Pagina, Tarjeta, fechaCorta } from '../../components/ui.jsx';

export default function Ordenes() {
  const { datos, error, cargando, recargar } = useCarga(() => api.ordenes(), [], 5000);
  const visitas = useCarga(() => api.visitas(), [], 5000);
  const porReclamo = visitasActivas(visitas.datos || []);
  const abiertas = (datos || []).filter((o) => o.estado !== 'cerrada');

  return (
    <Pagina titulo="Órdenes de trabajo" subtitulo="Consulta el diagnóstico y sigue la visita en la agenda.">
      <Estado cargando={cargando} error={error} reintentar={recargar} vacio={abiertas.length === 0 && 'No tienes órdenes abiertas.'}>
        <div className="pila">
          {abiertas.map((o) => <TarjetaOrden key={o.id} o={o} visita={porReclamo.get(o.solicitudId)} visitasListas={Boolean(visitas.datos) && !visitas.error} />)}
        </div>
      </Estado>
    </Pagina>
  );
}

function TarjetaOrden({ o, visita, visitasListas }) {
  const paso = visita && pasoVisita(visita);

  return (
    <Tarjeta>
      <div className="fila-espaciada">
        <strong>{o.viviendaCodigo}</strong>
        <span><Categoria valor={o.categoria} /> <Insignia valor={o.estado} /></span>
      </div>
      <p className="mono sutil">Reclamo {o.solicitudId} · Orden {o.id}</p>
      <p>{o.descripcion}</p>
      <p className="motivo">Diagnóstico: {o.diagnostico}</p>
      <div className="seguimiento-reclamo">
        <strong>Orden creada</strong>
        {paso ? (
          <p><strong>{paso.estado}</strong> · {diaLargo(visita.fecha)} a las {visita.hora}. {paso.siguiente}</p>
        ) : visitasListas ? <p>Postventa debe coordinar la visita.</p> : <p>Consulta el estado de la visita en Agenda.</p>}
        {!paso && o.fechaPropuesta && <p className="sutil">Fecha orientativa de Llavi: {fechaCorta(o.fechaPropuesta)}. No es una reserva.</p>}
      </div>
      <div className="acciones">
        <Link className="boton" to={visita ? `/agenda?solicitudId=${encodeURIComponent(o.solicitudId)}` : `/agendar?solicitudId=${encodeURIComponent(o.solicitudId)}`}>
          {visita ? 'Ver en agenda' : 'Ir a agenda'}
        </Link>
      </div>
    </Tarjeta>
  );
}
