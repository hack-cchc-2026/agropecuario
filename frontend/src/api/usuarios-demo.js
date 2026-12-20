// Seis identidades locales. La clave pública de demo no autentica contra un servidor.
export const USUARIOS_DEMO = [
  { id: 'u-superadmin', nombre: 'Superadmin Demo', rol: 'superadmin' },
  { id: 'u-admin', nombre: 'Admin Demo', rol: 'admin' },
  { id: 'u-trabajador', nombre: 'Carla Rojas', rol: 'trabajador', empresaId: 'inm-1' },
  { id: 'u-cliente', nombre: 'Matías Fuentes', rol: 'cliente', viviendaId: 'viv-504' },
  { id: 'u-maestro-1', nombre: 'Luis Araya', rol: 'maestro', especialidad: 'Gasfitería' },
  { id: 'u-arrendatario', nombre: 'Diego Soto', rol: 'arrendatario' },
];

export const ROLES_ASIGNABLES = ['superadmin', 'admin', 'trabajador', 'cliente', 'maestro', 'arrendatario'];

export function cuentasMock() {
  const c = JSON.parse(localStorage.getItem('agro.cuentas') || '{"editadas":{},"nuevas":[]}');
  const roles = JSON.parse(localStorage.getItem('agro.roles') || '{}');
  return [...USUARIOS_DEMO.map((u) => ({ ...u, email: `${u.id.replace('u-', '')}@demo.cl`, activo: true })), ...c.nuevas]
    .map((u) => ({ ...u, ...(c.editadas[u.id] || {}), rol: roles[u.id] || u.rol }));
}

// Compatibilidad con viviendas guardadas antes de enlazar la cuenta por ID.
export function arrendatarioIdMock(vivienda) {
  if (Object.hasOwn(vivienda, 'arrendatarioId')) return vivienda.arrendatarioId;
  const originales = JSON.parse(localStorage.getItem('agro.cuentas') || '{"nuevas":[]}').nuevas || [];
  return [...cuentasMock(), ...USUARIOS_DEMO, ...originales]
    .find((u) => u.rol === 'arrendatario' && u.nombre === vivienda.arrendatario)?.id ?? null;
}
