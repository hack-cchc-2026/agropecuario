import { useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Categoria, Estado, Insignia, Kpi, Pagina, Responsable, Tarjeta, fechaCorta } from '../../components/ui.jsx';
import DetalleReclamo from '../../components/DetalleReclamo.jsx';

// Finanzas de postventa. Los datos salen de la vista finanzas_reclamos:
// una fila por reclamo con decisión, con el pagador y la regla que lo decidió.

export const PAGADORES = {
  inmobiliaria: 'Inmobiliaria',
  constructora: 'Constructora',
  subcontratista: 'Subcontratista',
  propietario: 'Propietario',
};
const ESTADOS_GASTO = { por_aprobar: 'Por aprobar', aprobado: 'Aprobado', enviado: 'Enviado a finanzas', pagado: 'Pagado' };
const SIGUIENTE = { por_aprobar: 'aprobado', aprobado: 'enviado', enviado: 'pagado' };
const ACCION = { por_aprobar: 'Aprobar', aprobado: 'Enviar a finanzas', enviado: 'Marcar pagado' };

const clp = (n) => (n == null ? '—' : `$${Number(n).toLocaleString('es-CL')}`);
const monto = (f) => f.costoReal ?? f.costoEstimado;

function useFinanzas(pagador) {
  return useCarga(() => api.finanzas(pagador ? { pagador } : {}), [pagador]);
}

function Pagador({ valor }) {
  return <span className={`insignia pagador-${valor}`}>{PAGADORES[valor] || valor}</span>;
}

function GastoEstado({ valor }) {
  const tono = { por_aprobar: 'aviso', aprobado: 'info', enviado: 'info', pagado: 'ok' }[valor] || 'neutro';
  return <span className={`insignia insignia-${tono}`}>{ESTADOS_GASTO[valor] || valor}</span>;
}

// ------------------------------------------------------------ Quién paga

export function QuienPaga() {
  const [pagador, setPagador] = useState('');
  const [abierto, setAbierto] = useState(null);
  const [error, setError] = useState('');
  const { datos, error: errCarga, cargando, recargar } = useFinanzas(pagador);

  const fijar = async (f, valor) => {
    setError('');
    try {
      await api.actualizarFinanzas(f.decisionId, { pagadorManual: valor === f.pagador && !f.regla.startsWith('Asignado') ? null : valor });
      recargar();
    } catch (e) { setError(e.message); }
  };

  return (
    <Pagina
      titulo="Quién paga cada reparación"
      subtitulo="Responsable del costo de cada reclamo y la regla que lo decidió. Postventa puede corregirlo."
      acciones={
        <select value={pagador} onChange={(e) => setPagador(e.target.value)} aria-label="Pagador">
          <option value="">Todos los pagadores</option>
          {Object.entries(PAGADORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      }
    >
      <ul className="reglas">
        <li><b>Propietario</b>: mantención del manual, mal uso o garantía vencida.</li>
        <li><b>Inmobiliaria</b>: retoques de terminación dentro de garantía.</li>
        <li><b>Subcontratista</b>: falla de su especialidad; la inmobiliaria repite el costo.</li>
        <li><b>Constructora</b>: el resto de la obra dentro de garantía.</li>
      </ul>
      {error && <p className="error">{error}</p>}
      <Estado cargando={cargando} error={errCarga} vacio={datos?.length === 0 && 'Sin reclamos con decisión.'}>
        <table className="tabla">
          <thead><tr><th>ID</th><th>Vivienda</th><th>Reclamo</th><th>Categoría</th><th>Pagador</th><th>Regla</th><th>Costo</th></tr></thead>
          <tbody>
            {datos?.map((f) => (
              <tr key={f.decisionId}>
                <td><button className="enlace mono" onClick={() => setAbierto(f.solicitudId)}>{f.solicitudId}</button></td>
                <td>{f.viviendaCodigo}</td>
                <td className="celda-texto">{f.descripcion}</td>
                <td><Categoria valor={f.categoria} /></td>
                <td>
                  <select className="select-chico" value={f.pagador} onChange={(e) => fijar(f, e.target.value)} aria-label={`Pagador de ${f.solicitudId}`}>
                    {Object.entries(PAGADORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </td>
                <td className="sutil celda-texto">{f.regla}</td>
                <td className="num">{clp(monto(f))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Estado>
      {abierto && <DetalleReclamo id={abierto} onCerrar={() => setAbierto(null)} />}
    </Pagina>
  );
}

// ------------------------------------------------- Gasto de la inmobiliaria

export function Gasto() {
  const { datos, error: errCarga, cargando, recargar } = useFinanzas('inmobiliaria');
  const [editando, setEditando] = useState({});
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState(null);

  const guardar = async (f, cambios) => {
    setError('');
    try { await api.actualizarFinanzas(f.decisionId, cambios); recargar(); } catch (e) { setError(e.message); }
  };

  const totales = useMemo(() => {
    const t = { por_aprobar: 0, aprobado: 0, enviado: 0, pagado: 0 };
    (datos || []).forEach((f) => { t[f.gastoEstado] += monto(f) || 0; });
    return t;
  }, [datos]);

  return (
    <Pagina titulo="Gasto de la inmobiliaria" subtitulo="Reclamos que paga la inmobiliaria: costo real y aprobación del gasto.">
      <div className="kpis">
        {Object.entries(ESTADOS_GASTO).map(([k, t]) => <Kpi key={k} etiqueta={t} valor={clp(totales[k])} />)}
      </div>
      {error && <p className="error">{error}</p>}
      <Estado cargando={cargando} error={errCarga} vacio={datos?.length === 0 && 'La inmobiliaria no tiene gastos.'}>
        <table className="tabla">
          <thead><tr><th>ID</th><th>Vivienda</th><th>Reclamo</th><th>Estimado</th><th>Costo real</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {datos?.map((f) => {
              const valor = editando[f.decisionId] ?? (f.costoReal ?? '');
              return (
                <tr key={f.decisionId}>
                  <td><button className="enlace mono" onClick={() => setAbierto(f.solicitudId)}>{f.solicitudId}</button></td>
                  <td>{f.viviendaCodigo}</td>
                  <td className="celda-texto">{f.descripcion}</td>
                  <td className="num">{clp(f.costoEstimado)}</td>
                  <td>
                    <input className="input-monto" inputMode="numeric" value={valor} placeholder="—"
                      aria-label={`Costo real de ${f.solicitudId}`}
                      onChange={(e) => setEditando({ ...editando, [f.decisionId]: e.target.value.replace(/\D/g, '') })}
                      onBlur={() => {
                        if (editando[f.decisionId] === undefined) return;
                        guardar(f, { costoReal: editando[f.decisionId] || null });
                        setEditando(({ [f.decisionId]: _, ...resto }) => resto);
                      }} />
                  </td>
                  <td><GastoEstado valor={f.gastoEstado} /></td>
                  <td>
                    {SIGUIENTE[f.gastoEstado] && (
                      <button className="boton secundario chico" onClick={() => guardar(f, { gastoEstado: SIGUIENTE[f.gastoEstado] })}>
                        {ACCION[f.gastoEstado]}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Estado>
      {abierto && <DetalleReclamo id={abierto} onCerrar={() => setAbierto(null)} />}
    </Pagina>
  );
}

// ----------------------------------------------------- Expediente de pago

export function Expediente() {
  const { datos, error, cargando } = useFinanzas('');
  const [id, setId] = useState('');
  const conCosto = (datos || []).filter((f) => f.pagador !== 'propietario');
  const elegido = id || conCosto[0]?.solicitudId;
  const exp = useCarga(() => (elegido ? api.expediente(elegido) : Promise.resolve(null)), [elegido]);
  const e = exp.datos;
  const s = e?.solicitud;

  return (
    <Pagina
      titulo="Expediente de pago"
      subtitulo="Todo lo que finanzas necesita para pagar o repetir un reclamo, con su evidencia."
      acciones={
        <>
          <select value={elegido || ''} onChange={(ev) => setId(ev.target.value)} aria-label="Reclamo">
            {conCosto.map((f) => <option key={f.solicitudId} value={f.solicitudId}>{f.solicitudId} · {f.viviendaCodigo}</option>)}
          </select>
          {e && <button className="boton secundario" onClick={() => window.print()}>Imprimir</button>}
        </>
      }
    >
      <Estado cargando={cargando || exp.cargando} error={error || exp.error} vacio={conCosto.length === 0 && 'Sin reclamos con costo.'}>
        {e && (
          <div className="expediente">
            <Tarjeta titulo="Reclamo">
              <dl className="datos">
                <dt>ID</dt><dd className="mono">{e.solicitudId}</dd>
                <dt>Vivienda</dt><dd>{e.viviendaCodigo} · {e.proyectoNombre}</dd>
                <dt>Reportado</dt><dd>{fechaCorta(e.creadaEn)}</dd>
                <dt>Descripción</dt><dd>{e.descripcion}</dd>
                <dt>Estado</dt><dd><Insignia valor={e.estadoSolicitud} /></dd>
              </dl>
            </Tarjeta>
            <Tarjeta titulo="Decisión y respaldo">
              <dl className="datos">
                <dt>Categoría</dt><dd><Categoria valor={e.categoria} /></dd>
                <dt>Garantía</dt><dd>{e.cubierta ? `Cubierta hasta el ${fechaCorta(e.venceGarantia)}` : 'No cubierta'}</dd>
                <dt>Motivo</dt><dd>{e.motivo}</dd>
                {e.cita && <><dt>Cita</dt><dd className="cita">Manual del propietario, pág. {e.cita.pagina}: «{e.cita.texto}»</dd></>}
              </dl>
            </Tarjeta>
            <Tarjeta titulo="Orden de trabajo">
              {s?.orden ? (
                <dl className="datos">
                  <dt>Orden</dt><dd className="mono">{s.orden.id}</dd>
                  <dt>Responsable</dt><dd><Responsable valor={s.orden.responsable} /></dd>
                  <dt>{s.orden.fechaVisita ? 'Fecha de visita' : 'Fecha orientativa'}</dt>
                  <dd>{fechaCorta(s.orden.fechaVisita || s.orden.fechaPropuesta)}{!s.orden.fechaVisita && <span className="sutil"> (no reserva una visita)</span>}</dd>
                  <dt>Estado</dt><dd><Insignia valor={s.orden.estado} /></dd>
                  {s.orden.observaciones && <><dt>Observaciones</dt><dd>{s.orden.observaciones}</dd></>}
                </dl>
              ) : <p className="sutil">Sin orden de trabajo.</p>}
              <div className="evidencias">
                {s?.fotoUrl && <img className="evidencia" src={s.fotoUrl} alt="Foto del reporte" />}
                {s?.orden?.fotoCierreUrl && <img className="evidencia" src={s.orden.fotoCierreUrl} alt="Foto de cierre" />}
                {!s?.fotoUrl && !s?.orden?.fotoCierreUrl && <p className="sutil">Sin fotos adjuntas.</p>}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Pago">
              <dl className="datos">
                <dt>Pagador</dt><dd><Pagador valor={e.pagador} /></dd>
                <dt>Regla</dt><dd>{e.regla}</dd>
                <dt>Estimado</dt><dd>{clp(e.costoEstimado)}</dd>
                <dt>Costo real</dt><dd><b>{clp(e.costoReal)}</b></dd>
                <dt>Estado</dt><dd><GastoEstado valor={e.gastoEstado} /></dd>
              </dl>
            </Tarjeta>
          </div>
        )}
      </Estado>
    </Pagina>
  );
}

// ------------------------------------------------------ Resumen de costos

const mes = (iso) => iso?.slice(0, 7);
const NOMBRE_MES = (ym) => new Date(`${ym}-15`).toLocaleDateString('es-CL', { month: 'short', year: 'numeric' });

export function ResumenCostos() {
  const { datos, error, cargando } = useFinanzas('');

  const r = useMemo(() => {
    const filas = (datos || []).filter((f) => monto(f) != null);
    const porPagador = {};
    const porProyecto = {};
    const porMes = {};
    filas.forEach((f) => {
      const m = monto(f);
      porPagador[f.pagador] = (porPagador[f.pagador] || 0) + m;
      porProyecto[f.proyectoNombre] = (porProyecto[f.proyectoNombre] || 0) + m;
      porMes[mes(f.creadaEn)] = (porMes[mes(f.creadaEn)] || 0) + m;
    });
    const total = filas.reduce((a, f) => a + monto(f), 0);
    const desvio = filas.filter((f) => f.costoReal != null && f.costoEstimado)
      .reduce((a, f) => a + (f.costoReal - f.costoEstimado), 0);
    return { total, porPagador, porProyecto, porMes, desvio, n: filas.length, sinCosto: (datos || []).length - filas.length };
  }, [datos]);

  const Barras = ({ datos: d, etiqueta = (k) => k, cronologico = false }) => {
    const max = Math.max(...Object.values(d), 1);
    return (
      <div className="barras">
        {Object.entries(d).sort(cronologico ? (a, b) => a[0].localeCompare(b[0]) : (a, b) => b[1] - a[1]).map(([k, v]) => (
          <div key={k} className="barra-fila">
            <span className="barra-etiqueta">{etiqueta(k)}</span>
            <span className="barra-pista"><span className="barra-relleno" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span className="num">{clp(v)}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <Pagina titulo="Costos" subtitulo="Costo de postventa por responsable, proyecto y mes (costo real, o estimado si aún no existe).">
      <Estado cargando={cargando} error={error} vacio={datos?.length === 0 && 'Sin datos.'}>
        <div className="kpis">
          <Kpi etiqueta="Costo total" valor={clp(r.total)} nota={`${r.n} reclamos con costo`} />
          <Kpi etiqueta="Asume la inmobiliaria" valor={clp(r.porPagador.inmobiliaria || 0)} />
          <Kpi etiqueta="Repetible a terceros" valor={clp((r.porPagador.constructora || 0) + (r.porPagador.subcontratista || 0))} nota="Constructora y subcontratistas" />
          <Kpi etiqueta="Desvío real vs. estimado" valor={`${r.desvio >= 0 ? '+' : ''}${clp(r.desvio)}`} />
        </div>
        <div className="rejilla-2">
          <Tarjeta titulo="Por responsable"><Barras datos={r.porPagador} etiqueta={(k) => PAGADORES[k] || k} /></Tarjeta>
          <Tarjeta titulo="Por proyecto"><Barras datos={r.porProyecto} /></Tarjeta>
        </div>
        <Tarjeta titulo="Por mes">
          <Barras datos={r.porMes} etiqueta={NOMBRE_MES} cronologico />
        </Tarjeta>
        {r.sinCosto > 0 && <p className="sutil">{r.sinCosto} reclamos los paga el propietario o aún no tienen costo y no suman.</p>}
      </Estado>
    </Pagina>
  );
}
