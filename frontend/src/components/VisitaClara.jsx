import { diaLargo } from '../lib/formato.js';
import { pasoVisita } from '../lib/flujoReclamo.js';

export default function VisitaClara({ visita: v }) {
  const pasada = new Date(`${v.fecha}T${v.hora}`) <= new Date();
  const confirmada = v.estado === 'agendada' && v.confirmacionCliente === 'confirmada';
  return (
    <section className="visita-clara" aria-label="Resumen de tu visita">
      <span className="visita-etiqueta">{pasoVisita(v).estado}</span>
      <h2>{pasada ? 'La hora de esta visita ya pasó' : confirmada ? 'Un maestro irá a tu casa' : 'Tenemos una hora para tu visita'}</h2>
      <dl className="visita-datos">
        <div><dt>Cuándo</dt><dd>{diaLargo(v.fecha)} a las {v.hora}</dd></div>
        <div><dt>Quién va</dt><dd>{v.maestro || 'Maestro por asignar'}</dd></div>
        <div><dt>Para qué</dt><dd>{v.descripcion || v.notas || 'Revisar el problema que reportaste'}</dd></div>
        <div><dt>Dónde</dt><dd>{[v.direccion, v.unidad || v.viviendaCodigo].filter(Boolean).join(' · ') || 'Tu vivienda'}</dd></div>
      </dl>
      <p>{pasada ? 'El equipo de ayuda debe registrar si el maestro fue o buscar otra hora. Esto no significa que el problema esté resuelto.'
        : v.confirmacionCliente === 'rechazada' ? 'Pediste otra hora. Espera una nueva propuesta del equipo de ayuda.'
        : confirmada ? 'Ya confirmaste. Procura que haya alguien en casa para recibirlo.'
          : v.estado === 'propuesta' ? 'Esta hora es una propuesta. Puedes aceptarla o pedir otra.'
            : 'Falta que nos digas si puedes recibirlo a esta hora.'}</p>
    </section>
  );
}
