import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import TamanoTexto from '../components/TamanoTexto.jsx';
import Icono from '../components/Icono.jsx';
import './portada.css';

// Contenido ilustrativo: no llama al agente ni crea solicitudes reales.
const EJEMPLOS = [
  { id: 'filtracion', nombre: 'Una filtración', icono: 'home', pregunta: 'Llavi, apareció una mancha de humedad en el baño. ¿Qué hago?', respuesta: 'Vamos paso a paso. Cuéntame desde cuándo apareció y adjunta una foto. Revisaré el manual y la garantía de tu vivienda para orientar el siguiente paso.', titulo: 'Del problema al siguiente paso.', detalle: 'El reclamo queda registrado. Si corresponde una reparación, se propone una visita para que el maestro la confirme.', etiqueta: 'Con respaldo en tu manual', iconoResultado: 'documentation', pasos: ['Recibir el reporte', 'Revisar la garantía', 'Proponer una solución'] },
  { id: 'grieta', nombre: 'Una grieta', icono: 'shield', pregunta: 'Encontré una grieta en el muro del living. ¿La cubre la garantía?', respuesta: 'Una grieta necesita una mirada experta. Puedo recopilar la foto y los antecedentes, pero si puede afectar la estructura, la evaluación la hace el equipo de postventa. No decido esa cobertura por mi cuenta.', titulo: 'Lo importante, en manos humanas.', detalle: 'Los casos de estructura, garantías vencidas, costos altos o baja confianza esperan la revisión de postventa.', etiqueta: 'Requiere revisión humana', iconoResultado: 'teams', pasos: ['Recopilar antecedentes', 'Explicar el motivo', 'Derivar a postventa'] },
  { id: 'mantencion', nombre: 'Antes de que falle', icono: 'notifications', pregunta: '¿Y si todavía no tengo ningún problema en mi casa?', respuesta: 'También estoy para anticiparme. Cada mañana reviso mantenciones pendientes, garantías por vencer y las lecturas de sensores disponibles. Si encuentro una señal de alerta, se la informo a postventa.', titulo: 'Cuidar también es anticiparse.', detalle: 'Una señal de humedad sostenida puede convertirse en una alerta antes de que el daño crezca. Los sensores de la demo usan lecturas de ejemplo.', etiqueta: 'Revisión diaria · 8:00 h de Chile', iconoResultado: 'time', pasos: ['Revisar las señales', 'Detectar una alerta', 'Avisar a postventa'] },
];
const PASOS = [
  ['device-mobile', 'Tú nos cuentas.', 'Describe lo que pasa y adjunta una foto desde tu celular. Sin perseguir correos.'],
  ['documentation', 'Llavi lo conecta.', 'Revisa el manual, los plazos de garantía y los antecedentes de tu vivienda.'],
  ['teams', 'El equipo respalda.', 'Postventa revisa los casos delicados. El maestro confirma la visita propuesta.'],
  ['ok-sign', 'Tú sabes en qué va.', 'Sigue tu solicitud, la visita y el cierre del trabajo en un mismo lugar.'],
];
const ROLES = [
  ['home', 'Para quien habita', 'Tu casa, sin vueltas.', 'Reporta una falla, consulta tus garantías y sigue cada visita. Seas propietario o arrendatario.'],
  ['office-branch', 'Para postventa', 'Menos repetición. Más criterio.', 'Revisa lo que necesita tu decisión, con el motivo, la evidencia y la recomendación de Llavi.'],
  ['wrench', 'Para quien repara', 'Todo listo antes de llegar.', 'Recibe el diagnóstico, la dirección y el horario. Confirma tu visita y registra el trabajo realizado.'],
];
const Flecha = () => <span className="pl-flecha" aria-hidden="true">↗</span>;

function PresentacionLlavi() {
  const video = useRef(null);
  const [reproduciendo, setReproduciendo] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [silenciado, setSilenciado] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const preferencia = window.matchMedia('(prefers-reduced-motion: reduce)');
    const actualizar = () => { if (preferencia.matches) setReproduciendo(false); };
    preferencia.addEventListener('change', actualizar);
    return () => preferencia.removeEventListener('change', actualizar);
  }, []);

  useEffect(() => {
    const elemento = video.current;
    if (!elemento) return;
    if (reproduciendo) elemento.play().catch(() => setReproduciendo(false));
    else elemento.pause();
  }, [reproduciendo, error]);

  const alternarSonido = () => {
    if (!video.current) return;
    video.current.muted = !silenciado;
    setSilenciado(!silenciado);
    if (silenciado) {
      // El saludo comienza completo, y el audio solo se activa por este clic.
      video.current.currentTime = 0;
      setReproduciendo(true);
      video.current.play().catch(() => setReproduciendo(false));
    }
  };

  return (
    <div className="pl-universo pl-universo-video">
      <div className="pl-video-halo" aria-hidden="true" />
      <div className="pl-video-presentacion">
        <div className="pl-video-titulo"><span className="pl-destello" aria-hidden="true">✦</span><span>¡Hola! Soy <strong>Llavi.</strong></span><span className="pl-video-duracion">10 s</span></div>
        <div className="pl-video-marco">
          {error ? <img src="/llavi-presentacion.jpg" alt="Llavi, un robot violeta sonriente, te da la bienvenida" width="720" height="1280" /> : (
            <video ref={video} autoPlay={reproduciendo} muted={silenciado} loop={silenciado} playsInline preload="metadata" poster="/llavi-presentacion.jpg" width="720" height="1280" aria-label="Presentación de Llavi" aria-describedby="pl-video-descripcion" onEnded={() => setReproduciendo(false)} onError={() => setError(true)}>
              <source src="/llavi-presentacion.mp4" type="video/mp4" />
              <track kind="captions" src="/llavi-presentacion.es.vtt" srcLang="es" label="Español" default />
              Tu navegador no puede reproducir este video. Llavi te da la bienvenida a PostLlave.
            </video>
          )}
        </div>
        {!error && <div className="pl-video-controles" role="group" aria-label="Controles de la presentación de Llavi"><button type="button" onClick={() => setReproduciendo(!reproduciendo)}><span aria-hidden="true">{reproduciendo ? 'Ⅱ' : '▶'}</span>{reproduciendo ? 'Pausar video' : 'Reproducir video'}</button><button type="button" onClick={alternarSonido} aria-pressed={!silenciado}>{silenciado ? 'Escuchar a Llavi' : 'Silenciar'}</button></div>}
        <details className="pl-video-transcripcion"><summary>Leer saludo de Llavi</summary><p className="pl-video-descripcion" id="pl-video-descripcion">Llavi te saluda desde un universo violeta: «Hola. Te doy la bienvenida a nuestra plataforma. Estoy listo para ayudarte en todo lo que necesites. Comencemos juntos».</p></details>
      </div>
      <span className="pl-universo-pie">TU NUEVO ALIADO EN CASA</span>
    </div>
  );
}

export default function Portada() {
  const [ejemplo, setEjemplo] = useState(0);
  const actual = EJEMPLOS[ejemplo];
  return (
    <div className="portada" id="pl-inicio">
      <a className="pl-saltar" href="#contenido">Saltar al contenido</a>
      <header className="pl-barra">
        <Link className="pl-marca" to="/" aria-label="PostLlave, inicio"><img src="/logo-libre.png" alt="PostLlave" width="576" height="223" /></Link>
        <nav className="pl-nav" aria-label="Navegación principal"><a href="#conoce-a-llavi">Conoce a Llavi</a><a href="#como-funciona">Cómo funciona</a><a href="#para-tu-equipo">Para tu equipo</a></nav>
        <div className="pl-cuenta"><TamanoTexto /><Link className="pl-boton pl-entrada" to="/entrar">Entrar <Flecha /></Link></div>
      </header>
      <main id="contenido">
        <section className="pl-heroe" aria-labelledby="pl-titulo">
          <div className="pl-heroe-texto">
            <span className="pl-ceja"><span className="pl-destello" aria-hidden="true">✦</span> DESPUÉS DE LA LLAVE, SEGUIMOS CONTIGO</span>
            <h1 id="pl-titulo">Tu casa.<br />En buenas<br /><em>manos.</em></h1>
            <p>Estrenar casa es el comienzo.<br className="pl-salto" /> Cuidarla es lo que viene después.</p>
            <p className="pl-descripcion">Conoce a Llavi, el asistente que conecta tu hogar con el equipo que lo cuida. Menos vueltas, más tranquilidad.</p>
            <div className="pl-acciones"><a className="pl-boton pl-lima" href="#conoce-a-llavi">Conoce a Llavi <Flecha /></a><Link className="pl-enlace" to="/entrar">Ir a mi cuenta <span aria-hidden="true">→</span></Link></div>
            <div className="pl-respaldo"><Icono nombre="shield" tamano={18} /><span>Inteligencia que acompaña. Personas que respaldan.</span></div>
          </div>
          <PresentacionLlavi />
          <a className="pl-explorar" href="#conoce-a-llavi"><span aria-hidden="true">↓</span> Hay mucho más detrás de un hola</a><span className="pl-indice" aria-hidden="true">01 — CONOCE POSTLLAVE</span>
        </section>
        <div className="pl-franja" aria-label="Lo que conecta PostLlave">{[['home', 'Tu vivienda'], ['shield', 'Tus garantías'], ['calendar', 'Tus visitas'], ['teams', 'Tu equipo de postventa']].map(([icono, texto]) => <span key={texto}><Icono nombre={icono} tamano={20} />{texto}</span>)}</div>
        <section className="pl-llavi pl-seccion" id="conoce-a-llavi" aria-labelledby="pl-llavi-titulo">
          <div className="pl-cabecera"><span className="pl-ceja">02 / NO ES SOLO UN CHAT</span><h2 id="pl-llavi-titulo">Un pequeño hola.<br /><span>Un gran aliado.</span></h2><p>Llavi escucha, conecta la información y te ayuda a dar el siguiente paso. Así se ve en situaciones de todos los días.</p></div>
          <div className="pl-demo">
            <div className="pl-conversacion">
              <div className="pl-demo-cabecera"><img src="/llavi-libre.png" alt="" width="28" height="42" loading="lazy" /><div><strong>Conoce a Llavi</strong><span>Tu asistente de postventa</span></div><span className="pl-demo-etiqueta">Ejemplo ilustrativo</span></div>
              <div className="pl-opciones" role="group" aria-label="Elige una situación de ejemplo">{EJEMPLOS.map((item, i) => <button key={item.id} type="button" aria-pressed={ejemplo === i} onClick={() => setEjemplo(i)}><Icono nombre={item.icono} tamano={15} />{item.nombre}</button>)}</div>
              <div className="pl-dialogo" aria-live="polite" aria-atomic="true"><div className="pl-mensaje-persona">{actual.pregunta}</div><div className="pl-mensaje-llavi"><span className="pl-autor">LLAVI <span aria-hidden="true">✦</span></span><p>{actual.respuesta}</p></div></div>
              <p className="pl-demo-nota"><Icono nombre="speech" tamano={14} />Una muestra de cómo ayuda. No crea una solicitud real.</p>
            </div>
            <div className="pl-resultado"><span className="pl-resultado-icono"><Icono nombre={actual.iconoResultado} tamano={30} /></span><span className="pl-ceja">DE LA CONVERSACIÓN A LA ACCIÓN</span><h3>{actual.titulo}</h3><p>{actual.detalle}</p><ol>{actual.pasos.map((paso, i) => <li key={paso}><span>0{i + 1}</span>{paso}</li>)}</ol><span className="pl-resultado-etiqueta"><Icono nombre={actual.iconoResultado} tamano={15} />{actual.etiqueta}</span></div>
          </div>
        </section>
        <section className="pl-proceso pl-seccion" id="como-funciona" aria-labelledby="pl-proceso-titulo">
          <div className="pl-titulo-fila"><div><span className="pl-ceja">03 / TODO CONECTADO</span><h2 id="pl-proceso-titulo">Del “algo pasa”<br />al “ya está”.</h2></div><p>Un camino claro para ti.<br />Un equipo conectado detrás.</p></div>
          <ol className="pl-pasos">{PASOS.map(([icono, titulo, texto], i) => <li key={titulo}><div className="pl-paso-arriba"><Icono nombre={icono} tamano={24} /><span>0{i + 1}</span></div><h3>{titulo}</h3><p>{texto}</p></li>)}</ol>
          <div className="pl-limite"><Icono nombre="shield" tamano={23} /><p><strong>La tecnología ayuda. El criterio humano decide.</strong> Los casos de estructura, garantías vencidas, montos altos o dudas no se resuelven a ciegas: los revisa postventa.</p></div>
        </section>
        <section className="pl-equipo pl-seccion" id="para-tu-equipo" aria-labelledby="pl-equipo-titulo"><div className="pl-cabecera"><span className="pl-ceja">04 / CADA PERSONA, SU ESPACIO</span><h2 id="pl-equipo-titulo">Una casa se cuida<br /><span>en equipo.</span></h2><p>No todos necesitan ver lo mismo. Todos necesitan estar conectados.</p></div><div className="pl-roles">{ROLES.map(([icono, ceja, titulo, texto]) => <article key={ceja}><Icono nombre={icono} tamano={28} /><span className="pl-ceja">{ceja}</span><h3>{titulo}</h3><p>{texto}</p><Link to="/entrar">Entrar a mi espacio <Flecha /></Link></article>)}</div></section>
        <section className="pl-transparencia pl-seccion" aria-labelledby="pl-transparencia-titulo">
          <span className="pl-ceja">SIN CAJAS NEGRAS</span><h2 id="pl-transparencia-titulo">Conoce lo que hay detrás.</h2>
          <details><summary>¿Quién está a cargo de Llavi?</summary><p>El equipo de postventa de la inmobiliaria define sus instrucciones y responde por sus decisiones. Cada persona ve solo la información que le corresponde, y Llavi respeta esos mismos permisos.</p></details>
          <details><summary>¿Cuándo actúa y cómo se corrige?</summary><p>Actúa con cada reclamo nuevo, cada mañana a las 8:00 de Chile para revisar mantenciones y cada hora hábil para cerrar visitas terminadas. Postventa puede aprobar o corregir sus propuestas; cada corrección queda como ejemplo para las siguientes decisiones.</p></details>
          <details><summary>¿Qué necesita una inmobiliaria para empezar?</summary><p>Los proyectos y viviendas, sus manuales y fechas de recepción, y los maestros con sus especialidades y horarios. Los avisos requieren conectar correo y WhatsApp; los sensores, sus lecturas. Las reglas de garantía y de quién paga deben validarse con el equipo legal.</p></details>
        </section>
        <section className="pl-cierre" aria-labelledby="pl-cierre-titulo"><span className="pl-cierre-estrella" aria-hidden="true">✦</span><span className="pl-ceja">LA LLAVE FUE SOLO EL COMIENZO</span><h2 id="pl-cierre-titulo">Qué bueno<br />estar <em>en casa.</em></h2><p>Tu vivienda, tus solicitudes y las personas que te ayudan.<br />Todo empieza en PostLlave.</p><Link className="pl-boton pl-lima" to="/entrar">Entrar a PostLlave <Flecha /></Link><span className="pl-cierre-nota">Usa la cuenta que te entregó tu inmobiliaria.</span></section>
      </main>
      <footer className="pl-pie"><div><a className="pl-marca" href="#pl-inicio" aria-label="PostLlave, inicio"><img src="/logo-libre.png" alt="PostLlave" width="576" height="223" loading="lazy" /></a><p>Después de la llave, seguimos contigo.</p></div><nav className="pl-pie-enlaces" aria-label="Navegación al pie"><a href="#conoce-a-llavi">Conoce a Llavi</a><a href="#como-funciona">Cómo funciona</a><Link to="/entrar">Entrar a mi cuenta <span aria-hidden="true">↗</span></Link></nav><div className="pl-pie-base"><span>Equipo Agropecuario · Hackathon CChC 2026</span><span>Agentes para la cadena de valor</span></div></footer>
    </div>
  );
}
