import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../lib/useCarga.js';
import { diaLargo } from '../lib/formato.js';

const ESTADOS = { simulada: 'Llamada de demostración registrada · no se llamó a un teléfono', enviada: 'Llamada solicitada al proveedor · esperando respuesta', respondida: 'Respuesta registrada', fallida: 'No pudimos realizar la llamada' };

// Escuchar nunca llama a un teléfono. Las respuestas usan la misma API que Mis visitas.
export default function LlamadaVisita({ visita: v, postventa = false, onCambio }) {
  const avisos = useCarga(() => api.notificaciones(), [v.id], 15000);
  const [ocupado, setOcupado] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const pasada = new Date(`${v.fecha}T${v.hora}`) <= new Date();
  const vozDisponible = typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
  const registro = (avisos.datos || []).find((n) => n.visitaId === v.id && n.canal === 'llamada');
  const guion = `Hola, soy Llavi de PostLlave. ${v.maestro || 'Un maestro'} tiene una visita ${v.estado === 'propuesta' ? 'propuesta' : 'agendada'} en tu casa el ${diaLargo(v.fecha)} a las ${v.hora}. Motivo: ${v.descripcion || v.notas || 'revisar el problema que reportaste'}. Marca 1 si puedes recibirlo. Marca 2 si necesitas otra hora.`;

  useEffect(() => () => { if (vozDisponible) window.speechSynthesis.cancel(); }, [vozDisponible, v.id]);

  function escuchar() {
    window.speechSynthesis.cancel();
    if (escuchando) { setEscuchando(false); return; }
    const voz = new window.SpeechSynthesisUtterance(guion);
    voz.lang = 'es-CL';
    voz.rate = 0.9;
    voz.onend = () => setEscuchando(false);
    voz.onerror = () => { setEscuchando(false); setError('No se pudo reproducir el audio. Puedes leer la llamada aquí abajo.'); };
    setError('');
    setEscuchando(true);
    window.speechSynthesis.speak(voz);
  }

  async function actuar(digito) {
    setOcupado(true); setError(''); setMensaje('');
    try {
      if (postventa) {
        await api.llamarCliente(v.id);
        setMensaje('Solicitud registrada. El resultado aparece en el registro de llamada.');
      } else {
        await api.responderVisita(v.id, digito);
        setMensaje(digito === '1' ? 'Listo, confirmaste la visita. Te esperamos en casa.' : 'Listo, pediste otra hora. El equipo de ayuda te contactará.');
        onCambio?.();
      }
      avisos.recargar();
    } catch (e) { setError(e.message || 'No pudimos guardar. Inténtalo de nuevo.'); }
    finally { setOcupado(false); }
  }

  return (
    <section className="llamada-visita" aria-label="Llamada para confirmar la visita">
      <div className="llamada-titulo"><span aria-hidden="true">☎</span><div><h3>Te llamamos para confirmar</h3><p>No tienes que saber de reparaciones. Solo dinos si estarás en casa.</p></div></div>
      {registro && <p className="llamada-registro" role="status">Historial de llamadas · {registro.estado === 'respondida' && v.confirmacionCliente === 'pendiente'
        ? 'Respuesta de un horario anterior. Falta confirmar la hora actual.'
        : ESTADOS[registro.estado] || 'Llamada registrada'}{registro.destino ? ` · ${registro.destino}` : ''}</p>}
      {avisos.error && <p className="sutil">No pudimos cargar el registro de llamadas. <button type="button" className="boton chico secundario" onClick={avisos.recargar}>Reintentar</button></p>}
      <p className="sutil">Ejemplo de audio: no llama a ningún teléfono ni confirma la visita.</p>
      {vozDisponible && <button type="button" className="boton secundario" aria-pressed={escuchando} onClick={escuchar}>{escuchando ? 'Detener audio' : 'Escuchar ejemplo de llamada'}</button>}
      <details className="llamada-guion"><summary>Leer lo que dice la llamada</summary><p>{guion}</p></details>
      {pasada ? <p>La hora de esta visita ya pasó. El equipo de ayuda revisará si se realizó o si hay que buscar otra hora.</p> : postventa ? (
        <button type="button" className="boton" disabled={ocupado || v.estado !== 'agendada'} onClick={() => actuar()}>{ocupado ? 'Solicitando…' : 'Llamar al cliente para confirmar'}</button>
      ) : v.confirmacionCliente === 'confirmada' ? (
        <p className="ok-texto">Ya dijiste que sí. Tu visita está confirmada.</p>
      ) : v.confirmacionCliente === 'rechazada' ? (
        <p>Ya pediste cambiar la hora. Te avisaremos cuando haya una nueva propuesta.</p>
      ) : (
        <div className="llamada-teclas">
          <button type="button" className="boton" disabled={ocupado} onClick={() => actuar('1')}>1 · Sí, estaré en casa</button>
          <button type="button" className="boton secundario" disabled={ocupado} onClick={() => actuar('2')}>2 · Necesito otra hora</button>
        </div>
      )}
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
