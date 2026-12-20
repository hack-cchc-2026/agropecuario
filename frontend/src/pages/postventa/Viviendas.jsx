import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { garantiasVivienda, ETIQUETA_CATEGORIA } from '../../lib/garantia.js';
import { useState } from 'react';
import { Estado, Pagina, Tarjeta, fechaCorta } from '../../components/ui.jsx';

export default function Viviendas() {
  const { datos, error, cargando, recargar } = useCarga(() => api.viviendas());

  const porProyecto = (datos || []).reduce((acc, v) => {
    (acc[v.proyectoNombre] ||= []).push(v);
    return acc;
  }, {});

  return (
    <Pagina titulo="Proyectos y viviendas" subtitulo="Ficha de cada vivienda: recepción, ocupantes y equipos.">
      <Estado cargando={cargando} error={error}>
        {Object.entries(porProyecto).map(([proyecto, viviendas]) => (
          <Tarjeta key={proyecto} titulo={proyecto}>
            <table className="tabla">
              <thead>
                <tr><th>Unidad</th><th>Recepción</th><th>Propietario</th><th>Arrendatario</th><th>Equipos</th><th>Garantías vigentes</th></tr>
              </thead>
              <tbody>
                {viviendas.map((v) => (
                  <tr key={v.id}>
                    <td>{v.codigo}</td>
                    <td>{fechaCorta(v.fechaRecepcion)}</td>
                    <td>{v.propietario}</td>
                    <td>{v.arrendatario || '—'}</td>
                    <td>{v.equipos?.map((e) => e.tipo).join(', ') || '—'}</td>
                    <td>{garantiasVivienda(v).filter((g) => g.vigente).map((g) => ETIQUETA_CATEGORIA[g.tipo].toLowerCase()).join(', ') || 'Sin plazos vigentes conocidos'}<FechaInscripcion vivienda={v} onCambio={recargar} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>
        ))}
      </Estado>
    </Pagina>
  );
}

function FechaInscripcion({ vivienda, onCambio }) {
  const [fecha, setFecha] = useState(vivienda.fechaInscripcion || vivienda.ficha?.fechaInscripcion || '');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return <details className="detalle-ayuda"><summary>Inscripción CBR: {fechaCorta(vivienda.fechaInscripcion || vivienda.ficha?.fechaInscripcion)}</summary><form className="formulario" onSubmit={async (e) => {
    e.preventDefault(); setError(''); setOcupado(true);
    try { await api.fechasVivienda(vivienda.id, { fechaInscripcion: fecha }); onCambio(); } catch (err) { setError(err.message); }
    finally { setOcupado(false); }
  }}><label>Fecha del documento CBR<input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></label><p className="sutil">Usa la inscripción a nombre del comprador, no la entrega de llaves.</p>{error && <p role="alert" className="error">{error}</p>}<button className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar fecha'}</button></form></details>;
}
