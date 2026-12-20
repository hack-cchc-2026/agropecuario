import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';

// Página visible para todos los roles: qué hace el asistente solo, qué deja a una
// persona, quién ve qué y qué hace cada día sin que nadie lo pida.

const PARTES = [
  {
    id: 'inmobiliaria',
    roles: ['trabajador', 'admin', 'superadmin'],
    nombre: 'Inmobiliaria (postventa)',
    comparte: 'Las decisiones, la agenda y las reglas de quién paga',
    ve: 'Todos los reclamos, viviendas, cobros, costos y métricas',
  },
  {
    id: 'constructora',
    roles: ['maestro'],
    nombre: 'Constructora y maestros',
    comparte: 'El diagnóstico, la visita hecha y las fotos del trabajo',
    ve: 'Solo las visitas que tiene asignadas y la dirección de cada una',
  },
  {
    id: 'propietario',
    roles: ['cliente'],
    nombre: 'Propietario',
    comparte: 'El problema con foto y los datos de su arrendatario',
    ve: 'Sus viviendas, garantías, reclamos y si sus arriendos están pagados',
  },
  {
    id: 'arrendatario',
    roles: ['arrendatario'],
    nombre: 'Arrendatario',
    comparte: 'Las fallas de la casa que arrienda y sus pagos',
    ve: 'Solo sus cobros y las solicitudes de esa casa',
  },
  {
    id: 'finanzas',
    roles: [],
    nombre: 'Finanzas',
    comparte: 'El costo real de cada reparación',
    ve: 'Quién paga cada reclamo, con la regla que lo decidió, y qué se puede cobrar a la constructora',
  },
];

const SOLO = [
  'Lee el reclamo, lo clasifica y cita el manual de la vivienda',
  'Revisa si la garantía cubre la falla según la ley (LGUC)',
  'Propone la visita con el maestro adecuado en la primera hora libre',
  'Avisa por WhatsApp, llamada o correo y manda recordatorios de pago',
  'Detecta riesgos antes del daño: humedad, consumo de agua, garantías por vencer',
];

const PERSONA = [
  'Fallas de estructura (grietas, filtraciones graves)',
  'Garantías vencidas o casos que la ley deja en duda',
  'Reparaciones caras o cuando el asistente no está seguro',
  'Urgencias de fin de semana: propone la hora, postventa confirma',
  'Cobrar o mover dinero: eso lo hace siempre una persona',
];

const DIA = [
  ['Al llegar un reclamo', 'Lo clasifica en segundos, ve la garantía y propone la visita. Si es urgente, alerta a postventa.'],
  ['Todos los días, 8:00', 'Actualiza feriados y UF, genera los cobros del mes, envía recordatorios de pago y revisa las alertas de mantención.'],
  ['Cada hora hábil', 'Cierra las visitas terminadas y envía el respaldo al propietario.'],
  ['Cuando alguien le escribe', 'Responde con los permisos de esa persona: no puede ver más de lo que ella ve.'],
];

export default function ComoFunciona() {
  const { usuario } = useAuth();
  const mia = PARTES.find((p) => p.roles.includes(usuario.rol));
  const puedeCorregir = ['trabajador', 'superadmin'].includes(usuario.rol);

  return (
    <section className="pagina como">
      <header className="como-cabecera">
        <img src="/llavi.png" alt="" width="120" height="168" />
        <div>
          <h1>Cómo funciona PostLlave</h1>
          <p>
            Un asistente que atiende la postventa de la inmobiliaria: recibe los reclamos, agenda a los maestros y
            sigue los cobros. Hace solo lo repetitivo y te deja a ti lo que importa.
          </p>
        </div>
      </header>

      <div className="como-bloque">
        <h2>¿Quién está a cargo?</h2>
        <p>
          El área de postventa de la inmobiliaria. Responde por cada decisión del asistente, y su responsable define
          cómo trabaja escribiendo sus instrucciones, sin tocar código. Administración decide quién tiene acceso.
        </p>
      </div>

      <div className="como-bloque">
        <h2>¿Hasta dónde llega solo?</h2>
        <div className="como-dos">
          <div>
            <h3>Lo hace solo</h3>
            <ul className="como-lista si">{SOLO.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <h3>Lo decide una persona</h3>
            <ul className="como-lista no">{PERSONA.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>
      </div>

      <div className="como-bloque">
        <h2>¿Cuándo actúa?</h2>
        <dl className="como-dia">
          {DIA.map(([cuando, que]) => (
            <div key={cuando}>
              <dt>{cuando}</dt>
              <dd>{que}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="como-bloque">
        <h2>¿Cómo se corrige?</h2>
        <p>
          Postventa aprueba, rechaza o corrige cada decisión en <strong>Por revisar</strong>, y esa corrección queda como
          ejemplo para las siguientes. Las visitas se pueden reasignar o cancelar. Las reglas con consecuencia legal o de
          costo, como los plazos de garantía y quién paga, están fijas y probadas: el asistente no se las puede saltar.
        </p>
        {puedeCorregir && <Link className="boton" to="/bandeja">Ver lo que está por revisar</Link>}
      </div>

      <div className="como-bloque">
        <h2>Quién ve qué</h2>
        <p>Cada parte ve solo lo suyo. El permiso lo revisa el sistema, no la pantalla, y el asistente respeta el mismo límite.</p>
        <table className="tabla como-tabla">
          <thead><tr><th>Parte</th><th>Comparte</th><th>Ve</th></tr></thead>
          <tbody>
            {PARTES.map((p) => (
              <tr key={p.id} className={mia?.id === p.id ? 'tu-fila' : ''}>
                <td>
                  <strong>{p.nombre}</strong>
                  {mia?.id === p.id && <span className="insignia insignia-info como-tu">Tú</span>}
                </td>
                <td>{p.comparte}</td>
                <td>{p.ve}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="como-bloque">
        <h2>¿Qué necesita una empresa para usarlo?</h2>
        <ul className="como-lista">
          <li>Cargar sus proyectos, viviendas, manual del propietario y proveedores.</li>
          <li>Un número de WhatsApp Business, una cuenta de Mercado Pago y un correo con dominio propio.</li>
          <li>Conectar sus sensores de humedad y consumo (hoy son lecturas de ejemplo).</li>
          <li>Validar con su área legal los plazos y las reglas de quién paga.</li>
        </ul>
        <p className="sutil">
          Hoy funciona con datos públicos reales de Chile (feriados, UF y permisos de edificación) y 56 pruebas
          automáticas revisan sus reglas cada vez que se cambia el código.
        </p>
      </div>
    </section>
  );
}
