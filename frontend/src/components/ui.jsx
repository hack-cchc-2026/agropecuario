import { ETIQUETA_CATEGORIA, fechaCorta } from '../lib/garantia.js';

export function Pagina({ titulo, subtitulo, acciones, children }) {
  return (
    <section className="pagina">
      <header className="pagina-cabecera">
        <div>
          <h1>{titulo}</h1>
          {subtitulo && <p className="sutil">{subtitulo}</p>}
        </div>
        {acciones && <div className="acciones">{acciones}</div>}
      </header>
      {children}
    </section>
  );
}

export function Estado({ cargando, error, vacio, reintentar, children }) {
  if (cargando) return <p className="sutil" role="status">Cargando…</p>;
  if (error && /vivienda no encontrada/i.test(error)) {
    return (
      <div className="sin-vivienda">
        <img src="/llavi-cara.png" alt="" width="56" height="56" />
        <div>
          <strong>Tu inmobiliaria todavía no te asigna una vivienda</strong>
          <p className="sutil">Cuando lo haga, aquí verás tu garantía, el manual y las mantenciones. Si ya recibiste tu casa, pídele que la asocie a tu correo.</p>
        </div>
      </div>
    );
  }
  if (error) return (
    <div>
      <p className="error" role="alert">No se pudo cargar: {error}</p>
      {reintentar && <button type="button" className="boton secundario" onClick={reintentar}>Reintentar</button>}
    </div>
  );
  if (vacio) return <p className="sutil">{vacio}</p>;
  return children;
}

const TONO = {
  recibida: 'neutro', en_analisis: 'info', pendiente_aprobacion: 'aviso', asignada: 'info', agendada: 'info',
  cerrada: 'ok', rechazada: 'mal', pendiente: 'aviso', aprobada: 'ok', corregida: 'ok', automatica: 'info',
  en_ejecucion: 'info', info: 'info', advertencia: 'aviso', critica: 'mal',
};
const TEXTO = {
  en_analisis: 'en análisis', pendiente_aprobacion: 'espera aprobación', automatica: 'automática', en_ejecucion: 'en ejecución',
  critica: 'crítica',
  garantia_por_vencer: 'garantía por vencer', mantencion_proxima: 'mantención próxima', sensor_fuera_de_rango: 'sensor fuera de rango', consumo_agua: 'consumo de agua',
};

// Texto legible para un valor de enumeración (con tildes)
export const texto = (valor) => TEXTO[valor] || valor?.replaceAll('_', ' ');

export function Insignia({ valor }) {
  return <span className={`insignia insignia-${TONO[valor] || 'neutro'}`}>{texto(valor)}</span>;
}

export function Categoria({ valor }) {
  return <span className={`categoria cat-${valor}`}>{ETIQUETA_CATEGORIA[valor] || valor}</span>;
}

export function Confianza({ valor, umbral = 0.7 }) {
  const pct = Math.round(valor * 100);
  return (
    <span className={`confianza ${valor < umbral ? 'baja' : ''}`} title="Confianza del asistente">
      <span className="barra"><span style={{ width: `${pct}%` }} /></span>
      {pct}%
    </span>
  );
}

export function Tarjeta({ titulo, children, className = '', accion = null }) {
  return (
    <div className={`tarjeta ${className}`}>
      {titulo && accion ? <div className="tarjeta-cabeza"><h3>{titulo}</h3>{accion}</div> : titulo && <h3>{titulo}</h3>}
      {children}
    </div>
  );
}

export function Kpi({ etiqueta, valor, nota }) {
  return (
    <div className="kpi">
      <span className="kpi-valor">{valor}</span>
      <span className="kpi-etiqueta">{etiqueta}</span>
      {nota && <span className="sutil">{nota}</span>}
    </div>
  );
}

export function Responsable({ valor }) {
  if (!valor) return '—';
  if (valor.startsWith('subcontratista:')) return `Subcontratista (${valor.split(':')[1]})`;
  return valor.charAt(0).toUpperCase() + valor.slice(1);
}


export const ETIQUETA_CRITICIDAD = { urgente: 'Urgente', moderada: 'Moderada', leve: 'Leve' };
export const ETIQUETA_PRIORIDAD = { urgente: 'Urgente', alta: 'Alta', media: 'Media', baja: 'Baja' };
export const ORDEN_CRITICIDAD = { urgente: 0, moderada: 1, leve: 2 };
export const ORDEN_PRIORIDAD = { urgente: 0, alta: 1, media: 2, baja: 3 };

export function Criticidad({ valor }) {
  if (!valor) return <span className="sutil">—</span>;
  return (
    <span className={`criticidad crit-${valor}`}>
      <span className="criticidad-dot" aria-hidden="true" />
      {ETIQUETA_CRITICIDAD[valor] || valor}
    </span>
  );
}

export function Prioridad({ valor }) {
  if (!valor) return <span className="sutil">—</span>;
  return <span className={`prioridad prio-${valor}`}>{ETIQUETA_PRIORIDAD[valor] || valor}</span>;
}

export function GuiaManual({ guia, criticidad = 'moderada', titulo = 'Acciones seguras mientras llega el técnico' }) {
  if (!guia) return null;
  const clase = criticidad || (guia.requiereEmergencia ? 'urgente' : 'moderada');
  return (
    <div className={`guia-manual ${clase}`}>
      <div className="guia-manual-cabecera">
        <strong>{titulo}</strong>
        {guia.requiereEmergencia && <span className="insignia insignia-mal">Emergencia</span>}
        {!guia.requiereEmergencia && guia.puedeResolverSolo && <span className="insignia insignia-ok">Resoluble por ti</span>}
      </div>
      <p>{guia.resumen}</p>
      {guia.pasos?.length > 0 && (
        <ol>{guia.pasos.map((paso, i) => <li key={i}>{paso}</li>)}</ol>
      )}
      {guia.advertenciaSeguridad && <p className="guia-advertencia">Precaución: {guia.advertenciaSeguridad}</p>}
      {guia.requiereEmergencia && (
        <p className="guia-emergencia">Si el riesgo persiste, evacua y llama a Bomberos (132), SAMU (131) o conserjería de inmediato.</p>
      )}
    </div>
  );
}

export { fechaCorta };
