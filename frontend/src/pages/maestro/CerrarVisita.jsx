import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, subirFoto } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, diaLargo } from '../../lib/formato.js';
import { comprimir } from './fotos.js';
import { porCerrar } from './MiAgenda.jsx';

// Cierre en terreno, paso a paso: resultado → trabajo → fotos → talonario → revisar y enviar.
// Las fotos se comprimen en el teléfono y se suben con nombre por tipo (antes-1, despues-1, talonario-1).

const RESULTADOS = [
  ['terminada', 'Trabajo terminado', 'Reparé o revisé lo que pedía el reclamo.'],
  ['reagendar', 'Debo volver', 'Falta un repuesto, otra especialidad o más tiempo.'],
  ['ausente', 'No había nadie', 'Llegué a la hora y nadie abrió ni contestó.'],
];
const LIMITE = { antes: 4, despues: 4, visita: 4, talonario: 3 };

function SelectorFotos({ tipo, titulo, ayuda, fotos, setFotos, obligatorio = false }) {
  const max = LIMITE[tipo];
  const agregar = (e) => {
    const nuevas = [...e.target.files].map((file) => ({ file, url: URL.createObjectURL(file), id: crypto.randomUUID() }));
    setFotos((f) => [...f, ...nuevas].slice(0, max));
    e.target.value = '';
  };
  const quitar = (id) => setFotos((f) => f.filter((x) => x.id !== id));
  useEffect(() => () => fotos.forEach((f) => URL.revokeObjectURL(f.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <fieldset className="selector-fotos">
      <legend>{titulo}{obligatorio && <span className="obligatorio"> (obligatorio)</span>}</legend>
      {ayuda && <p className="sutil">{ayuda}</p>}
      <div className="cierre-fotos grandes">
        {fotos.map((f, i) => (
          <figure key={f.id} className="foto-previa">
            <img src={f.url} alt={`${titulo} ${i + 1}`} />
            <button type="button" className="quitar-foto" aria-label={`Quitar ${titulo} ${i + 1}`} onClick={() => quitar(f.id)}>×</button>
          </figure>
        ))}
        {fotos.length < max && (
          <label className="agregar-foto">
            <input type="file" accept="image/*" capture="environment" multiple onChange={agregar} />
            <span aria-hidden="true">+</span>
            <span>{fotos.length ? 'Otra foto' : 'Tomar foto'}</span>
          </label>
        )}
      </div>
      <p className="sutil">{fotos.length} de {max}</p>
    </fieldset>
  );
}

function ElegirVisita({ visitas }) {
  const lista = visitas.filter((v) => porCerrar(v));
  return (
    <Tarjeta titulo="¿Qué visita vas a cerrar?">
      {lista.length === 0 ? (
        <p>No tienes visitas pendientes de cierre. Aparecen aquí desde el día de la visita. <Link to="/mi-agenda">Ver mis visitas de hoy</Link></p>
      ) : (
        <ul className="cola-reclamos">
          {lista.map((v) => (
            <li key={v.id}>
              <Link className="cola-item" to={`/cerrar-visita?visitaId=${encodeURIComponent(v.id)}`}>
                <span className="cola-cabeza">
                  <strong>{diaLargo(v.fecha)} · {v.hora}</strong>
                  {v.urgente && <Etiqueta tono="mal">urgente</Etiqueta>}
                </span>
                <span>{v.direccion} {v.unidad}</span>
                <span className="sutil">{v.descripcion || v.notas}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

export default function CerrarVisita() {
  const [params] = useSearchParams();
  const visitaId = params.get('visitaId');
  const visitas = useCarga(() => api.visitas(), []);
  const visita = (visitas.datos || []).find((v) => v.id === visitaId);

  return (
    <Pagina titulo="Cerrar visita" subtitulo="Cinco pasos cortos. Las fotos se suben al final, cuando revisas todo.">
      <Estado cargando={visitas.cargando} error={visitas.error} reintentar={visitas.recargar}>
        {!visitaId && <ElegirVisita visitas={visitas.datos || []} />}
        {visitaId && !visita && <p role="status">Esta visita ya no está pendiente. <Link to="/cerrar-visita">Elegir otra</Link></p>}
        {visita && (porCerrar(visita)
          ? <Asistente key={visita.id} visita={visita} />
          : <p role="status">Esta visita aún no se puede cerrar: {visita.estado === 'propuesta' ? 'el cliente no ha aceptado la hora.' : 'todavía no llega el día.'}</p>)}
      </Estado>
    </Pagina>
  );
}

function Asistente({ visita }) {
  const navegar = useNavigate();
  const [paso, setPaso] = useState(0);
  const [resultado, setResultado] = useState('terminada');
  const [trabajo, setTrabajo] = useState('');
  const [materiales, setMateriales] = useState('');
  const [antes, setAntes] = useState([]);
  const [despues, setDespues] = useState([]);
  const [evidencia, setEvidencia] = useState([]);
  const [talonario, setTalonario] = useState([]);
  const [numero, setNumero] = useState('');
  const [recibe, setRecibe] = useState('');
  const [conforme, setConforme] = useState(false);
  const [avance, setAvance] = useState(null);
  const [error, setError] = useState(null);

  const terminada = resultado === 'terminada';
  const pasos = useMemo(() => (terminada
    ? ['Resultado', 'Trabajo', 'Fotos', 'Talonario', 'Revisar']
    : ['Resultado', 'Detalle', 'Fotos', 'Revisar']), [terminada]);
  const nombrePaso = pasos[paso];

  const problema = () => {
    if (nombrePaso === 'Trabajo' || nombrePaso === 'Detalle') {
      if (trabajo.trim().length < 5) return resultado === 'ausente' ? 'Cuenta qué hiciste al llegar (timbre, llamada…).' : 'Describe el trabajo (al menos 5 caracteres).';
    }
    if (nombrePaso === 'Fotos' && terminada && despues.length === 0) return 'Agrega al menos una foto del trabajo terminado.';
    if (nombrePaso === 'Talonario') {
      if (!numero.trim()) return 'Escribe el número del talonario.';
      if (talonario.length === 0) return 'Toma al menos una foto del talonario firmado.';
      if (!recibe.trim()) return 'Escribe el nombre de quien recibió el trabajo.';
      if (!conforme) return 'Confirma que el cliente firmó conforme.';
    }
    return null;
  };

  const siguiente = () => {
    const p = problema();
    if (p) return setError(p);
    setError(null);
    setPaso((x) => Math.min(x + 1, pasos.length - 1));
  };
  const atras = () => { setError(null); setPaso((x) => Math.max(0, x - 1)); };

  const informe = [
    trabajo.trim(),
    materiales.trim() && `Materiales: ${materiales.trim()}`,
    terminada && `Talonario N° ${numero.trim()} · recibió ${recibe.trim()} (firmó conforme)`,
  ].filter(Boolean).join('\n');

  const enviar = async () => {
    setError(null);
    const grupos = terminada
      ? [['talonario', talonario], ['antes', antes], ['despues', despues]]
      : [['visita', evidencia]];
    const total = grupos.reduce((n, [, l]) => n + l.length, 0);
    let hechas = 0;
    try {
      const keys = {};
      for (const [tipo, lista] of grupos) {
        keys[tipo] = [];
        for (const [i, f] of lista.entries()) {
          setAvance(`Subiendo foto ${hechas + 1} de ${total}…`);
          keys[tipo].push(await subirFoto(await comprimir(f.file, `${tipo}-${i + 1}`)));
          hechas++;
        }
      }
      setAvance('Guardando cierre…');
      const [firmaKey, ...otrosTalonarios] = keys.talonario || [];
      const r = await api.cerrarVisita(visita.id, {
        resultado,
        informe: informe.slice(0, 2000),
        evidencia: [...otrosTalonarios, ...(keys.antes || []), ...(keys.despues || []), ...(keys.visita || [])],
        firmaKey,
      });
      const texto = terminada
        ? 'Visita cerrada. Postventa y el cliente recibieron el respaldo con tus fotos y el talonario.'
        : r?.id && r.id !== visita.id
          ? `Listo. Se le ofreció al cliente una nueva hora: ${diaLargo(r.fecha)} a las ${r.hora}.`
          : 'Listo. Postventa buscará una nueva hora con el cliente.';
      navegar('/mi-historial', { state: { mensaje: texto } });
    } catch (err) {
      setError(`${err.message} Tus datos siguen aquí: vuelve a intentar.`);
      setAvance(null);
    }
  };

  return (
    <>
      <Tarjeta>
        <div className="visita-resumen">
          <strong>{diaLargo(visita.fecha)} · {visita.hora}</strong> — {visita.direccion} {visita.unidad}
          <div className="sutil">{visita.cliente || 'Cliente'} · {visita.descripcion || visita.notas}</div>
        </div>
        <ol className="pasos-cierre" aria-label="Pasos del cierre">
          {pasos.map((p, i) => (
            <li key={p} className={i === paso ? 'actual' : i < paso ? 'hecho' : ''} aria-current={i === paso ? 'step' : undefined}>
              <span className="paso-num">{i < paso ? '✓' : i + 1}</span>{p}
            </li>
          ))}
        </ol>
      </Tarjeta>

      <Tarjeta titulo={`${paso + 1}. ${nombrePaso}`}>
        <div className="formulario">
          {nombrePaso === 'Resultado' && (
            <div className="opciones-resultado" role="radiogroup" aria-label="Resultado de la visita">
              {RESULTADOS.map(([valor, titulo, ayuda]) => (
                <button key={valor} type="button" role="radio" aria-checked={resultado === valor}
                  className={`opcion-resultado ${resultado === valor ? 'elegido' : ''}`} onClick={() => setResultado(valor)}>
                  <strong>{titulo}</strong>
                  <span className="sutil">{ayuda}</span>
                </button>
              ))}
            </div>
          )}

          {(nombrePaso === 'Trabajo' || nombrePaso === 'Detalle') && (
            <>
              <label>
                {terminada ? 'Qué hiciste' : resultado === 'ausente' ? 'Qué pasó al llegar' : 'Por qué debes volver y qué falta'}
                <textarea rows={4} maxLength={1500} value={trabajo} onChange={(e) => setTrabajo(e.target.value)}
                  placeholder={terminada ? 'Ej.: cambié el flexible del lavamanos y probé que no gotee.' : resultado === 'ausente' ? 'Ej.: toqué el timbre 3 veces y llamé al 9 1234 5678, sin respuesta.' : 'Ej.: el sello del WC está roto; vuelvo con el repuesto.'} />
              </label>
              {resultado !== 'ausente' && (
                <label>Materiales o repuestos (opcional)<input value={materiales} maxLength={300} onChange={(e) => setMateriales(e.target.value)} placeholder="Ej.: flexible 40 cm, teflón" /></label>
              )}
            </>
          )}

          {nombrePaso === 'Fotos' && (terminada ? (
            <>
              <SelectorFotos tipo="antes" titulo="Antes del trabajo" ayuda="Cómo encontraste el problema." fotos={antes} setFotos={setAntes} />
              <SelectorFotos tipo="despues" titulo="Trabajo terminado" ayuda="Que se vea bien la reparación." fotos={despues} setFotos={setDespues} obligatorio />
            </>
          ) : (
            <SelectorFotos tipo="visita" titulo="Evidencia de la visita" ayuda={resultado === 'ausente' ? 'Foto de la puerta o del acceso, para el respaldo.' : 'Lo que falta reparar.'} fotos={evidencia} setFotos={setEvidencia} />
          ))}

          {nombrePaso === 'Talonario' && (
            <>
              <label>Número del talonario<input inputMode="numeric" value={numero} maxLength={20} onChange={(e) => setNumero(e.target.value)} placeholder="Ej.: 004512" /></label>
              <SelectorFotos tipo="talonario" titulo="Foto del talonario firmado" ayuda="Que se lean el número, la fecha y la firma. Puedes tomar hasta 3 (por ejemplo, original y copia)." fotos={talonario} setFotos={setTalonario} obligatorio />
              <label>Nombre de quien recibió<input value={recibe} maxLength={80} onChange={(e) => setRecibe(e.target.value)} placeholder={visita.cliente || 'Nombre y apellido'} /></label>
              <label className="casilla-texto">
                <input type="checkbox" checked={conforme} onChange={(e) => setConforme(e.target.checked)} />
                El cliente revisó el trabajo y firmó conforme en el talonario.
              </label>
            </>
          )}

          {nombrePaso === 'Revisar' && (
            <dl className="revision-cierre">
              <dt>Resultado</dt><dd>{RESULTADOS.find(([v]) => v === resultado)[1]}</dd>
              <dt>Informe</dt><dd className="informe-texto">{informe}</dd>
              <dt>Fotos</dt>
              <dd>{terminada ? `${antes.length} antes · ${despues.length} terminado · ${talonario.length} del talonario` : `${evidencia.length} de evidencia`}</dd>
              {!terminada && <dt>Qué pasa ahora</dt>}
              {!terminada && <dd>Se le ofrecerá al cliente tu siguiente hora libre y postventa recibirá el aviso.</dd>}
            </dl>
          )}

          {error && <p className="error" role="alert">{error}</p>}
          {avance && <p role="status" className="sutil">{avance}</p>}
          <div className="acciones">
            {paso > 0 && <button type="button" className="boton secundario" disabled={Boolean(avance)} onClick={atras}>Atrás</button>}
            {nombrePaso !== 'Revisar'
              ? <button type="button" className="boton" onClick={siguiente}>Siguiente</button>
              : <button type="button" className="boton" disabled={Boolean(avance)} onClick={enviar}>{avance ? 'Enviando…' : 'Enviar cierre'}</button>}
          </div>
        </div>
      </Tarjeta>
    </>
  );
}
