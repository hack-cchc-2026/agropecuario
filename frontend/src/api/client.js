// Un solo punto de acceso a la API. En modo mock responde con datos del navegador
// (src/api/mock.js) usando las mismas rutas que la API Java.
import { config } from '../config.js';
import { mockFetch } from './mock.js';

let getToken = () => null;
export function setTokenProvider(fn) {
  getToken = fn;
}

// Los errores de datos (campos que faltan, correo repetido) los decide la API y se
// muestran en un pop-up: el navegador no valida los formularios.
export function avisar(mensaje, campos = []) {
  window.dispatchEvent(new CustomEvent('postllave:aviso', { detail: { mensaje, campos } }));
}

async function request(method, path, body) {
  if (config.apiMode === 'mock') {
    try {
      return await mockFetch(method, path, body);
    } catch (e) {
      if (method !== 'GET') avisar(e.message, e.campos);
      throw e;
    }
  }
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && getToken()) {
    // Sesión vencida: vuelve al login
    sessionStorage.removeItem('agro.sesion');
    window.location.assign('/entrar');
  }
  if (!res.ok) {
    const texto = await res.text().catch(() => '');
    let detalle = texto;
    let campos = [];
    try {
      const j = JSON.parse(texto);
      detalle = j.error || texto;
      campos = j.campos || [];
    } catch { /* texto plano */ }
    const e = new Error(detalle || `${method} ${path} → ${res.status}`);
    e.status = res.status;
    e.campos = campos;
    if (res.status === 400 || res.status === 409 || res.status === 403) avisar(e.message, campos);
    throw e;
  }
  if (res.status === 204) return null;
  return res.json();
}

const qs = (params = {}) => {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? `?${new URLSearchParams(p)}` : '';
};

export const api = {
  viviendas: (params) => request('GET', `/viviendas${qs(params)}`),
  vivienda: (id) => request('GET', `/viviendas/${id}`),
  garantias: (id) => request('GET', `/viviendas/${id}/garantias`),
  mantenciones: (id) => request('GET', `/viviendas/${id}/mantenciones`),
  solicitudes: (params) => request('GET', `/solicitudes${qs(params)}`),
  solicitud: (id) => request('GET', `/solicitudes/${id}`),
  finanzas: (params) => request('GET', `/finanzas${qs(params)}`),
  expediente: (solicitudId) => request('GET', `/finanzas/${solicitudId}`),
  actualizarFinanzas: (decisionId, cambios) => request('PATCH', `/finanzas/${decisionId}`, cambios),
  crearSolicitud: (data) => request('POST', '/solicitudes', data),
  // Pide la decisión al agente y espera (puede tardar decenas de segundos)
  analizar: (id) => request('POST', `/solicitudes/${id}/analizar`),
  urlSubida: (nombre, tipo) => request('POST', '/archivos/url-subida', { nombre, tipo }),
  buscarManual: (q, viviendaId) => request('GET', `/manual/buscar${qs({ q, viviendaId })}`),
  decisiones: (params) => request('GET', `/decisiones${qs(params)}`),
  aprobar: (id) => request('POST', `/decisiones/${id}/aprobar`),
  corregir: (id, data) => request('POST', `/decisiones/${id}/corregir`, data),
  rechazar: (id, motivo) => request('POST', `/decisiones/${id}/rechazar`, { motivo }),
  ordenes: (params) => request('GET', `/ordenes${qs(params)}`),
  actualizarOrden: (id, data) => request('PATCH', `/ordenes/${id}`, data),
  alertas: (params) => request('GET', `/alertas${qs(params)}`),
  lecturas: (params) => request('GET', `/sensores/lecturas${qs(params)}`),
  proveedores: () => request('GET', '/proveedores'),
  configAgente: () => request('GET', '/agente/config'),
  guardarConfigAgente: (data) => request('PUT', '/agente/config', data),
  // Solo el superadmin: el prompt con el que se comporta el agente
  guardarInstrucciones: (texto) => request('PUT', '/agente/instrucciones', { texto }),
  // Conversación con el agente (usa herramientas con los permisos de tu rol)
  chatAgente: (mensajes) => request('POST', '/agente/chat', { mensajes }),
  // Administración de usuarios (admin y superadmin)
  usuarios: () => request('GET', '/usuarios'),
  cambiarRol: (id, rol) => request('PUT', `/usuarios/${id}/rol`, { rol }),
  crearUsuario: (data) => request('POST', '/usuarios', data),
  editarUsuario: (id, data) => request('PATCH', `/usuarios/${id}`, data),
  // Agenda de maestros (lunes a viernes, bloques de 9, 11, 13 y 15 h)
  maestros: () => request('GET', '/maestros'),
  disponibilidad: (id) => request('GET', `/maestros/${id}/disponibilidad`),
  guardarDisponibilidad: (id, bloques) => request('PUT', `/maestros/${id}/disponibilidad`, { bloques }),
  bloques: (params) => request('GET', `/agenda/bloques${qs(params)}`),
  visitas: (params) => request('GET', `/visitas${qs(params)}`),
  agendarVisita: (data) => request('POST', '/visitas', data),
  confirmarVisita: (id) => request('POST', `/visitas/${id}/confirmar`),
  reasignarVisita: (id, data) => request('POST', `/visitas/${id}/reasignar`, data),
  visitaRealizada: (id, observaciones) => request('POST', `/visitas/${id}/realizada`, { observaciones }),
  cancelarVisita: (id, motivo) => request('POST', `/visitas/${id}/cancelar`, { motivo }),
  llamarCliente: (id) => request('POST', `/visitas/${id}/llamar`),
  cerrarVisita: (id, data) => request('POST', `/visitas/${id}/cierre`, data),
  fotosVisita: (id) => request('GET', `/visitas/${id}/fotos`),
  recomendacion: (solicitudId) => request('GET', `/agenda/recomendacion${qs({ solicitudId })}`),
  marcarRevisada: (id) => request('POST', `/solicitudes/${id}/revisada`),
  responderVisita: (id, digito) => request('POST', `/visitas/${id}/respuesta`, { digito }),
  notificaciones: () => request('GET', '/notificaciones'),
  estadoAvisos: () => request('GET', '/avisos/estado'),
  fechasVivienda: (id, datos) => request('PATCH', `/viviendas/${id}/fechas`, datos),
  kpis: () => request('GET', '/kpis'),
  // Propiedades, arrendatarios y cobros
  propiedades: () => request('GET', '/propiedades'),
  agregarArrendatario: (id, data) => request('POST', `/propiedades/${id}/arrendatario`, data),
  terminarArriendo: (id) => request('POST', `/propiedades/${id}/arrendatario/terminar`),
  cobros: (params) => request('GET', `/cobros${qs(params)}`),
  pagarCobro: (id) => request('POST', `/cobros/${id}/pagar`),
  pagarPrueba: (id) => request('POST', `/cobros/${id}/pagar-prueba`),
  verificarPago: (id, paymentId) => request('POST', `/cobros/${id}/verificar${qs({ payment_id: paymentId })}`),
  recordatorios: () => request('POST', '/cobros/recordatorios'),
  generarMes: () => request('POST', '/cobros/generar-mes'),
  // Datos públicos (feriados, UF, permisos de edificación, Mercado Público)
  fuentesDatos: () => request('GET', '/datos/fuentes'),
  importarDatos: () => request('POST', '/datos/importar'),
};

// Sube una foto: pide una URL firmada a la API y la sube directo al bucket privado.
export async function subirFoto(file) {
  const { url, key } = await api.urlSubida(file.name, file.type);
  if (config.apiMode !== 'mock') {
    const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
    if (!res.ok) throw new Error(`No se pudo subir la foto (${res.status})`);
  }
  return key;
}
