import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Kpi, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta } from '../../lib/formato.js';

const TONO = { enviada: 'ok', simulada: 'neutro', fallida: 'mal', respondida: 'info', pendiente: 'aviso' };
const CANAL = { llamada: 'Llamada', whatsapp: 'WhatsApp', sms: 'SMS', email: 'Correo' };

// Registro de avisos: llamadas, WhatsApp, SMS y correos (reales con Twilio/Resend o simulados).
export default function Notificaciones() {
  const { datos, error, cargando, recargar } = useCarga(() => api.notificaciones(), [], 15000);
  const avisos = useCarga(() => api.estadoAvisos(), []);
  const lista = datos || [];

  return (
    <Pagina
      titulo="Registro de mensajes"
      subtitulo="Confirmaciones de visita, recordatorios de pago y respaldos de atención. Los teléfonos se muestran enmascarados."
      acciones={<button className="boton secundario" onClick={recargar}>Actualizar</button>}
    >
      {avisos.datos && (
        <div className="kpis">
          {Object.entries(CANAL).map(([k, t]) => {
            const estado = avisos.datos[k];
            const simulado = ['simulado', 'simulada'].includes(estado);
            const nota = simulado ? 'solo simulación; no se envía'
              : ['twilio', 'resend'].includes(estado) ? 'proveedor configurado' : 'canal no disponible';
            return <Kpi key={k} etiqueta={t} valor={estado || 'No disponible'} nota={nota} />;
          })}
        </div>
      )}
      {avisos.datos?.emailDetalle && <Tarjeta titulo="¿Por qué puede no llegar un correo?"><p>{avisos.datos.emailDetalle}</p><p className="sutil">Las direcciones @demo.cl son de ejemplo: nunca reciben correos reales. «Enviada» significa que el proveedor la aceptó, no que llegó a la bandeja de entrada.</p></Tarjeta>}
      <Tarjeta>
        <Estado cargando={cargando} error={error} vacio={lista.length === 0 && 'Aún no hay avisos.'}>
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Canal</th><th>Destino</th><th>Mensaje</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id}>
                  <td>{n.creadaEn?.slice(0, 16).replace('T', ' ')}</td>
                  <td>{CANAL[n.canal] || n.canal}</td>
                  <td className="sutil">{n.destino}</td>
                  <td><strong>{n.asunto}</strong><br /><span className="sutil">{n.mensaje?.slice(0, 160)}</span></td>
                  <td><Etiqueta tono={TONO[n.estado] || 'neutro'}>{n.estado}</Etiqueta>{n.detalle && <div className="sutil">{String(n.detalle)}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Estado>
      </Tarjeta>
    </Pagina>
  );
}
