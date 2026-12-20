import { tarjetasRespuesta } from '../lib/respuestaAgente.js';

function Texto({ texto }) {
  return texto.split(/(\*\*[^*]+\*\*)/g).map((parte, i) => parte.startsWith('**')
    ? <strong key={i}>{parte.slice(2, -2)}</strong> : parte);
}

export default function RespuestaAgente({ texto }) {
  return <div className="respuesta-tarjetas">{tarjetasRespuesta(texto).map((tarjeta, i) => (
    <section className="respuesta-tarjeta" key={i}>
      <h3>{tarjeta.titulo}</h3>
      {tarjeta.lineas.map((linea, j) => <p key={j}><Texto texto={linea.replace(/^[-*]\s+/, '• ')} /></p>)}
    </section>
  ))}</div>;
}
