import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { ROLES } from '../../config.js';
import { config } from '../../config.js';
import { ROLES_ASIGNABLES } from '../../api/usuarios-demo.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { reiniciarMock } from '../../api/mock.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';

// Admin y superadmin: dan acceso a las personas, eligen qué hace cada una y cargan
// su correo y teléfono reales, que es adonde llegan los avisos.
export default function Usuarios() {
  const { usuario, reiniciar } = useAuth();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [viviendas, setViviendas] = useState([]);

  const cargar = () => api.usuarios().then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); api.viviendas().then(setViviendas).catch(() => {}); }, []);
  const nombreVivienda = (id) => {
    const v = viviendas.find((x) => x.id === id);
    return v ? `${v.proyectoNombre} · ${v.codigo}` : null;
  };

  const hacer = async (fn, ok) => {
    setMensaje(null);
    setError(null);
    try {
      const resultado = await fn();
      const aviso = resultado?.avisoInvitacion;
      if (aviso?.estado === 'fallida') setError(`Datos guardados, pero no se envió el correo. ${aviso.detalle}`);
      else if (aviso) setMensaje(aviso.estado === 'simulada' ? `No se envió correo real. ${aviso.detalle}` : 'Resend aceptó el correo de acceso. Revisa la bandeja de entrada y spam.');
      else setMensaje(ok);
      cargar();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  const opciones = ROLES_ASIGNABLES.filter((r) => r !== 'superadmin' || usuario.rol === 'superadmin');
  const maestrosActivos = (lista || []).filter((u) => u.rol === 'maestro' && u.activo !== false).length;

  return (
    <Pagina
      titulo="Personas y accesos"
      subtitulo={config.apiMode === 'mock' ? 'Demo local: personas y accesos guardados en este navegador. Todas las cuentas activas usan la clave pública postllave; no se guardan contraseñas ni se envían invitaciones.' : 'Tú entregas los accesos: agrega a cada persona con su vivienda y le llega un correo de PostLlave para crear su contraseña.'}
      acciones={(
        <>
          <button
            className="boton secundario"
            onClick={() => window.confirm('Se borran los reclamos, visitas y cobros de prueba. Los correos, teléfonos y contraseñas que cargaste se mantienen. ¿Seguir?')
              && hacer(async () => (reiniciar ? reiniciar() : reiniciarMock()), 'La demostración quedó como al inicio')}
          >
            Reiniciar la demostración
          </button>
          <button className="boton" onClick={() => setCreando(!creando)}>{creando ? 'Cerrar' : 'Agregar persona'}</button>
        </>
      )}
    >
      {mensaje && <p className="ok-texto" role="status">{mensaje}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {creando && (
        <NuevoUsuario
          opciones={opciones.filter((r) => r !== 'superadmin')}
          maestrosActivos={maestrosActivos}
          viviendas={viviendas}
          onCrear={(datos) => hacer(() => api.crearUsuario(datos), config.apiMode === 'mock' ? `${datos.nombre} puede entrar en este navegador con su correo y la clave pública postllave` : datos.clave
            ? `${datos.nombre} ya puede entrar con su correo`
            : `Listo. Le enviamos a ${datos.email} el correo para crear su contraseña`).then((ok) => ok && setCreando(false))}
        />
      )}
      <Tarjeta>
        <Estado cargando={!lista && !error} error={!lista && error}>
          <table className="tabla personas" role="table">
            <thead><tr><th>Persona</th><th>Qué hace</th><th>Teléfono</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>
              {(lista || []).map((u) => (editando === u.id ? (
                <tr key={u.id} className="fila-edicion">
                  <td colSpan={4}>
                    <EditarPersona
                      persona={u}
                      viviendas={viviendas}
                      onInvitar={(cambios) => hacer(() => api.editarUsuario(u.id, { ...cambios, invitar: true }), config.apiMode === 'mock' ? 'Invitación simulada; no se envió correo.' : 'Datos guardados. Consulta el resultado del correo en Registro de mensajes.')}
                      onCancelar={() => setEditando(null)}
                      onGuardar={(cambios) => hacer(() => api.editarUsuario(u.id, cambios), `Datos de ${cambios.nombre || u.nombre} guardados`)
                        .then((ok) => ok && setEditando(null))}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={u.id} className={u.activo === false ? 'apagada' : ''}>
                  <td>
                    <strong>{u.nombre}</strong>
                    <div className="sutil">{u.email}{esDemo(u.email) && ' · correo de prueba'}</div>
                    {u.especialidad && <div className="sutil">{u.especialidad}</div>}
                    {u.rol === 'cliente' && (
                      <div className={u.viviendaId ? 'sutil' : 'aviso-aprobacion'}>
                        {nombreVivienda(u.viviendaId) || (u.viviendaId ? u.viviendaId : 'Sin vivienda asignada: edítalo para asignarla')}
                      </div>
                    )}
                  </td>
                  <td>
                    <select
                      value={u.rol}
                      disabled={u.id === usuario.id}
                      onChange={(e) => hacer(() => api.cambiarRol(u.id, e.target.value), `${u.nombre} ahora es ${ROLES[e.target.value]?.etiqueta}`)}
                      aria-label={`Qué hace ${u.nombre}`}
                    >
                      {(opciones.includes(u.rol) ? opciones : [u.rol, ...opciones]).map((r) => (
                        <option key={r} value={r}>{ROLES[r]?.etiqueta || r}</option>
                      ))}
                    </select>
                  </td>
                  <td>{u.telefono || <span className="sutil">Sin teléfono</span>}</td>
                  <td>
                    <span className="acciones">
                      <button className="boton chico" onClick={() => setEditando(u.id)}>Editar datos</button>
                      {u.id !== usuario.id && (
                        <button
                          className="boton chico secundario"
                          onClick={() => hacer(() => api.editarUsuario(u.id, { activo: u.activo === false }), u.activo === false ? `${u.nombre} puede volver a entrar` : `${u.nombre} ya no puede entrar`)}
                        >
                          {u.activo === false ? 'Dar acceso' : 'Quitar acceso'}
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </Estado>
      </Tarjeta>
    </Pagina>
  );
}

const esDemo = (email) => /@demo\.cl$/i.test(email || '');

function SelectorVivienda({ viviendas, campo }) {
  return (
    <label>Vivienda que compró
      <select {...campo('viviendaId')}>
        <option value="">Elige la vivienda</option>
        {viviendas.map((v) => <option key={v.id} value={v.id}>{v.proyectoNombre} · {v.codigo}</option>)}
      </select>
    </label>
  );
}

function EditarPersona({ persona, viviendas, onGuardar, onCancelar, onInvitar }) {
  const [form, setForm] = useState({
    nombre: persona.nombre || '',
    email: esDemo(persona.email) ? '' : persona.email || '',
    telefono: persona.telefono || '',
    clave: '',
    viviendaId: persona.viviendaId || '',
  });
  const campo = (k) => ({ name: k, value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const cambiosActuales = () => {
    const cambios = { nombre: form.nombre.trim(), telefono: form.telefono.trim() || null };
    if (form.email.trim()) cambios.email = form.email.trim();
    if (form.clave) cambios.clave = form.clave;
    if (persona.rol === 'cliente') cambios.viviendaId = form.viviendaId || null;
    return cambios;
  };

  return (
    <form noValidate
      className="formulario editar-persona"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar(cambiosActuales());
      }}
    >
      <label>Nombre<input autoComplete="off" {...campo('nombre')} /></label>
      <label>
        Correo
        <input type="email" autoComplete="off" placeholder={esDemo(persona.email) ? `Hoy: ${persona.email}` : 'nombre@empresa.cl'} {...campo('email')} />
      </label>
      <label>Teléfono con WhatsApp<input type="tel" autoComplete="off" placeholder="+56 9 1234 5678" {...campo('telefono')} /></label>
      {persona.rol === 'cliente' && <SelectorVivienda viviendas={viviendas} campo={campo} />}
      <label>Nueva contraseña <small className="sutil">Deja este campo vacío para mantener la actual.</small><input type="password" autoComplete="new-password" {...campo('clave')} /></label>
      <span className="acciones">
        <button className="boton">Guardar</button>
        <button type="button" className="boton secundario" onClick={() => onInvitar(cambiosActuales())}>Guardar y enviar correo de acceso</button>
        <button type="button" className="boton secundario" onClick={onCancelar}>Cancelar</button>
      </span>
    </form>
  );
}

const ESPECIALIDADES = ['Gasfitería y sanitarios', 'Electricidad', 'Terminaciones y carpintería', 'Gas y calefacción', 'Ventanas y cerrajería'];

function NuevoUsuario({ opciones, maestrosActivos, viviendas, onCrear }) {
  const [form, setForm] = useState({ nombre: '', email: '', rol: 'cliente', telefono: '', especialidad: ESPECIALIDADES[0], clave: '', viviendaId: '' });
  const campo = (k) => ({ name: k, value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const lleno = form.rol === 'maestro' && maestrosActivos >= 3;

  return (
    <Tarjeta titulo="Agregar una persona">
      <form noValidate
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          onCrear({
            ...form,
            especialidad: form.rol === 'maestro' ? form.especialidad : undefined,
            telefono: form.telefono || undefined,
            viviendaId: form.rol === 'cliente' ? form.viviendaId || undefined : undefined,
            clave: form.clave || undefined,
          });
        }}
      >
        <label>Qué hace
          <select {...campo('rol')}>
            {opciones.map((r) => <option key={r} value={r}>{ROLES[r]?.etiqueta || r}</option>)}
          </select>
        </label>
        {lleno && <p className="error">Ya hay 3 maestros activos. Desactiva uno para crear otro.</p>}
        <label>Nombre<input {...campo('nombre')} /></label>
        <label>Correo<input type="email" {...campo('email')} /></label>
        <label>Teléfono con WhatsApp<input type="tel" placeholder="+56 9 1234 5678" {...campo('telefono')} /></label>
        {form.rol === 'maestro' && (
          <label>Especialidad
            <select {...campo('especialidad')}>
              {ESPECIALIDADES.map((e) => <option key={e}>{e}</option>)}
            </select>
          </label>
        )}
        {form.rol === 'cliente' && <SelectorVivienda viviendas={viviendas} campo={campo} />}
        <p className="sutil">Le llega un correo de PostLlave con Llavi y un botón para crear su contraseña. El enlace dura 3 días.</p>
        <details>
          <summary className="enlace">Prefiero ponerle yo una contraseña</summary>
          <label>Contraseña (mínimo 8 caracteres)<input type="password" autoComplete="new-password" {...campo('clave')} /></label>
        </details>
        <button className="boton" disabled={lleno}>{config.apiMode === 'mock' ? 'Dar acceso local' : 'Dar acceso y enviar correo'}</button>
      </form>
    </Tarjeta>
  );
}
