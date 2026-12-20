import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { garantiasVivienda } from '../../lib/garantia.js';
import { Estado, Pagina, fechaCorta } from '../../components/ui.jsx';

export default function Garantias() {
  const { datos, error, cargando } = useCarga(async () => {
    const [viviendas, config] = await Promise.all([api.viviendas(), api.configAgente()]);
    return { viviendas, config };
  });

  return (
    <Pagina
      titulo="Garantías"
      subtitulo="Estructura e instalaciones desde recepción DOM; terminaciones desde inscripción CBR. Sin fecha no se presume vencimiento."
    >
      <Estado cargando={cargando} error={error}>
        {datos && (
          <table className="tabla">
            <thead>
              <tr><th>Vivienda</th><th>Recepción</th><th>Terminaciones</th><th>Instalaciones</th><th>Estructura</th></tr>
            </thead>
            <tbody>
              {datos.viviendas.map((v) => {
                const g = Object.fromEntries(
                  garantiasVivienda(v, datos.config.plazosGarantiaAnios).map((x) => [x.tipo, x]),
                );
                return (
                  <tr key={v.id}>
                    <td>{v.proyectoNombre} · {v.codigo}</td>
                    <td>{fechaCorta(v.fechaRecepcion)}</td>
                    {['terminacion', 'instalacion', 'estructura'].map((t) => (
                      <td key={t} className={celda(g[t], datos.config.diasAvisoGarantia)}>
                        {g[t].conocida ? fechaCorta(g[t].vence) : 'Falta fecha de inicio'}
                        {g[t].conocida && <span className="sutil"> {g[t].vigente ? `(${g[t].diasRestantes} días)` : '(vencida)'}</span>}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Estado>
    </Pagina>
  );
}

function celda(g, diasAviso) {
  if (!g.conocida) return '';
  if (!g.vigente) return 'celda-mal';
  if (g.diasRestantes <= diasAviso) return 'celda-aviso';
  return '';
}
