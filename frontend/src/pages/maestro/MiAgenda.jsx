import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { DIAS_HABILES, Etiqueta, HORAS, TONO_VISITA, diaLargo } from '../../lib/formato.js';
import { pasoVisita } from '../../lib/flujoReclamo.js';
import { grupoFoto, GRUPOS_FOTO } from './fotos.js';

// Ventanas del maestro: Hoy, Próximas, Cerrar visita (CerrarVisita.jsx), Historial y Disponibilidad.

export const hoyIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const mapa = (v) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.direccion || ''} ${v.unidad || ''}`)}`;
const telefono = (t) => (t || '').replace(/[^+0-9]/g, '');
export const porCerrar = (v) => v.estado === 'agendada' && v.fecha <= hoyIso();

function TarjetaVisita({ v, acciones = true }) {
  return (
    <li className={`visita-maestro ${v.urgente ? 'urgente' : ''}`}>
      <div className="visita-maestro-hora">
        <strong>{v.hora}</strong>
        <span className="sutil">{diaLargo(v.fecha)}</span>
      </div>
      <div className="visita-maestro-cuerpo">
        <div className="cola-cabeza">
          {v.urgente && <Etiqueta tono="mal">urgente</Etiqueta>}
          <Etiqueta tono={TONO_VISITA[v.estado]}>{pasoVisita(v).estado}</Etiqueta>
          {v.solicitudId && <span className="mono sutil">{v.solicitudId}</span>}
        </div>
        <strong>{v.direccion} {v.unidad}</strong>
        <span>{v.descripcion || v.notas || 'Revisión'}</span>
        <span className="sutil">{v.cliente || 'Cliente'}{v.telefono ? ` · ${v.telefono}` : ''}</span>
        {v.estado === 'propuesta' && <span className="sutil">Aún falta que el cliente acepte la hora.</span>}
        {acciones && (
          <div className="acciones">
            {v.telefono && <a className="boton chico secundario" href={`tel:${telefono(v.telefono)}`}>Llamar al cliente</a>}
            <a className="boton chico secundario" href={mapa(v)} target="_blank" rel="noreferrer">Cómo llegar</a>
            {porCerrar(v) && <Link className="boton chico" to={`/cerrar-visita?visitaId=${encodeURIComponent(v.id)}`}>Cerrar visita</Link>}
          </div>
        )}
      </div>
    </li>
  );
}

function useVisitas() {
  return useCarga(() => api.visitas(), [], 30000);
}

export default function Hoy() {
  const { datos, error, cargando, recargar } = useVisitas();
  const lista = datos || [];
  const hoy = lista.filter((v) => v.fecha === hoyIso() && ['propuesta', 'agendada'].includes(v.estado));
  const atrasadas = lista.filter((v) => porCerrar(v) && v.fecha < hoyIso());
  const realizadasHoy = lista.filter((v) => v.fecha === hoyIso() && v.estado === 'realizada').length;
  return (
    <Pagina titulo="Mis visitas de hoy" subtitulo={`${diaLargo(hoyIso())}. Llama al cliente si vas atrasado y cierra cada visita apenas termines.`}>
      <div className="kpis-maestro">
        <div className="kpi-mini"><strong>{hoy.length}</strong><span>por hacer hoy</span></div>
        <div className="kpi-mini"><strong>{realizadasHoy}</strong><span>cerradas hoy</span></div>
        <div className={`kpi-mini ${atrasadas.length ? 'alerta' : ''}`}><strong>{atrasadas.length}</strong><span>sin cerrar de días anteriores</span></div>
      </div>
      {atrasadas.length > 0 && (
        <Tarjeta titulo="Visitas pasadas sin cerrar">
          <ul className="lista-maestro">{atrasadas.map((v) => <TarjetaVisita key={v.id} v={v} />)}</ul>
        </Tarjeta>
      )}
      <Tarjeta titulo="Hoy">
        <Estado cargando={cargando} error={error} reintentar={recargar} vacio={hoy.length === 0 && 'No tienes visitas hoy. Revisa Próximas visitas.'}>
          <ul className="lista-maestro">{hoy.map((v) => <TarjetaVisita key={v.id} v={v} />)}</ul>
        </Estado>
      </Tarjeta>
    </Pagina>
  );
}

export function Proximas() {
  const { datos, error, cargando, recargar } = useVisitas();
  const lista = (datos || []).filter((v) => ['propuesta', 'agendada'].includes(v.estado) && v.fecha > hoyIso());
  const dias = [...new Set(lista.map((v) => v.fecha))];
  return (
    <Pagina titulo="Próximas visitas" subtitulo="Tu semana, día por día. Las visitas propuestas aún esperan que el cliente acepte.">
      <Estado cargando={cargando} error={error} reintentar={recargar} vacio={lista.length === 0 && 'No tienes visitas en los próximos días.'}>
        {dias.map((d) => (
          <Tarjeta key={d} titulo={`${diaLargo(d)} · ${lista.filter((v) => v.fecha === d).length} visita(s)`}>
            <ul className="lista-maestro">{lista.filter((v) => v.fecha === d).map((v) => <TarjetaVisita key={v.id} v={v} />)}</ul>
          </Tarjeta>
        ))}
      </Estado>
    </Pagina>
  );
}

const TEXTO_RESULTADO = { terminada: 'Trabajo terminado', ausente: 'No había nadie', reagendar: 'Debe volver' };

function FotosVisita({ id }) {
  const fotos = useCarga(() => api.fotosVisita(id), [id]);
  return (
    <Estado cargando={fotos.cargando} error={fotos.error} reintentar={fotos.recargar} vacio={(fotos.datos || []).length === 0 && 'Esta visita no tiene fotos.'}>
      {GRUPOS_FOTO.map(([g, titulo]) => {
        const lista = (fotos.datos || []).filter((f) => grupoFoto(f.key) === g);
        if (!lista.length) return null;
        return (
          <div key={g} className="fotos-grupo">
            <h4>{titulo}</h4>
            <div className="cierre-fotos grandes">
              {lista.map((f) => (f.url && f.url !== 'null'
                ? <a key={f.key} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={titulo} /></a>
                : <span key={f.key} className="foto-sin-vista">{f.key.split('/').pop()}</span>))}
            </div>
          </div>
        );
      })}
    </Estado>
  );
}

export function Historial() {
  const { datos, error, cargando, recargar } = useVisitas();
  const [abierta, setAbierta] = useState(null);
  const mensaje = useLocation().state?.mensaje;
  const lista = (datos || []).filter((v) => ['realizada', 'cancelada'].includes(v.estado))
    .sort((a, b) => `${b.fecha}${b.hora}`.localeCompare(`${a.fecha}${a.hora}`));
  return (
    <Pagina titulo="Historial de visitas" subtitulo="Lo que cerraste, con tu informe, las fotos y el talonario firmado.">
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      <Estado cargando={cargando} error={error} reintentar={recargar} vacio={lista.length === 0 && 'Aún no has cerrado visitas.'}>
        <ul className="lista-maestro">
          {lista.map((v) => (
            <li key={v.id} className="visita-maestro">
              <div className="visita-maestro-hora"><strong>{v.hora}</strong><span className="sutil">{diaLargo(v.fecha)}</span></div>
              <div className="visita-maestro-cuerpo">
                <div className="cola-cabeza">
                  <Etiqueta tono={v.resultado === 'terminada' || v.estado === 'realizada' ? 'ok' : 'aviso'}>{TEXTO_RESULTADO[v.resultado] || v.estado}</Etiqueta>
                  {v.firmaKey && <Etiqueta tono="ok">talonario firmado</Etiqueta>}
                </div>
                <strong>{v.direccion} {v.unidad}</strong>
                {(v.informe || v.notas) && <p className="informe-texto">{v.informe || v.notas}</p>}
                <div className="acciones">
                  <button type="button" className="boton chico secundario" aria-expanded={abierta === v.id} onClick={() => setAbierta(abierta === v.id ? null : v.id)}>
                    {abierta === v.id ? 'Ocultar fotos' : 'Ver fotos y talonario'}
                  </button>
                </div>
                {abierta === v.id && <FotosVisita id={v.id} />}
              </div>
            </li>
          ))}
        </ul>
      </Estado>
    </Pagina>
  );
}

export function MiDisponibilidad() {
  return (
    <Pagina titulo="Mi disponibilidad" subtitulo="Marca los bloques en que puedes atender. Postventa solo te asigna visitas en esos horarios.">
      <Disponibilidad />
    </Pagina>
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
