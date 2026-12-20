import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useCarga } from '../lib/useCarga.js';
import { diaLargo } from '../lib/formato.js';
import { config } from '../config.js';

const ESTADOS = { simulada: 'Llamada de demostración registrada · no se llamó a un teléfono', enviada: 'Llamada solicitada al proveedor · esperando respuesta', respondida: 'Respuesta registrada', fallida: 'No pudimos realizar la llamada' };
const EJEMPLO = 'Hola, soy Llavi de PostLlave. Te llamamos para confirmar una visita a tu casa. En la llamada real te diremos qué maestro irá, qué va a reparar, el día y la hora. Si estarás en casa, marca uno para confirmar. Si necesitas otra hora, marca dos. Este es solo un ejemplo. No hemos llamado a tu teléfono ni confirmado tu visita.';

// Escuchar nunca llama a un teléfono. Las respuestas usan la misma API que Mis visitas.
export default function LlamadaVisita({ visita: v, postventa = false, onCambio }) {
  const avisos = useCarga(() => api.notificaciones(), [v.id], 15000);
  const [ocupado, setOcupado] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const audio = useRef(null);
  const pasada = new Date(`${v.fecha}T${v.hora}`) <= new Date();
  const registro = (avisos.datos || []).find((n) => n.visitaId === v.id && n.canal === 'llamada');
  const guion = `Hola, soy Llavi de PostLlave. ${v.maestro || 'Un maestro'} tiene una visita ${v.estado === 'propuesta' ? 'propuesta' : 'agendada'} en tu casa el ${diaLargo(v.fecha)} a las ${v.hora}. Motivo: ${v.descripcion || v.notas || 'revisar el problema que reportaste'}. Marca 1 si puedes recibirlo. Marca 2 si necesitas otra hora.`;

  useEffect(() => { const reproductor = audio.current; return () => reproductor?.pause(); }, [v.id]);

  async function escuchar() {
    if (escuchando) { audio.current.pause(); audio.current.currentTime = 0; setEscuchando(false); return; }
    setError('');
    try { await audio.current.play(); setEscuchando(true); }
    catch { setError('No se pudo reproducir el ejemplo. Puedes leer su transcripción aquí abajo.'); }
  }

  async function actuar(digito) {
    setOcupado(true); setError(''); setMensaje('');
    try {
      if (digito === 'llamar') {
        if (config.apiMode !== 'mock' && !window.confirm('¿Llamar ahora al teléfono registrado para esta visita?')) return;
        const resultado = await api.llamarCliente(v.id);
        avisos.recargar();
        if (resultado.estado === 'fallida') throw new Error(resultado.detalle || 'Twilio no pudo realizar la llamada. Revisa el registro de mensajes.');
        setMensaje(resultado.estado === 'simulada' || resultado.modo === 'simulado'
          ? 'Solo se registró una simulación: no se llamó a ningún teléfono. Revisa el número y la configuración de Twilio.'
          : 'Twilio recibió la solicitud. Atiende el teléfono y marca 1 o 2; solicitar la llamada no confirma la visita.');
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
      {registro?.detalle && <p className="sutil">{registro.detalle}</p>}
      {avisos.error && <p className="sutil">No pudimos cargar el registro de llamadas. <button type="button" className="boton chico secundario" onClick={avisos.recargar}>Reintentar</button></p>}
      {!pasada && v.estado === 'agendada' && <div className="llamada-real"><button type="button" className="boton" disabled={ocupado} onClick={() => actuar('llamar')}>{ocupado ? 'Solicitando…' : postventa ? 'Llamar al cliente para confirmar' : 'Recibir llamada en mi teléfono'}</button><p className="sutil">{config.apiMode === 'mock' ? 'Demo local: registra una simulación, sin llamadas reales.' : 'Se usa el número guardado para esta visita. En la llamada, marca 1 para confirmar o 2 para cambiar la hora.'}</p></div>}
      <p className="sutil">Ejemplo grabado para practicar: no llama a ningún teléfono ni confirma la visita. Los datos de tu visita están en las tarjetas.</p>
      <audio ref={audio} src="/ejemplo-confirmacion.mp3" preload="none" onEnded={() => setEscuchando(false)} onPause={() => setEscuchando(false)} />
      <button type="button" className="boton secundario" aria-pressed={escuchando} onClick={escuchar}>{escuchando ? 'Detener audio' : 'Escuchar ejemplo de llamada'}</button>
      <details className="llamada-guion"><summary>Leer lo que dice la llamada</summary><p><strong>Tu visita:</strong> {guion}</p><p><strong>Transcripción del ejemplo grabado:</strong> {EJEMPLO}</p></details>
      {pasada ? <p>La hora de esta visita ya pasó. El equipo de ayuda revisará si se realizó o si hay que buscar otra hora.</p> : postventa ? null : v.confirmacionCliente === 'confirmada' ? (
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
