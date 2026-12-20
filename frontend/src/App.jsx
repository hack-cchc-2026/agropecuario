import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { ROLES } from './config.js';
import Login from './pages/Login.jsx';
import Portada from './pages/Portada.jsx';
import Restablecer from './pages/Restablecer.jsx';
import AgentePanel from './components/AgentePanel.jsx';
import { Expediente, Gasto, QuienPaga, ResumenCostos } from './pages/finanzas/Finanzas.jsx';
import Icono from './components/Icono.jsx';
import TamanoTexto from './components/TamanoTexto.jsx';

import Panel from './pages/postventa/Panel.jsx';
import Bandeja from './pages/postventa/Bandeja.jsx';
import Solicitudes from './pages/postventa/Solicitudes.jsx';
import MapaIncidencias from './pages/postventa/MapaIncidencias.jsx';
import Viviendas from './pages/postventa/Viviendas.jsx';
import Garantias from './pages/postventa/Garantias.jsx';
import Mantenimiento from './pages/postventa/Mantenimiento.jsx';
import Proveedores from './pages/postventa/Proveedores.jsx';
import ConfigAgente from './pages/postventa/ConfigAgente.jsx';

import MiVivienda from './pages/propietario/MiVivienda.jsx';
import Reportar from './pages/propietario/Reportar.jsx';
import MisSolicitudes from './pages/propietario/MisSolicitudes.jsx';
import Calendario from './pages/propietario/Calendario.jsx';
import Manual from './pages/propietario/Manual.jsx';

import Ordenes from './pages/constructora/Ordenes.jsx';
import Agenda from './pages/constructora/Agenda.jsx';
import Cierre from './pages/constructora/Cierre.jsx';
import Desempeno from './pages/constructora/Desempeno.jsx';

import Usuarios from './pages/admin/Usuarios.jsx';
import Instrucciones from './pages/superadmin/Instrucciones.jsx';
import DatosPublicos from './pages/superadmin/DatosPublicos.jsx';

import AgendarVisita from './pages/agenda/AgendarVisita.jsx';
import AgendaMaestros from './pages/agenda/AgendaMaestros.jsx';
import Notificaciones from './pages/agenda/Notificaciones.jsx';
import MisPropiedades from './pages/arriendos/MisPropiedades.jsx';
import MisPagos, { PagoPrueba, ResultadoPago } from './pages/arriendos/MisPagos.jsx';
import Cobranza from './pages/arriendos/Cobranza.jsx';
import MiAgenda, { Historial as HistorialMaestro, MiDisponibilidad, Proximas } from './pages/maestro/MiAgenda.jsx';
import CerrarVisita from './pages/maestro/CerrarVisita.jsx';
import Metricas from './pages/Metricas.jsx';
import ComoFunciona from './pages/ComoFunciona.jsx';

// Menú por rol: secciones con las tareas del día primero. Cada ítem es [ruta, texto, componente].
// Lo que se usa poco va en "Más herramientas" para que el menú no abrume.
const COMO = ['/como-funciona', 'Cómo funciona PostLlave', ComoFunciona];

const TRABAJADOR = [
  ['Hoy', [
    ['/panel', 'Inicio', Panel],
    ['/bandeja', 'Por revisar', Bandeja],
    ['/solicitudes', 'Reclamos', Solicitudes],
    ['/agendar', 'Agendar visita', AgendarVisita],
    ['/agenda', 'Agenda de visitas', AgendaMaestros],
  ]],
  ['Viviendas', [
    ['/viviendas', 'Proyectos y viviendas', Viviendas],
    ['/garantias', 'Garantías', Garantias],
    ['/mantenimiento', 'Alertas de mantención', Mantenimiento],
    ['/mapa', 'Mapa de reclamos', MapaIncidencias],
  ]],
  ['Dinero', [
    ['/cobranza', 'Arriendos y cobros', Cobranza],
    ['/quien-paga', 'Quién paga cada reparación', QuienPaga],
    ['/resumen-costos', 'Costos', ResumenCostos],
  ]],
  ['Más herramientas', [
    ['/metricas', 'Métricas', Metricas],
    ['/ordenes', 'Órdenes de trabajo', Ordenes],
    ['/ordenes-agendadas', 'Órdenes con fecha', Agenda],
    ['/cierre', 'Cerrar un trabajo', Cierre],
    ['/avisos', 'Registro de mensajes', Notificaciones],
    ['/desempeno', 'Desempeño de la constructora', Desempeno],
    ['/proveedores', 'Constructora y proveedores', Proveedores],
    ['/gasto', 'Gasto de la inmobiliaria', Gasto],
    ['/expediente', 'Expediente de pago', Expediente],
  ], true],
];

const CLIENTE = [
  ['Mi casa', [
    ['/inicio', 'Inicio', MisSolicitudes],
    ['/reportar', 'Reportar un problema', Reportar],
    ['/agendar', 'Mis visitas', AgendarVisita],
    ['/mi-vivienda', 'Mi vivienda y garantías', MiVivienda],
  ]],
  ['Mis arriendos', [
    ['/propiedades', 'Arriendos y cuentas', MisPropiedades],
  ]],
  ['Más herramientas', [
    ['/mis-solicitudes', 'Historial de solicitudes', MisSolicitudes],
    ['/calendario', 'Calendario de mantención', Calendario],
    ['/manual', 'Manual de la vivienda', Manual],
    ['/metricas', 'Mis números', Metricas],
  ], true],
];

const ARRENDATARIO = [
  ['Mi arriendo', [
    ['/mis-pagos', 'Mis pagos', MisPagos],
    ['/reportar', 'Reportar un problema', Reportar],
    ['/agendar', 'Mis visitas', AgendarVisita],
    ['/mis-solicitudes', 'Mis solicitudes', MisSolicitudes],
    ['/manual', 'Manual de la vivienda', Manual],
  ]],
];

const MAESTRO = [
  ['Mi trabajo', [
    ['/mi-agenda', 'Hoy', MiAgenda],
    ['/mis-proximas', 'Próximas visitas', Proximas],
    ['/cerrar-visita', 'Cerrar visita', CerrarVisita],
  ]],
  ['Mi registro', [
    ['/mi-historial', 'Historial y fotos', HistorialMaestro],
    ['/mi-disponibilidad', 'Mi disponibilidad', MiDisponibilidad],
  ]],
];

const ADMIN = [
  ['Administración', [
    ['/usuarios', 'Personas y accesos', Usuarios],
    ['/cobranza', 'Arriendos y cobros', Cobranza],
    ['/metricas', 'Métricas', Metricas],
    ['/datos-publicos', 'Datos de Chile', DatosPublicos],
  ]],
];

const SUPERADMIN = [
  ...TRABAJADOR.slice(0, 3),
  ['Ajustes del asistente', [
    ['/instrucciones', 'Instrucciones del asistente', Instrucciones],
    ['/config-agente', 'Reglas de aprobación', ConfigAgente],
    ['/usuarios', 'Personas y accesos', Usuarios],
    ['/datos-publicos', 'Datos de Chile', DatosPublicos],
  ]],
  TRABAJADOR[3],
];

// Ícono de cada ruta del menú (cf-icons)
const ICONOS = {
  '/panel': 'home', '/inicio': 'home', '/solicitudes': 'list', '/mapa': 'office-branch',
  '/bandeja': 'notifications', '/viviendas': 'office-branch', '/garantias': 'shield', '/mantenimiento': 'chart',
  '/ordenes': 'clipboard', '/agenda': 'calendar', '/cierre': 'ok-sign', '/desempeno': 'bolt',
  '/proveedores': 'teams', '/quien-paga': 'user', '/gasto': 'credit-card', '/expediente': 'file',
  '/resumen-costos': 'chart', '/usuarios': 'user-multi', '/instrucciones': 'speech', '/config-agente': 'gear',
  '/reportar': 'image', '/mis-solicitudes': 'list', '/mi-vivienda': 'home', '/calendario': 'calendar',
  '/manual': 'documentation', '/metricas': 'chart', '/avisos': 'device-mobile', '/ordenes-agendadas': 'clipboard',
  '/cobranza': 'credit-card', '/agendar': 'time', '/propiedades': 'office-branch', '/mis-pagos': 'credit-card',
  '/mi-agenda': 'wrench', '/mis-proximas': 'calendar', '/cerrar-visita': 'ok-sign', '/mi-historial': 'image', '/mi-disponibilidad': 'time', '/datos-publicos': 'leaf', '/como-funciona': 'speech',
};

const SECCIONES = { superadmin: SUPERADMIN, admin: ADMIN, trabajador: TRABAJADOR, cliente: CLIENTE, arrendatario: ARRENDATARIO, maestro: MAESTRO };

// Rutas fuera del menú (vuelta de la pasarela de pago)
const EXTRA = [['/pago-prueba/:id', PagoPrueba], ['/pagos/resultado', ResultadoPago]];
const RUTAS_SIN_CHAT = new Set(['/reportar', '/bandeja', '/agenda', '/agendar', '/mi-agenda', '/cerrar-visita', '/ordenes']);

export default function App() {
  const { usuario, salir } = useAuth();
  const { pathname, key } = useLocation();
  const [preferenciaChat, setPreferenciaChat] = useState(null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const botonMenu = useRef(null);
  const lateral = useRef(null);
  const agenteAbierto = preferenciaChat?.key === key
    ? preferenciaChat.abierto : window.innerWidth > 1100 && !RUTAS_SIN_CHAT.has(pathname);
  const mostrarChat = (abierto) => setPreferenciaChat({ key, abierto });
  const cerrarMenu = () => {
    setMenuAbierto(false);
    botonMenu.current?.focus();
  };

  useEffect(() => {
    if (!menuAbierto) return undefined;
    const cuadro = requestAnimationFrame(() => lateral.current?.querySelector('a')?.focus());
    return () => cancelAnimationFrame(cuadro);
  }, [menuAbierto]);

  if (!usuario) {
    return (
      <Routes>
        <Route path="/entrar" element={<Login />} />
        <Route path="/restablecer" element={<Restablecer />} />
        <Route path="*" element={<Portada />} />
      </Routes>
    );
  }

  const rol = ROLES[usuario.rol] || ROLES.cliente;
  const secciones = SECCIONES[usuario.rol] || CLIENTE;
  // Una ruta puede aparecer en dos secciones: se registra una vez
  const rutas = [...secciones.flatMap(([, items]) => items), COMO]
    .filter(([r], i, a) => a.findIndex(([x]) => x === r) === i);
  const nombreCorto = usuario.nombre.split(' ')[0];
  const enlace = ([ruta, etiqueta]) => (
    <NavLink key={ruta} to={ruta} onClick={() => { if (menuAbierto) cerrarMenu(); }} className={({ isActive }) => (isActive ? 'activo' : '')}>
      <Icono nombre={ICONOS[ruta]} />
      {etiqueta}
    </NavLink>
  );

  return (
    <div className={`shell ${agenteAbierto ? 'con-agente' : ''} ${menuAbierto ? 'menu-abierto' : ''}`}
      onKeyDown={(e) => { if (menuAbierto && e.key === 'Escape') cerrarMenu(); }}>
      <aside ref={lateral} id="menu-principal" className="lateral" aria-label="Menú">
        <NavLink to={rutas[0][0]} className="lateral-logo" onClick={() => { if (menuAbierto) cerrarMenu(); }}>
          <img src="/logo-postllave.png" alt="PostLlave" width="150" height="62" />
        </NavLink>
        <nav>
          {secciones.map(([titulo, items, plegado]) => (plegado ? (
            <details className="seccion mas" key={titulo}>
              <summary>{titulo}</summary>
              {items.map(enlace)}
            </details>
          ) : (
            <div className="seccion" key={titulo}>
              <h4>{titulo}</h4>
              {items.map(enlace)}
            </div>
          )))}
        </nav>
        <div className="lateral-pie">{enlace(COMO)}</div>
      </aside>
      <button className="velo" aria-label="Cerrar menú" onClick={cerrarMenu} />

      <header className="barra-superior">
        <button ref={botonMenu} className="boton secundario solo-movil" aria-expanded={menuAbierto} aria-controls="menu-principal" onClick={() => setMenuAbierto(true)}>Menú</button>
        <div className="saludo">
          <strong>Hola, {nombreCorto}</strong>
          <span className="sutil">{rol.etiqueta}</span>
        </div>
        <div className="barra-acciones">
          <TamanoTexto />
          {!agenteAbierto && (
            <button className="boton boton-asistente" aria-label="Preguntar al asistente" onClick={() => mostrarChat(true)}>
              <img src="/llavi-cara.png" alt="" width="24" height="24" />
              Preguntar al asistente
            </button>
          )}
          <button className="boton secundario" onClick={salir}>Salir</button>
        </div>
      </header>

      <main className="contenido">
        <Routes>
          {rutas.map(([ruta, , Componente]) => (
            <Route key={ruta} path={ruta} element={<Componente />} />
          ))}
          {EXTRA.map(([ruta, Componente]) => <Route key={ruta} path={ruta} element={<Componente />} />)}
          <Route path="*" element={<Navigate to={rutas[0][0]} replace />} />
        </Routes>
      </main>

      {agenteAbierto && <AgentePanel usuario={usuario} onCerrar={() => mostrarChat(false)} />}
    </div>
  );
}
