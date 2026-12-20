import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, fechaCorta } from '../../components/ui.jsx';

export default function Agenda() {
  const { datos, error, cargando } = useCarga(() => api.ordenes({ estado: 'agendada' }));
  const ordenadas = [...(datos || [])].sort((a, b) => (a.fechaVisita || '').localeCompare(b.fechaVisita || ''));

  return (
    <Pagina titulo="Órdenes con fecha" subtitulo="Órdenes con visita agendada. Revisa en Agenda de visitas si el residente ya aceptó el bloque.">
      <Estado cargando={cargando} error={error} vacio={ordenadas.length === 0 && 'No hay visitas agendadas.'}>
        <ul className="calendario">
          {ordenadas.map((o) => (
            <li key={o.id}>
              <span className="fecha">{fechaCorta(o.fechaVisita)}</span>
              <span>
                <strong>{o.viviendaCodigo}</strong> · {o.descripcion}
                <br />
                <span className="sutil">{o.diagnostico}</span>
              </span>
              <span />
            </li>
          ))}
        </ul>
      </Estado>
    </Pagina>
  );
}
