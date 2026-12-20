import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { mockFetch, reiniciarMock } from './mock.js';
import { cuentasMock, USUARIOS_DEMO } from './usuarios-demo.js';
import { pasoVisita } from '../lib/flujoReclamo.js';

class Storage {
  datos = new Map();
  getItem(k) { return this.datos.get(k) ?? null; }
  setItem(k, v) { this.datos.set(k, String(v)); }
  removeItem(k) { this.datos.delete(k); }
  clear() { this.datos.clear(); }
}
globalThis.localStorage = new Storage();
globalThis.sessionStorage = new Storage();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const entrar = (rol) => sessionStorage.setItem('agro.usuario', JSON.stringify(cuentasMock().find((u) => u.rol === rol)));
const get = (ruta) => mockFetch('GET', ruta);
const post = (ruta, body = {}) => mockFetch('POST', ruta, body);
const patch = (ruta, body) => mockFetch('PATCH', ruta, body);

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); entrar('superadmin'); });

test('los seis roles cargan sus pantallas de negocio sin rutas faltantes', async () => {
  for (const u of USUARIOS_DEMO) {
    entrar(u.rol);
    assert.ok(Array.isArray(await get('/visitas')));
    if (['cliente', 'admin', 'trabajador', 'superadmin'].includes(u.rol)) assert.ok((await get('/kpis')).reclamos);
    if (u.rol === 'cliente') assert.ok((await get('/propiedades')).propiedades.length);
    if (['arrendatario', 'admin', 'trabajador', 'superadmin'].includes(u.rol)) assert.ok((await get('/cobros')).length);
    if (['admin', 'superadmin'].includes(u.rol)) assert.equal((await get('/datos/fuentes')).uf.simulada, true);
    if (['admin', 'trabajador', 'superadmin'].includes(u.rol)) assert.deepEqual(await get('/avisos/estado'),
      { llamada: 'simulado', whatsapp: 'simulado', sms: 'simulado', email: 'simulado' });
  }
});

test('quitar acceso revoca también sesiones existentes; nombre, correo y rol editados son los vigentes', async () => {
  await patch('/usuarios/u-arrendatario', { activo: false });
  assert.equal(cuentasMock().find((u) => u.id === 'u-arrendatario').activo, false);
  sessionStorage.setItem('agro.usuario', JSON.stringify(USUARIOS_DEMO.find((u) => u.rol === 'arrendatario')));
  await assert.rejects(get('/cobros'), { status: 401 });
  entrar('superadmin');
  await patch('/usuarios/u-arrendatario', { activo: true, email: 'renombrado@demo.cl', nombre: 'Diego actualizado' });
  await mockFetch('PUT', '/usuarios/u-arrendatario/rol', { rol: 'trabajador' });
  const u = cuentasMock().find((x) => x.email === 'renombrado@demo.cl');
  assert.equal(u.nombre, 'Diego actualizado');
  assert.equal(u.rol, 'trabajador');
  sessionStorage.setItem('agro.usuario', JSON.stringify(u));
  assert.ok(Array.isArray(await get('/ordenes')));
});

test('cerrar exige foto y visita iniciada, y conserva la orden si falla', async () => {
  const [o] = await get('/ordenes?estado=agendada&paraCierre=true');
  assert.ok(o);
  await assert.rejects(patch(`/ordenes/${o.id}`, { estado: 'cerrada' }), { status: 400 });
  assert.equal((await get('/ordenes?estado=agendada&paraCierre=true')).length, 1);
  await patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg' });
  assert.equal((await get('/ordenes?estado=agendada&paraCierre=true')).length, 0);
  assert.equal((await get(`/solicitudes/${o.solicitudId}`)).estado, 'cerrada');
});

test('registrar una visita realizada no cierra su reparación sin foto', async () => {
  const [o] = await get('/ordenes?estado=agendada&paraCierre=true');
  entrar('maestro');
  const v = (await get('/visitas')).find((x) => x.solicitudId === o.solicitudId);
  assert.equal((await post(`/visitas/${v.id}/realizada`, { observaciones: 'Ventana ajustada.' })).estado, 'realizada');
  entrar('trabajador');
  assert.equal((await get(`/solicitudes/${o.solicitudId}`)).estado, 'agendada');
  assert.ok((await get('/ordenes?estado=agendada&paraCierre=true')).some((x) => x.id === o.id));
  await assert.rejects(patch(`/ordenes/${o.id}`, { estado: 'cerrada' }), { status: 400 });
  await patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg' });
  assert.equal((await get(`/solicitudes/${o.solicitudId}`)).estado, 'cerrada');
});

test('una visita histórica no permite cerrar antes del seguimiento del mismo día', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-21T12:00:00').getTime() });
  const [o] = await get('/ordenes?estado=agendada&paraCierre=true');
  const db = JSON.parse(localStorage.getItem('agro.mock.v2'));
  db.ordenes.find((x) => x.id === o.id).fechaVisita = '2026-12-21';
  db.visitas = db.visitas.filter((v) => v.solicitudId !== o.solicitudId);
  db.visitas.push(
    { id: 'pasada', solicitudId: o.solicitudId, fecha: '2026-12-21', hora: '09:00', estado: 'realizada', creadaEn: '2026-12-20T09:00:00Z' },
    { id: 'seguimiento', solicitudId: o.solicitudId, fecha: '2026-12-21', hora: '15:00', estado: 'agendada', creadaEn: '2026-12-21T09:00:00Z' },
  );
  localStorage.setItem('agro.mock.v2', JSON.stringify(db));
  assert.ok(!(await get('/ordenes?estado=agendada&paraCierre=true')).some((x) => x.id === o.id));
  await assert.rejects(patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg' }), { status: 409 });
  t.mock.timers.tick(4 * 60 * 60 * 1000);
  assert.ok((await get('/ordenes?estado=agendada&paraCierre=true')).some((x) => x.id === o.id));
  await patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg' });
});

test('aprobar después de confirmar la visita conserva fecha y permite cierre con evidencia', async () => {
  await get('/visitas');
  const db = JSON.parse(localStorage.getItem('agro.mock.v2'));
  db.visitas.push({ id: 'vis-previa', solicitudId: 'sol-001', estado: 'agendada',
    fecha: '2020-01-01', hora: '09:00', creadaEn: '2020-01-01T08:00:00Z', maestroId: 'u-maestro-1' });
  localStorage.setItem('agro.mock.v2', JSON.stringify(db));
  await post('/decisiones/dec-001/aprobar');
  const o = (await get('/ordenes?estado=agendada&paraCierre=true')).find((x) => x.solicitudId === 'sol-001');
  assert.equal(o.fechaVisita, '2020-01-01');
  entrar('maestro');
  await post('/visitas/vis-previa/realizada');
  entrar('trabajador');
  await patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg' });
  assert.equal((await get('/solicitudes/sol-001')).estado, 'cerrada');
});

test('el pago de prueba persiste y se refleja en cobranza y métricas sin cobros duplicados', async () => {
  entrar('arrendatario');
  const cobros = await get('/cobros');
  const c = cobros[0];
  assert.equal((await post(`/cobros/${c.id}/pagar`)).url, `/pago-prueba/${c.id}`);
  await post(`/cobros/${c.id}/pagar-prueba`);
  assert.equal((await get('/cobros')).find((x) => x.id === c.id).estado, 'pagado');
  await assert.rejects(post(`/cobros/${c.id}/pagar-prueba`), { status: 409 });
  entrar('trabajador');
  assert.equal((await get('/cobros?estado=pagado')).length, 1);
  assert.equal((await get('/kpis')).cobros.recaudadoMes, c.monto);
  assert.equal((await post('/cobros/generar-mes')).creados, 0);
  assert.equal((await get('/cobros')).length, cobros.length);
  assert.equal((await post('/cobros/recordatorios')).enviados, 0);
  entrar('cliente');
  assert.deepEqual(await get('/cobros'), []);
  await assert.rejects(post(`/cobros/${c.id}/pagar`), { status: 404 });
});

test('propietario agrega arrendatario local; terminar conserva cobros pendientes', async () => {
  entrar('cliente');
  await post('/propiedades/viv-504/arrendatario', { nombre: 'Residente de prueba', email: 'residente-test@demo.cl', montoUf: 10, diaPago: 8 });
  const cuenta = cuentasMock().find((u) => u.email === 'residente-test@demo.cl');
  assert.equal(cuenta.rol, 'arrendatario');
  sessionStorage.setItem('agro.usuario', JSON.stringify(cuenta));
  assert.equal((await get('/cobros')).length, 5);
  entrar('cliente');
  await post('/propiedades/viv-504/arrendatario/terminar');
  const p = (await get('/propiedades')).propiedades[0];
  assert.equal(p.arrendatario, null);
  assert.equal(p.cobros.length, 5);
});

test('cada contrato conserva sus cobros al cambiar al arrendatario en el mismo mes', async () => {
  entrar('arrendatario');
  const anteriores = await get('/cobros');
  await post(`/cobros/${anteriores[0].id}/pagar-prueba`);
  entrar('trabajador');
  await post('/propiedades/viv-302/arrendatario', { nombre: 'Nueva residente', email: 'nueva@demo.cl', montoUf: 20, diaPago: 28 });
  const nueva = cuentasMock().find((u) => u.email === 'nueva@demo.cl');
  sessionStorage.setItem('agro.usuario', JSON.stringify(nueva));
  const actuales = await get('/cobros');
  assert.equal(actuales.length, 5);
  assert.ok(actuales.every((c) => !anteriores.some((a) => a.id === c.id) && c.estado !== 'pagado'));
  assert.equal(actuales.find((c) => c.tipo === 'arriendo').monto, 800000);
  assert.ok(actuales.every((c) => c.vence.endsWith('-28')));
  await assert.rejects(post(`/cobros/${anteriores[0].id}/pagar-prueba`), { status: 404 });
  entrar('arrendatario');
  assert.equal((await get('/cobros')).length, 5);
  assert.equal((await get('/cobros')).find((c) => c.id === anteriores[0].id).estado, 'pagado');
  assert.deepEqual(await get('/viviendas'), []);
  entrar('trabajador');
  assert.equal((await post('/cobros/generar-mes')).creados, 0);
  assert.equal((await get('/cobros')).length, 10);
});

test('corregir el nombre del arrendatario conserva acceso a sus cobros y vivienda', async () => {
  entrar('arrendatario');
  const antes = await get('/cobros');
  entrar('admin');
  await patch('/usuarios/u-arrendatario', { nombre: 'Diego Soto corregido' });
  entrar('arrendatario');
  const despues = await get('/cobros');
  assert.deepEqual(despues.map((c) => c.id), antes.map((c) => c.id));
  assert.ok(despues.every((c) => c.arrendatario === 'Diego Soto corregido'));
  assert.ok((await get('/viviendas')).some((v) => v.id === 'viv-302'));
});

test('finanzas calcula pagador y mantiene costo y aprobación tras volver a consultar', async () => {
  const filas = await get('/finanzas');
  assert.ok(filas.length > 0);
  const f = filas[0];
  await patch(`/finanzas/${f.decisionId}`, { pagadorManual: 'inmobiliaria', costoReal: 42000, gastoEstado: 'aprobado' });
  const expediente = await get(`/finanzas/${f.solicitudId}`);
  assert.equal(expediente.pagador, 'inmobiliaria');
  assert.equal(expediente.costoReal, 42000);
  assert.equal(expediente.gastoEstado, 'aprobado');
  assert.ok((await get('/finanzas?pagador=inmobiliaria')).some((x) => x.decisionId === f.decisionId));
  entrar('cliente');
  await assert.rejects(get('/finanzas'), { status: 403 });
});

test('el expediente contiene la orden existente y su cierre, sin inventar órdenes', async () => {
  const [o] = await get('/ordenes?estado=agendada&paraCierre=true');
  let exp = await get(`/finanzas/${o.solicitudId}`);
  assert.equal(exp.solicitud.id, o.solicitudId);
  assert.equal(exp.solicitud.orden.id, o.id);
  assert.equal(exp.solicitud.orden.estado, 'agendada');
  await patch(`/ordenes/${o.id}`, { estado: 'cerrada', fotoCierreKey: 'solicitudes/demo/cierre.jpg', observaciones: 'Ventana reparada.' });
  exp = await get(`/finanzas/${o.solicitudId}`);
  assert.equal(exp.solicitud.orden.estado, 'cerrada');
  assert.equal(exp.solicitud.orden.observaciones, 'Ventana reparada.');
  assert.equal((await get('/finanzas/sol-001')).solicitud.orden, null);
});

test('los costos reales del formulario son números sumables y pueden borrarse', async () => {
  const [a, b] = await get('/finanzas');
  await patch(`/finanzas/${a.decisionId}`, { pagadorManual: 'inmobiliaria', costoReal: '42000', gastoEstado: 'aprobado' });
  await patch(`/finanzas/${b.decisionId}`, { pagadorManual: 'inmobiliaria', costoReal: '18000', gastoEstado: 'aprobado' });
  const gastos = await get('/finanzas?pagador=inmobiliaria');
  assert.equal(gastos.filter((f) => f.gastoEstado === 'aprobado').reduce((n, f) => n + (f.costoReal ?? f.costoEstimado), 0), 60000);
  await patch(`/finanzas/${a.decisionId}`, { costoReal: null });
  assert.equal((await get(`/finanzas/${a.solicitudId}`)).costoReal, null);
});

test('la importación local no declara datos externos importados y respeta el rol', async () => {
  assert.equal((await post('/datos/importar')).demoLocal.registros, 0);
  entrar('admin');
  await assert.rejects(post('/datos/importar'), { status: 403 });
});

test('un goteo sin inundación no se convierte en emergencia por palabras negadas', async () => {
  entrar('cliente');
  const s = await post('/solicitudes', { viviendaId: 'viv-504', descripcion: 'Gotea la llave del lavamanos, sin inundación ni riesgo eléctrico.', disponibilidad: 'Tardes' });
  const d = await post(`/solicitudes/${s.id}/analizar`);
  assert.equal(d.criticidad, 'moderada');
  assert.equal(d.guiaManual.requiereEmergencia, false);
});

test('una visita cuya hora pasó no promete que el maestro aún acudirá', () => {
  assert.equal(pasoVisita({ estado: 'agendada', confirmacionCliente: 'confirmada', fecha: '2020-01-01', hora: '09:00' }).estado, 'Hora cumplida');
  assert.equal(pasoVisita({ estado: 'realizada', fecha: '2020-01-01', hora: '09:00' }).estado, 'Visita realizada');
  reiniciarMock();
});

test('la llamada demo deja evidencia sin confirmar y cada residente solo ve sus avisos', async () => {
  entrar('trabajador');
  const v = (await get('/visitas')).find((x) => x.id === 'vis-demo-cano');
  assert.equal(v.confirmacionCliente, 'pendiente');
  const llamada = await post(`/visitas/${v.id}/llamar`);
  assert.equal(llamada.modo, 'simulado');
  assert.equal((await get('/visitas')).find((x) => x.id === v.id).confirmacionCliente, 'pendiente');
  entrar('cliente');
  const n = (await get('/notificaciones')).find((x) => x.id === llamada.notificacionId);
  assert.equal(n.estado, 'simulada');
  assert.equal(n.visitaId, v.id);
  entrar('arrendatario');
  assert.equal((await get('/notificaciones')).length, 0);
  await assert.rejects(post(`/visitas/${v.id}/respuesta`, { digito: '1' }), { status: 404 });
});

test('las teclas de confirmación guardan la respuesta y pedir otro horario no confirma', async () => {
  entrar('cliente');
  const id = 'vis-demo-cano';
  let v = await post(`/visitas/${id}/respuesta`, { digito: '2' });
  assert.equal(v.confirmacionCliente, 'rechazada');
  assert.equal(pasoVisita(v).estado, 'Cambio solicitado');
  assert.equal((await get('/notificaciones'))[0].mensaje, 'Marcó 2: pide cambiar la hora');
  v = await post(`/visitas/${id}/respuesta`, { digito: '1' });
  assert.equal(v.confirmacionCliente, 'confirmada');
  assert.equal((await get('/visitas')).find((x) => x.id === id).confirmacionCliente, 'confirmada');
  assert.equal((await get('/notificaciones'))[0].estado, 'respondida');
});

test('el chat demo consulta solo visitas de su cuenta y no inventa visitas para otra', async () => {
  entrar('cliente');
  const mensajes = [{ rol: 'usuario', texto: '¿Cuándo viene el maestro?' }];
  const respuesta = await post('/agente/chat', { mensajes });
  assert.match(respuesta.texto, /Luis Araya/);
  assert.match(respuesta.texto, /caño/);
  assert.match(respuesta.texto, /Modo demostración/);
  entrar('arrendatario');
  assert.doesNotMatch((await post('/agente/chat', { mensajes })).texto, /Luis Araya|caño/);
});

test('la consulta de visitas urgentes no incluye visitas normales', async () => {
  entrar('trabajador');
  const mensajes = [{ rol: 'usuario', texto: '¿Qué visitas urgentes hay?' }];
  const sinUrgentes = await post('/agente/chat', { mensajes });
  assert.match(sinUrgentes.texto, /Sin visitas urgentes/);
  assert.doesNotMatch(sinUrgentes.texto, /caño|Luis Araya/);
  const db = JSON.parse(localStorage.getItem('agro.mock.v2'));
  db.visitas.find((v) => v.id === 'vis-demo-cano').urgente = true;
  localStorage.setItem('agro.mock.v2', JSON.stringify(db));
  const conUrgente = await post('/agente/chat', { mensajes });
  assert.match(conUrgente.texto, /caño/);
  assert.doesNotMatch(conUrgente.texto, /ventana/);
});

test('el propietario puede solicitar su llamada demo, pero no la de otra vivienda', async () => {
  entrar('cliente');
  const r = await post('/visitas/vis-demo-cano/llamar');
  assert.equal(r.estado, 'simulada');
  assert.equal((await get('/visitas')).find((v) => v.id === 'vis-demo-cano').confirmacionCliente, 'pendiente');
  entrar('arrendatario');
  await assert.rejects(post('/visitas/vis-demo-cano/llamar'), { status: 404 });
});

test('administración registra la inscripción CBR; el residente no puede cambiarla', async () => {
  const r = await patch('/viviendas/viv-504/fechas', { fechaInscripcion: '2025-06-01' });
  assert.equal(r.fechaInscripcion, '2025-06-01');
  entrar('cliente');
  const g = (await get('/viviendas/viv-504/garantias')).find((x) => x.tipo === 'terminacion');
  assert.equal(g.vence, '2028-06-01');
  await assert.rejects(patch('/viviendas/viv-504/fechas', { fechaInscripcion: '2024-01-01' }), /administración/);
});

test('la garantía del propietario usa el mismo plazo configurado que postventa', async () => {
  entrar('trabajador');
  const config = await get('/agente/config');
  await mockFetch('PUT', '/agente/config', { ...config, plazosGarantiaAnios: { ...config.plazosGarantiaAnios, estructura: 8 } });
  entrar('cliente');
  const g = (await get('/viviendas/viv-504/garantias')).find((x) => x.tipo === 'estructura');
  assert.equal(g.anios, 8);
  assert.equal(g.vence, '2032-03-01');
});

test('registrar CBR no permite aprobar un rechazo calculado sin fecha: exige corregirlo', async () => {
  entrar('trabajador');
  await get('/decisiones');
  const db = JSON.parse(localStorage.getItem('agro.mock.v2'));
  Object.assign(db.decisiones[0], { categoria: 'terminacion', cubierta: false, venceGarantia: null });
  localStorage.setItem('agro.mock.v2', JSON.stringify(db));
  await patch('/viviendas/viv-504/fechas', { fechaInscripcion: '2026-01-01' });
  await assert.rejects(post('/decisiones/dec-001/aprobar'), /corrige la cobertura/);
  const d = await post('/decisiones/dec-001/corregir', { cubierta: true, responsable: 'constructora', fechaPropuesta: '2026-12-28', motivo: 'Inscripción verificada: cobertura vigente' });
  assert.equal(d.estado, 'corregida');
  assert.equal(d.cubierta, true);
  assert.notEqual((await get('/solicitudes')).find((s) => s.id === d.solicitudId).estado, 'rechazada');
});

test('agenda nueva: recomienda maestro, marca revisada y el maestro cierra con talonario o reofrece hora', async () => {
  entrar('trabajador');
  const sol = (await get('/solicitudes')).find((s) => s.requiereVisita !== false && !['cerrada', 'rechazada'].includes(s.estado));
  const r = await get(`/agenda/recomendacion?solicitudId=${sol.id}`);
  assert.ok(r.maestroId && r.fecha && r.hora && r.motivo);
  await post(`/solicitudes/${sol.id}/revisada`);
  assert.ok((await get('/solicitudes')).find((s) => s.id === sol.id).revisadaEn);
  const v = await post('/visitas', { maestroId: r.maestroId, fecha: r.fecha, hora: r.hora,
    direccion: 'Calle 1', unidad: 'Depto 1', telefono: '+56911111111', solicitudId: sol.id });
  sessionStorage.setItem('agro.usuario', JSON.stringify(cuentasMock().find((u) => u.id === r.maestroId)));
  await assert.rejects(post(`/visitas/${v.id}/cierre`, { resultado: 'terminada', informe: 'Cambié la llave' }), { status: 400 });
  const nueva = await post(`/visitas/${v.id}/cierre`, { resultado: 'ausente', informe: 'Nadie abrió la puerta' });
  assert.notEqual(nueva.id, v.id);
  assert.equal(nueva.estado, 'propuesta');
  const cerrada = await post(`/visitas/${nueva.id}/cierre`, { resultado: 'terminada', informe: 'Cambié la llave', firmaKey: 'solicitudes/x/firma.jpg' });
  assert.equal(cerrada.estado, 'realizada');
});
