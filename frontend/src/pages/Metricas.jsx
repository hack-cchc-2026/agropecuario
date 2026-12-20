import { api } from '../api/client.js';
import { useCarga } from '../lib/useCarga.js';
import { Estado, Kpi, Pagina, Tarjeta } from '../components/ui.jsx';
import { pesos } from '../lib/formato.js';

// KPIs según el rol: la inmobiliaria ve todo; el cliente, sus propiedades.
// Son los mismos números que entrega la herramienta ver_kpis del asistente.
export default function Metricas() {
  const { datos: k, error, cargando } = useCarga(() => api.kpis(), [], 30000);

  return (
    <Pagina titulo="Métricas" subtitulo={k ? `Alcance: ${k.alcance}` : ''}>
      <Estado cargando={cargando} error={error}>
        {k && (k.alcance === 'inmobiliaria' ? <Inmobiliaria k={k} /> : <Cliente k={k} />)}
      </Estado>
    </Pagina>
  );
}

const n = (v) => (v == null ? '—' : Number(v).toLocaleString('es-CL'));

function Inmobiliaria({ k }) {
  const r = k.reclamos || {};
  const d = k.decisiones || {};
  const v = k.visitas || {};
  const c = k.cobros || {};
  const base = (d.automaticas || 0) + (d.pendientesRevision || 0);
  const automatizacion = base > 0 ? Math.round((100 * d.automaticas) / base) : null;
  return (
    <>
      <div className="kpis">
        <Kpi etiqueta="Reclamos abiertos" valor={n(r.abiertos)} nota={`${n(r.urgentesAbiertos)} urgentes`} />
        <Kpi etiqueta="Decisiones automáticas" valor={automatizacion == null ? '—' : `${automatizacion}%`} nota={`${n(d.pendientesRevision)} esperan revisión; no equivale a reparaciones terminadas`} />
        <Kpi etiqueta="Tiempo medio de cierre" valor={k.tiempoCierreDias?.promedio == null ? '—' : `${k.tiempoCierreDias.promedio} días`} />
        <Kpi etiqueta="Confianza media del asistente" valor={d.confianzaPromedio == null ? '—' : `${Math.round(d.confianzaPromedio * 100)}%`} />
      </div>
      <div className="kpis">
        <Kpi etiqueta="Visitas por confirmar" valor={n(v.propuestasPorConfirmar)} nota={`${n(v.agendadas)} agendadas`} />
        <Kpi etiqueta="Visitas realizadas" valor={n(v.realizadas)} nota={`${n(v.confirmadasPorCliente)} confirmadas por el cliente`} />
        <Kpi etiqueta="Cobros atrasados" valor={n(c.atrasados)} nota={pesos(c.montoAtrasado)} />
        <Kpi etiqueta="Recaudado este mes" valor={pesos(c.recaudadoMes)} nota={`${n(c.pendientes)} pendientes`} />
      </div>
      <Tarjeta titulo="Ocupación de maestros">
        <table className="tabla">
          <thead><tr><th>Maestro</th><th>Especialidad</th><th>Próximos 7 días</th><th>Realizadas</th></tr></thead>
          <tbody>
            {(k.ocupacionMaestros || []).map((m) => (
              <tr key={m.nombre}>
                <td>{m.nombre}</td>
                <td className="sutil">{m.especialidad}</td>
                <td>{n(m.visitasProximos7Dias)} de 20 bloques</td>
                <td>{n(m.realizadas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>
      <Tarjeta titulo="Costos de postventa">
        <p>
          Estimado por el asistente: <strong>{pesos(d.costoEstimadoTotal)}</strong> · Real: <strong>{pesos(d.costoRealTotal)}</strong> ·
          Alertas críticas: <strong>{n(k.alertasCriticas?.total)}</strong>
        </p>
      </Tarjeta>
    </>
  );
}

function Cliente({ k }) {
  return (
    <div className="kpis">
      <Kpi etiqueta="Propiedades" valor={n(k.propiedades)} />
      <Kpi etiqueta="Reclamos abiertos" valor={n(k.reclamos?.abiertos)} nota={`${n(k.reclamos?.cerrados)} cerrados`} />
      <Kpi etiqueta="Próximas visitas" valor={n(k.visitas?.proximas)} nota={`${n(k.visitas?.realizadas)} realizadas`} />
      <Kpi etiqueta="Cobros atrasados" valor={n(k.cobros?.atrasados)} nota={`${pesos(k.cobros?.porPagar)} por pagar`} />
      <Kpi etiqueta="Arriendos cobrados" valor={pesos(k.cobros?.arriendosCobrados)} />
    </div>
  );
}
