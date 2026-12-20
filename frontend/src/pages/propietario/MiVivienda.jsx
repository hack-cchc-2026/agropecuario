import { Fragment } from 'react';
import GarantiasCirculares from '../../components/GarantiasCirculares.jsx';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Insignia, Pagina, Tarjeta, fechaCorta } from '../../components/ui.jsx';

export default function MiVivienda() {
  const { usuario } = useAuth();
  const id = usuario.viviendaId;
  const { datos, error, cargando } = useCarga(async () => {
    const [vivienda, alertas] = await Promise.all([api.vivienda(id), api.alertas({ viviendaId: id })]);
    return { vivienda, alertas };
  }, [id]);

  return (
    <Pagina
      titulo="Mi vivienda"
      acciones={<Link className="boton" to="/reportar">Reportar un problema</Link>}
    >
      <Estado cargando={cargando} error={error}>
        {datos && (
          <>
            <Tarjeta titulo={`${datos.vivienda.proyectoNombre} · ${datos.vivienda.codigo}`}>
              <p>{datos.vivienda.direccion}</p>
              <p className="sutil">Recepción definitiva: {fechaCorta(datos.vivienda.fechaRecepcion)}</p>
            </Tarjeta>
            <GarantiasCirculares vivienda={datos.vivienda} />
            {datos.alertas.length > 0 && (
              <Tarjeta titulo="Avisos para ti">
                <ul className="lista">
                  {datos.alertas.map((a) => (
                    <li key={a.id}><Insignia valor={a.severidad} /> {a.mensaje}</li>
                  ))}
                </ul>
              </Tarjeta>
            )}
            {datos.vivienda.ficha && (
              <Tarjeta titulo="Ficha técnica (según planos)">
                <p className="sutil">El asistente usa esta ficha y el manual para saber si un problema es de garantía o de mantención.</p>
                <dl className="datos">
                  {Object.entries(datos.vivienda.ficha).filter(([k]) => k !== 'planos').map(([k, v]) => (
                    <Fragment key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd>{String(v)}</dd></Fragment>
                  ))}
                </dl>
                {datos.vivienda.ficha.planos?.length > 0 && (
                  <p className="sutil">Planos entregados: {datos.vivienda.ficha.planos.join(' · ')}</p>
                )}
              </Tarjeta>
            )}
            <Tarjeta titulo="Equipos de tu vivienda">
              <ul className="lista">
                {datos.vivienda.equipos?.map((e) => (
                  <li key={e.tipo}>
                    <strong>{e.tipo}</strong> {e.marca} · instalado {fechaCorta(e.instaladoEn)} · mantención cada {e.mantencionCadaMeses} meses
                  </li>
                ))}
              </ul>
            </Tarjeta>
          </>
        )}
      </Estado>
    </Pagina>
  );
}
