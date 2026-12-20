import { useEffect, useState } from 'react';
import { api, subirFoto } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { DIAS_HABILES, Etiqueta, HORAS, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita } from '../../lib/flujoReclamo.js';

// Maestro: sus visitas (próximas e historial) y su disponibilidad semanal.
export default function MiAgenda() {
  const { datos, error, cargando, recargar } = useCarga(() => api.visitas(), [], 30000);
  const [abierta, setAbierta] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const lista = datos || [];
  const proximas = lista.filter((v) => ['propuesta', 'agendada'].includes(v.estado));
  const historial = lista.filter((v) => ['realizada', 'cancelada'].includes(v.estado));

  return (
    <Pagina titulo="Mis visitas" subtitulo="Al terminar cada visita, ciérrala aquí: qué hiciste, fotos del trabajo y la foto del talonario firmado por el cliente. Si no había nadie o debes volver, se le ofrece otra hora.">
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      <Tarjeta titulo="Visitas pendientes de realizar">
        <Estado cargando={cargando} error={error} reintentar={recargar} vacio={proximas.length === 0 && 'No tienes visitas agendadas.'}>
          <ul className="lista-visitas">
            {proximas.map((v) => (
              <li key={v.id} className={v.urgente ? 'urgente' : ''}>
                <div>
                  <strong>{diaLargo(v.fecha)} · {v.hora}</strong> — {v.direccion} {v.unidad}
                  {v.solicitudId && <div className="mono sutil">Reclamo {v.solicitudId}</div>}
                  <div className="sutil">
                    {[v.cliente || 'Cliente', v.telefono, v.descripcion].filter(Boolean).join(' · ')}
                  </div>
                  {v.notas && <div className="sutil">Notas: {v.notas}</div>}
                  <div className="sutil">{pasoVisita(v).siguiente}</div>
                </div>
                <div className="acciones">
                  {v.urgente && <Etiqueta tono="mal">urgente</Etiqueta>}
                  <Etiqueta tono={TONO_VISITA[v.estado]}>{pasoVisita(v).estado}</Etiqueta>
                  {v.estado === 'agendada' && abierta !== v.id && (
                    <button className="boton chico" onClick={() => { setAbierta(v.id); setMensaje(null); }}>Cerrar visita</button>
                  )}
                </div>
                {abierta === v.id && (
                  <CierreVisita
                    visita={v}
                    alCancelar={() => setAbierta(null)}
                    alCerrar={(texto) => { setAbierta(null); setMensaje(texto); recargar(); }}
                  />
                )}
              </li>
            ))}
          </ul>
        </Estado>
      </Tarjeta>

      <Disponibilidad />

      {historial.length > 0 && (
        <Tarjeta titulo="Historial">
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Dirección</th><th>Estado</th><th>Informe</th></tr></thead>
            <tbody>
              {historial.map((v) => (
                <tr key={v.id}>
                  <td>{diaLargo(v.fecha)} {v.hora}</td>
                  <td>{v.direccion} {v.unidad}</td>
                  <td><Etiqueta tono={TONO_VISITA[v.estado]}>{v.estado}</Etiqueta></td>
                  <td className="sutil">{v.informe || v.notas || '—'}{v.firmaKey ? ' · talonario firmado' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      )}
    </Pagina>
  );
}

const RESULTADOS = [
  ['terminada', 'Trabajo terminado'],
  ['ausente', 'No había nadie'],
  ['reagendar', 'Debo volver'],
];

// Cierre en terreno: resultado, informe, fotos del trabajo y foto del talonario firmado.
function CierreVisita({ visita, alCancelar, alCerrar }) {
  const [resultado, setResultado] = useState('terminada');
  const [informe, setInforme] = useState('');
  const [fotos, setFotos] = useState([]);
  const [firma, setFirma] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const vista = (f) => URL.createObjectURL(f);

  const enviar = async (e) => {
    e.preventDefault();
    setError(null);
    if (informe.trim().length < 5) return setError('Escribe qué hiciste (al menos 5 caracteres).');
    if (resultado === 'terminada' && !firma) return setError('Falta la foto del talonario firmado por el cliente.');
    setEnviando(true);
    try {
      const evidencia = [];
      for (const f of fotos.slice(0, 6)) evidencia.push(await subirFoto(f));
      const firmaKey = resultado === 'terminada' ? await subirFoto(firma) : undefined;
      const r = await api.cerrarVisita(visita.id, { resultado, informe: informe.trim(), evidencia, firmaKey });
      alCerrar(resultado === 'terminada'
        ? 'Visita cerrada. Postventa y el cliente recibieron el respaldo.'
        : r?.id && r.id !== visita.id
          ? `Listo. Se le ofreció al cliente una nueva hora: ${diaLargo(r.fecha)} a las ${r.hora}.`
          : 'Listo. Postventa buscará una nueva hora con el cliente.');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form noValidate className="cierre-visita formulario" onSubmit={enviar} aria-label={`Cerrar visita del ${diaLargo(visita.fecha)}`}>
      <div className="cierre-opciones" role="radiogroup" aria-label="Resultado de la visita">
        {RESULTADOS.map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            aria-checked={resultado === valor}
            className={`boton chico ${resultado === valor ? '' : 'secundario'}`}
            onClick={() => setResultado(valor)}
          >
            {texto}
          </button>
        ))}
      </div>
      <label>
        {resultado === 'terminada' ? 'Qué hiciste' : resultado === 'ausente' ? 'Qué pasó (ej.: toqué el timbre y llamé, nadie respondió)' : 'Por qué debes volver'}
        <textarea rows={3} value={informe} onChange={(e) => setInforme(e.target.value)} maxLength={2000} />
      </label>
      <label>
        Fotos del trabajo (hasta 6)
        <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setFotos([...e.target.files].slice(0, 6))} />
      </label>
      {fotos.length > 0 && <div className="cierre-fotos">{fotos.map((f) => <img key={f.name + f.size} src={vista(f)} alt={`Foto ${f.name}`} />)}</div>}
      {resultado === 'terminada' && (
        <label>
          Foto del talonario firmado por el cliente
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setFirma(e.target.files[0] || null)} />
        </label>
      )}
      {firma && resultado === 'terminada' && <div className="cierre-fotos"><img src={vista(firma)} alt="Talonario firmado" /></div>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="acciones">
        <button className="boton" disabled={enviando}>{enviando ? 'Enviando…' : 'Guardar cierre'}</button>
        <button type="button" className="boton secundario" onClick={alCancelar}>Volver</button>
      </div>
    </form>
  );
}

// Grilla lunes a viernes × 4 bloques. El maestro (o postventa) marca cuándo puede atender.
export function Disponibilidad({ maestroId, titulo = 'Mi disponibilidad semanal' }) {
  const { usuario } = useAuth();
  const id = maestroId || usuario.id;
  const [marcados, setMarcados] = useState(null);
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    setMarcados(null);
    api.disponibilidad(id)
      .then((l) => setMarcados(new Set(l.map((b) => `${b.diaSemana}|${b.hora}`))))
      .catch((e) => setEstado(e.message));
  }, [id]);

  const alternar = (clave) => {
    const s = new Set(marcados);
    if (s.has(clave)) s.delete(clave);
    else s.add(clave);
    setMarcados(s);
    setEstado(null);
  };

  const guardar = async () => {
    const bloques = [...marcados].map((k) => {
      const [d, h] = k.split('|');
      return { diaSemana: Number(d), hora: h };
    });
    try {
      await api.guardarDisponibilidad(id, bloques);
      setEstado('Disponibilidad guardada');
    } catch (e) {
      setEstado(e.message);
    }
  };

  return (
    <Tarjeta titulo={titulo}>
      {!marcados ? <p className="sutil">{estado || 'Cargando…'}</p> : (
        <>
          <table className="tabla disponibilidad">
            <thead><tr><th>Hora</th>{DIAS_HABILES.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>
              {HORAS.map((h) => (
                <tr key={h}>
                  <td>{h}</td>
                  {DIAS_HABILES.map((d, i) => {
                    const clave = `${i + 1}|${h}`;
                    return (
                      <td key={d}>
                        <label className="casilla">
                          <input type="checkbox" checked={marcados.has(clave)} onChange={() => alternar(clave)} aria-label={`${d} ${h}`} />
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="acciones">
            <button className="boton" onClick={guardar}>Guardar disponibilidad</button>
            {estado && <span className={estado.startsWith('Disponibilidad') ? 'ok-texto' : 'error'}>{estado}</span>}
          </div>
        </>
      )}
    </Tarjeta>
  );
}
