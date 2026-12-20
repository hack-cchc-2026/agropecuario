import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Kpi, Pagina } from '../../components/ui.jsx';

export default function Desempeno() {
  const { datos, error, cargando } = useCarga(async () => {
    const [ordenes, proveedores] = await Promise.all([api.ordenes(), api.proveedores()]);
    return { ordenes: ordenes.filter((o) => o.responsable === 'constructora'), constructora: proveedores.find((p) => p.tipo === 'constructora') };
  });

  return (
    <Pagina titulo="Desempeño de la constructora" subtitulo="Órdenes a cargo de la constructora, sus plazos de cierre y los trabajos que requirieron otra revisión.">
      <Estado cargando={cargando} error={error}>
        {datos && (
          <div className="kpis">
            <Kpi etiqueta="Órdenes abiertas" valor={datos.ordenes.filter((o) => o.estado !== 'cerrada').length} />
            <Kpi etiqueta="Órdenes cerradas" valor={datos.ordenes.filter((o) => o.estado === 'cerrada').length} />
            <Kpi etiqueta="Días promedio de cierre" valor={datos.constructora?.diasPromedioCierre ?? '—'} />
            <Kpi etiqueta="Reaperturas" valor={datos.constructora?.reaperturas ?? '—'} nota="trabajos que volvieron a fallar" />
          </div>
        )}
      </Estado>
    </Pagina>
  );
}
