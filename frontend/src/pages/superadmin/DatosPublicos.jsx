import { useState } from 'react';
import { api } from '../../api/client.js';
import { config } from '../../config.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Kpi, Pagina, Tarjeta } from '../../components/ui.jsx';
import { pesos } from '../../lib/formato.js';

const NOMBRE = {
  feriados: 'Feriados de Chile (api.boostr.cl)',
  uf: 'UF diaria (mindicador.cl, Banco Central)',
  permisos_coquimbo: 'Permisos de edificación, Coquimbo (datos.gob.cl, PDDL)',
  mercadopublico: 'Licitaciones de mantención (Mercado Público / ChileCompra)',
};

// Fuentes públicas que alimentan la plataforma. Se guarda una copia en la base
// para seguir funcionando si una API del gobierno no responde.
export default function DatosPublicos() {
  const { usuario } = useAuth();
  const { datos, error, cargando, recargar } = useCarga(() => api.fuentesDatos(), []);
  const [estado, setEstado] = useState(null);

  const importar = async () => {
    setEstado('Importando…');
    try {
      const r = await api.importarDatos();
      setEstado(config.apiMode === 'mock' ? 'Demo local: no se importaron datos externos.' : `Listo: ${Object.entries(r).map(([k, v]) => `${k} ${v.registros ?? v.error ?? ''}`).join(' · ')}`);
      recargar();
    } catch (e) {
      setEstado(e.message);
    }
  };

  return (
    <Pagina
      titulo="Datos públicos"
      subtitulo={config.apiMode === 'mock' ? 'Demo local sin conexión a fuentes externas: UF ficticia y sin feriados ni permisos importados.' : 'Feriados, UF y permisos de edificación reales. Las personas de la demostración son ficticias; no se guardan nombres de los permisos.'}
      acciones={usuario.rol === 'superadmin' && <button className="boton" onClick={importar}>Volver a importar</button>}
    >
      {estado && <p className="sutil" role="status">{estado}</p>}
      <Estado cargando={cargando} error={error}>
        {datos && (
          <>
            <div className="kpis">
              <Kpi etiqueta={datos.uf?.simulada ? 'UF de ejemplo (no vigente)' : 'UF hoy'} valor={pesos(datos.uf?.valor)} nota={datos.uf?.fecha} />
              <Kpi etiqueta="Viviendas desde permisos" valor={datos.propiedadesPublicas?.total ?? '—'} />
              <Kpi etiqueta="Mercado Público" valor={datos.mercadoPublico} nota="requiere ticket gratuito" />
            </div>
            <Tarjeta titulo="Fuentes">
              <table className="tabla">
                <thead><tr><th>Fuente</th><th>Registros</th><th>Actualizado</th></tr></thead>
                <tbody>
                  {(datos.fuentes || []).map((f) => (
                    <tr key={f.fuente}>
                      <td>{NOMBRE[f.fuente] || f.fuente}<br /><a className="sutil" href={f.url} target="_blank" rel="noreferrer">{f.url}</a></td>
                      <td>{f.registros}</td>
                      <td>{f.obtenidoEn?.slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tarjeta>
            <Tarjeta titulo="Próximos feriados (la agenda no ofrece bloques esos días)">
              <ul className="lista-simple">
                {(datos.proximosFeriados || []).map((f) => (
                  <li key={f.fecha}>{f.fecha} · {f.nombre}{f.irrenunciable ? ' (irrenunciable)' : ''}</li>
                ))}
              </ul>
            </Tarjeta>
            {(datos.licitaciones || []).length > 0 && (
              <Tarjeta titulo="Licitaciones públicas de mantención">
                <ul className="lista-simple">
                  {datos.licitaciones.slice(0, 15).map((l) => <li key={l.codigo}>{l.codigo} · {l.nombre} <span className="sutil">cierra {l.cierre?.slice(0, 10)}</span></li>)}
                </ul>
              </Tarjeta>
            )}
          </>
        )}
      </Estado>
    </Pagina>
  );
}
