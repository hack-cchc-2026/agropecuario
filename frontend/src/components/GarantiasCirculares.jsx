import { garantiasVivienda, fechaCorta } from '../lib/garantia.js';
import { api } from '../api/client.js';
import { useCarga } from '../lib/useCarga.js';

const TIPOS = {
  estructura: { titulo: 'Estructura de tu casa', ejemplos: 'Cimientos, muros que sostienen la casa, vigas y pilares.' },
  instalacion: { titulo: 'Construcción e instalaciones', ejemplos: 'Ventanas, techumbre y redes de agua, gas o electricidad.' },
  terminacion: { titulo: 'Terminaciones', ejemplos: 'Pintura, pisos, cerámicos, puertas y muebles empotrados.' },
};

export default function GarantiasCirculares({ vivienda }) {
  const { datos, error, recargar } = useCarga(() => api.garantias(vivienda.id), [vivienda.id]);
  const plazos = datos && Object.fromEntries(datos.map((g) => [g.tipo, g.anios]));
  const garantias = datos ? garantiasVivienda(vivienda, plazos).sort((a, b) => b.anios - a.anios) : [];
  return (
    <section aria-label="Tiempo que queda de garantía">
      <h2>Las garantías de tu casa</h2>
      <p className="sutil">El color del círculo muestra cuánto tiempo queda. Son plazos distintos según el problema.</p>
      {!datos && <p role="status">{error ? <>No pudimos cargar los plazos. <button className="boton secundario" onClick={recargar}>Reintentar</button></> : 'Cargando los plazos de tu vivienda…'}</p>}
      {datos && (plazos.estructura !== 10 || plazos.instalacion !== 5 || plazos.terminacion !== 3) && <p className="sutil">Administración personalizó estos plazos para la demo. Los plazos legales de referencia son 10, 5 y 3 años.</p>}
      {vivienda.fuente && <p className="sutil">{vivienda.fuente === 'demo' ? 'Fechas de ejemplo para la demostración.' : 'Cálculo referencial con las fechas registradas. Confirma los documentos DOM y CBR con tu inmobiliaria.'}</p>}
      <div className="garantias-circulares">
        {garantias.map((g) => (
          <article key={g.tipo} className={`garantia-card ${!g.conocida ? 'sin-fecha' : !g.vigente ? 'vencida' : ''}`}>
            <h3>{g.anios} años</h3>
            <strong>{TIPOS[g.tipo].titulo}</strong>
            <div className="garantia-anillo" role="img" aria-label={g.conocida ? `${g.porcentajeRestante}% del plazo restante` : 'Plazo restante sin calcular: falta la fecha'}>
              <svg viewBox="0 0 120 120" aria-hidden="true"><circle className="pista" cx="60" cy="60" r="50" /><circle className="avance" cx="60" cy="60" r="50" pathLength="100" strokeDasharray={`${g.porcentajeRestante || 0} 100`} /></svg>
              <span><strong>{g.conocida ? `${g.porcentajeRestante}%` : '—'}</strong><small>{g.conocida ? 'del plazo queda' : 'Falta la fecha'}</small></span>
            </div>
            <p><strong>{!g.conocida ? 'Necesitamos una fecha' : g.vigente ? `Quedan ${g.diasRestantes.toLocaleString('es-CL')} días` : 'Este plazo ya venció'}</strong></p>
            <p className="sutil">{TIPOS[g.tipo].ejemplos}</p>
            <p className="sutil">Desde la {g.base}{g.inicio ? `: ${fechaCorta(g.inicio)}` : '.'}</p>
            {g.vence ? <p className="sutil">Hasta el {fechaCorta(g.vence)}</p> : <p className="sutil">Pide a tu inmobiliaria registrar este dato. No usamos la fecha de entrega como reemplazo.</p>}
          </article>
        ))}
      </div>
      <p className="sutil">Plazos legales orientativos para viviendas nuevas. La cobertura de cada falla debe revisarse; no incluye automáticamente desgaste o mal uso. <a href="https://www.bcn.cl/leychile/navegar?idNorma=13560" target="_blank" rel="noreferrer">Ver artículo 18 de la LGUC</a>.</p>
    </section>
  );
}
