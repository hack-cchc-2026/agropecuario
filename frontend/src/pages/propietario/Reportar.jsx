import { diaLargo } from '../../lib/formato.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, subirFoto } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Pagina, Tarjeta } from '../../components/ui.jsx';

const REGLAS_EMERGENCIA = [
  {
    id: 'gas',
    etiqueta: 'Riesgo de gas',
    patron: /\b(gas|fuga de gas|escape de gas|olor a gas)\b/,
    accion: 'Ventila abriendo ventanas, no enciendas luces, fósforos ni enchufes, cierra la llave de paso de gas si es seguro, evacua y llama a Bomberos (132).',
  },
  {
    id: 'electrico',
    etiqueta: 'Riesgo eléctrico o de incendio',
    patron: /\b(humo|chispas?|fuego|incendio|llamas?|cortocircuito|electrocut\w*|olor a quemado|descarga electrica|cable(?:s)?\s+(?:pelados?|sueltos?|expuestos?|quemados?))\b/,
    accion: 'Corta el automático del tablero si es seguro, no toques cables ni uses agua sobre equipos eléctricos y llama a Bomberos (132) si hay humo o fuego.',
  },
  {
    id: 'agua',
    etiqueta: 'Riesgo de inundación',
    patron: /\b(inundacion|inundand\w*|se inunda|revento|chorro de agua)\b/,
    accion: 'Cierra la llave de paso angular o general si es seguro y aleja electrodomésticos o regletas del agua.',
  },
  {
    id: 'estructural',
    etiqueta: 'Posible falla estructural',
    patron: /\b(grieta diagonal|fisura diagonal|desprendimiento|derrumbe|hundimiento)\b/,
    accion: 'No intervengas, tapes ni perfores el muro. Mantén despejado el sector y avisa de inmediato a conserjería si hay crujidos o puertas trabadas.',
  },
];

function detectarRiesgos(texto) {
  const normalizado = (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (!normalizado.trim()) return [];
  return REGLAS_EMERGENCIA.filter((r) => r.patron.test(normalizado));
}

export default function Reportar() {
  const { key } = useLocation();
  const [navegacion, setNavegacion] = useState(key);
  const [formulario, setFormulario] = useState(0);
  const [reciboVisible, setReciboVisible] = useState(false);
  if (navegacion !== key) {
    setNavegacion(key);
    if (reciboVisible) {
      setFormulario(formulario + 1);
      setReciboVisible(false);
    }
  }
  return <FormularioReclamo key={formulario} alGuardar={() => setReciboVisible(true)} />;
}

function FormularioReclamo({ alGuardar }) {
  const { usuario } = useAuth();
  const [descripcion, setDescripcion] = useState('');
  const [disponibilidad, setDisponibilidad] = useState('');
  const [foto, setFoto] = useState(null);
  const [vistaPrevia, setVistaPrevia] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const [guardado, setGuardado] = useState(null);
  const [analisis, setAnalisis] = useState('');
  const archivo = useRef(null);
  const adjuntar = useRef(null);
  const recibo = useRef(null);

  const riesgos = useMemo(() => detectarRiesgos(descripcion), [descripcion]);

  useEffect(() => {
    if (!foto) {
      setVistaPrevia('');
      return undefined;
    }
    const url = URL.createObjectURL(foto);
    setVistaPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);

  useEffect(() => {
    if (guardado) recibo.current?.focus();
  }, [guardado]);

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    let fotoKey = null;
    try {
      if (foto) fotoKey = await subirFoto(foto);
    } catch {
      setError('No pudimos adjuntar la foto. Reintenta o quítala para enviar el reclamo sin foto.');
      setEnviando(false);
      return;
    }
    try {
      const sol = await api.crearSolicitud({ viviendaId: usuario.viviendaId || undefined, descripcion, disponibilidad, fotoKey });
      setGuardado(sol);
      alGuardar();
      setAnalisis('Llavi está revisando tu reclamo…');
      try {
        const resultado = await api.analizar(sol.id);
        const decision = resultado?.decision ?? resultado;
        setAnalisis(decision?.modelo === 'ninguno'
          ? 'Llavi no pudo completar el análisis. El reclamo está guardado. Postventa lo revisará. No lo envíes de nuevo.'
          : decision?.requiereAprobacion
            ? 'Llavi dejó una recomendación. Postventa la revisará antes de decidir.'
            : 'Terminó el análisis. Revisa el estado y el siguiente paso en Mis solicitudes.');
      } catch {
        setAnalisis('Llavi no pudo completar el análisis. El reclamo está guardado. Postventa lo revisará. No lo envíes de nuevo.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (guardado) {
    const { urgencia, id, propuestaVisita } = guardado;
    const [fd, hd] = (propuestaVisita?.desde || '').split(' ');
    const [, hh] = (propuestaVisita?.hasta || '').split(' ');
    return (
      <Pagina titulo={urgencia ? 'Reclamo urgente registrado' : 'Reclamo recibido'}>
        <Tarjeta className="urgencia-resultado">
          <p ref={recibo} tabIndex={-1}><strong>Recibimos el reclamo <span className="mono">{id}</span></strong></p>
          <p role="status">{analisis}</p>
          {urgencia && <p>{urgencia.mensaje}</p>}
          {urgencia?.visita && (
            <p className="sutil">
              Visita propuesta: {urgencia.visita.fecha} a las {urgencia.visita.hora} · {urgencia.visita.maestro} ({urgencia.visita.especialidad}).
              Revisa en Mis visitas quién debe confirmar.
            </p>
          )}
          {!urgencia && fd && (
            <p className="ventana-propuesta">
              <strong>Visita posible: {diaLargo(fd)}, entre {hd} y {hh}.</strong> Postventa te confirmará la hora exacta y el maestro. Podrás aceptarla en Mis visitas.
            </p>
          )}
          <div className="acciones">
            <Link className="boton" to={`/mis-solicitudes?solicitudId=${encodeURIComponent(guardado.id)}`}>Ver mi reclamo</Link>
            {urgencia?.visita && <Link className="boton secundario" to="/agendar">Ver mis visitas</Link>}
          </div>
        </Tarjeta>
      </Pagina>
    );
  }

  return (
    <Pagina titulo="Reportar un problema" subtitulo="Cuéntanos qué pasa. El asistente revisa tu garantía y el manual del propietario: si se resuelve con una mantención te explica cómo; si necesita un maestro, postventa coordina la visita según tu disponibilidad.">
      <Tarjeta>
        <form noValidate className="formulario" onSubmit={enviar}>
          <label>
            ¿Qué problema tienes?
            <textarea
              required
              minLength={10}
              rows={5}
              placeholder="Ej.: gotea la llave del lavamanos del baño principal desde ayer."
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
            />
          </label>
          {riesgos.length > 0 && (
            <div
              role="alert"
              aria-live="polite"
              style={{
                border: '1px solid #F5C2C7',
                borderLeft: '4px solid #C83232',
                background: '#FDF2F2',
                borderRadius: 'var(--radio)',
                padding: '12px 14px',
                display: 'grid',
                gap: 6,
              }}
            >
              <strong style={{ color: '#991B1B', fontSize: 13.5 }}>
                Posible emergencia de seguridad detectada
              </strong>
              {riesgos.map((r) => (
                <p key={r.id} style={{ margin: 0, fontSize: 13, color: '#3A3F47', lineHeight: 1.45 }}>
                  <strong>{r.etiqueta}:</strong> {r.accion}
                </p>
              ))}
              <p style={{ margin: 0, fontSize: 12.5, color: '#68707C' }}>
                Igual puedes enviar este reporte para que postventa lo atienda con prioridad.
              </p>
            </div>
          )}
          <div>
            <p>Foto (opcional)</p>
            <input ref={archivo} hidden type="file" accept="image/*" aria-label="Foto del problema"
              onChange={(e) => { if (e.target.files?.[0]) setFoto(e.target.files[0]); }} />
            <div className="acciones">
              <button ref={adjuntar} type="button" className="boton secundario" onClick={() => archivo.current.click()}>
                {foto ? 'Cambiar foto' : 'Adjuntar foto'}
              </button>
              {foto && (
                <button type="button" className="boton secundario" onClick={() => {
                  archivo.current.value = '';
                  setFoto(null);
                  adjuntar.current.focus();
                }}>Quitar foto</button>
              )}
            </div>
            {foto && <p className="sutil" role="status">{foto.name}</p>}
          </div>
          {vistaPrevia && <img className="vista-previa" src={vistaPrevia} alt="Vista previa de la foto" />}
          <label>
            ¿Cuándo pueden visitarte?
            <input placeholder="Ej.: lunes a viernes después de las 18:00" value={disponibilidad} onChange={(e) => setDisponibilidad(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="boton" disabled={enviando}>{enviando ? 'Enviando…' : error ? 'Reintentar envío' : 'Enviar reclamo'}</button>
        </form>
      </Tarjeta>
    </Pagina>
  );
}