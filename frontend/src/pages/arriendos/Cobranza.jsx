import { useState } from 'react';
import { api } from '../../api/client.js';
import { config } from '../../config.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, TEXTO_COBRO, TIPO_COBRO, TONO_COBRO, periodo, pesos } from '../../lib/formato.js';

// Postventa / administración: todos los cobros, recordatorios automáticos y generación del mes.
export default function Cobranza() {
  const [estado, setEstado] = useState('');
  const { datos, error, cargando, recargar } = useCarga(() => api.cobros({ estado: estado || undefined }), [estado]);
  const [mensaje, setMensaje] = useState(null);

  const correr = async (fn, texto) => {
    setMensaje(null);
    try {
      const r = await fn();
      setMensaje(texto(r));
      recargar();
    } catch (e) {
      setMensaje(e.message);
    }
  };

  const lista = datos || [];
  return (
    <Pagina
      titulo="Arriendos y cobros"
      subtitulo={config.apiMode === 'mock' ? 'Demo local: cobros y recordatorios simulados. No se envían correos ni WhatsApp y la UF es ficticia.' : 'Los recordatorios salen solos 3 días antes del vencimiento y cuando un cobro se atrasa (correo y WhatsApp al arrendatario).'}
      acciones={
        <>
          <button className="boton secundario" onClick={() => correr(api.generarMes, (r) => `Cobros del mes generados: ${r.creados}`)}>Generar cobros del mes</button>
          <button className="boton" onClick={() => correr(api.recordatorios, (r) => config.apiMode === 'mock' ? `Recordatorios simulados: ${r.simulados}. No se enviaron avisos.` : `Recordatorios enviados: ${r.enviados}`)}>{config.apiMode === 'mock' ? 'Simular recordatorios' : 'Enviar recordatorios ahora'}</button>
        </>
      }
    >
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      <div className="filtros">
        {[['', 'Todos'], ['atrasado', 'Atrasados'], ['pendiente', 'Pendientes'], ['pagado', 'Pagados']].map(([k, t]) => (
          <button key={k} className={`boton chico ${estado === k ? '' : 'secundario'}`} aria-pressed={estado === k} onClick={() => setEstado(k)}>{t}</button>
        ))}
      </div>
      <Tarjeta>
        <Estado cargando={cargando} error={error} vacio={lista.length === 0 && 'Sin cobros en esta vista.'}>
          <table className="tabla">
            <thead><tr><th>Vivienda</th><th>Concepto</th><th>Período</th><th>Vence</th><th>Monto</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.slice(0, 200).map((c) => (
                <tr key={c.id}>
                  <td>{c.viviendaCodigo}</td>
                  <td>{TIPO_COBRO[c.tipo]}</td>
                  <td>{periodo(c.periodo)}</td>
                  <td>{c.vence}</td>
                  <td>{pesos(c.monto)}</td>
                  <td><Etiqueta tono={TONO_COBRO[c.estado]}>{TEXTO_COBRO[c.estado]}</Etiqueta></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Estado>
      </Tarjeta>
    </Pagina>
  );
}
