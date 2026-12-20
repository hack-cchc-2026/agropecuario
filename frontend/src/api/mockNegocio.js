// Flujos de negocio locales: no consulta fuentes, cobra dinero ni envía avisos reales.
import { arrendatarioIdMock, cuentasMock } from './usuarios-demo.js';

const hoy = () => new Date().toLocaleDateString('en-CA');
const mes = () => hoy().slice(0, 7);
const fallo = (status, mensaje) => { throw Object.assign(new Error(mensaje), { status }); };
const UF = 40000; // Valor ficticio explícito de la demo, no es la UF vigente.
const TIPOS = { arriendo: 480000, luz: 24000, agua: 16000, gas: 18000, gastos_comunes: 65000 };
const gestion = (u) => ['trabajador', 'superadmin', 'admin'].includes(u.rol);

function inicializar(db) {
  const primeraVez = !db.cobros;
  db.arriendos ??= db.viviendas.filter((v) => v.arrendatario).map((v) => ({
    viviendaId: v.id, nombre: v.arrendatario, montoUf: 12, diaPago: 5,
  }));
  for (const a of db.arriendos) {
    const v = db.viviendas.find((x) => x.id === a.viviendaId);
    a.id ??= `arriendo-inicial-${a.viviendaId}`;
    a.arrendatarioId ??= arrendatarioIdMock(v);
    v.arrendatarioId = a.arrendatarioId;
  }
  db.cobros ??= [];
  for (const c of db.cobros) {
    const a = db.arriendos.find((x) => x.viviendaId === c.viviendaId);
    if (!c.arriendoId) {
      c.arriendoId = a?.id || `arriendo-inicial-${c.viviendaId}`;
      c.arrendatarioId = a?.arrendatarioId ?? null;
      c.arrendatario = a?.nombre;
    }
  }
  if (primeraVez) generar(db);
}

function generar(db) {
  let creados = 0;
  for (const a of db.arriendos) {
    for (const [tipo, monto] of Object.entries(TIPOS)) {
      if (db.cobros.some((c) => c.arriendoId === a.id && c.tipo === tipo && c.periodo === mes())) continue;
      db.cobros.push({ id: crypto.randomUUID(), viviendaId: a.viviendaId, arriendoId: a.id,
        arrendatarioId: a.arrendatarioId, arrendatario: a.nombre, tipo, periodo: mes(),
        monto: tipo === 'arriendo' ? Math.round(a.montoUf * UF) : monto,
        vence: `${mes()}-${String(a.diaPago).padStart(2, '0')}`, estado: 'pendiente' });
      creados++;
    }
  }
  return creados;
}

function finanzas(db) {
  return db.decisiones.filter((d) => d.estado !== 'rechazada').map((d) => {
    const s = db.solicitudes.find((x) => x.id === d.solicitudId);
    const v = db.viviendas.find((x) => x.id === s?.viviendaId);
    const o = db.ordenes.find((x) => x.solicitudId === s?.id);
    let pagador = 'constructora';
    let regla = 'Obra de la constructora dentro de garantía';
    if (['mantencion_propietario', 'mal_uso'].includes(d.categoria) || !d.cubierta) {
      pagador = 'propietario'; regla = 'Mantención, mal uso o garantía vencida: corresponde al propietario';
    } else if (d.categoria === 'terminacion') {
      pagador = 'inmobiliaria'; regla = 'Retoque de terminación en garantía: lo absorbe la inmobiliaria';
    } else if (d.responsable?.startsWith('subcontratista')) {
      pagador = 'subcontratista'; regla = 'Falla de su especialidad: la inmobiliaria repite el costo';
    }
    return { ...d, solicitudId: s?.id, decisionId: d.id, viviendaCodigo: v?.codigo,
      viviendaId: v?.id, proyectoNombre: v?.proyectoNombre, descripcion: s?.descripcion,
      creadaEn: s?.creadaEn, estadoSolicitud: s?.estado, estadoDecision: d.estado,
      ordenId: o?.id, estadoOrden: o?.estado, fechaVisita: o?.fechaVisita,
      gastoEstado: d.gastoEstado || 'por_aprobar', pagador: d.pagadorManual || pagador,
      regla: d.pagadorManual ? 'Asignado por postventa' : regla };
  });
}

export function rutaNegocio(db, u, method, ruta, q, body, guardar) {
  const [, area, id, accion] = ruta.split('/');
  if (!['propiedades', 'cobros', 'kpis', 'datos', 'finanzas'].includes(area)) return undefined;
  inicializar(db);
  const viviendas = db.viviendas.filter((v) => gestion(u)
    || (u.rol === 'cliente' && v.id === u.viviendaId)
    || (u.rol === 'arrendatario' && arrendatarioIdMock(v) === u.id));
  const visible = (x) => viviendas.some((v) => v.id === x.viviendaId);
  const cobros = db.cobros.filter((c) => u.rol === 'arrendatario' ? c.arrendatarioId === u.id : visible(c)).map((c) => ({ ...c,
    estado: c.pagadoEn ? 'pagado' : c.vence < hoy() ? 'atrasado' : 'pendiente',
    viviendaCodigo: db.viviendas.find((v) => v.id === c.viviendaId)?.codigo,
    arrendatario: cuentasMock().find((a) => a.id === c.arrendatarioId)?.nombre || c.arrendatario }));
  const persistir = (r) => { guardar(db); return r; };
  const exigirGestion = () => { if (!gestion(u)) fallo(403, 'Solo administración y postventa gestionan estos datos.'); };

  if (area === 'propiedades') {
    if (method === 'GET' && !id) return persistir({ uf: { valor: UF, fecha: hoy(), simulada: true }, propiedades: viviendas.map((v) => {
      const a = db.arriendos.find((x) => x.viviendaId === v.id);
      const cs = cobros.filter((c) => c.viviendaId === v.id);
      return { ...v, arrendatario: a ? cuentasMock().find((u) => u.id === a.arrendatarioId)?.nombre || a.nombre : null,
        montoUf: a?.montoUf, diaPago: a?.diaPago, arrendatarioTelefono: a?.telefono, cobros: cs,
        resumen: { estado: cs.some((c) => c.estado === 'atrasado') ? 'atrasado' : cs.some((c) => c.estado === 'pendiente') ? 'pendiente' : 'pagado' } };
    }) });
    const v = viviendas.find((x) => x.id === id);
    if (!v || (u.rol !== 'cliente' && !gestion(u))) fallo(404, 'Propiedad no encontrada.');
    if (method === 'POST' && accion === 'arrendatario') {
      if (ruta.endsWith('/terminar')) {
        v.arrendatario = null;
        v.arrendatarioId = null;
        db.arriendos = db.arriendos.filter((a) => a.viviendaId !== id);
        return persistir({ terminado: true });
      }
      if (!body.nombre?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email || '')
        || !(body.montoUf > 0 && body.montoUf <= 500) || !(body.diaPago >= 1 && body.diaPago <= 28)) fallo(400, 'Completa nombre, correo, arriendo y día de pago (1 a 28).');
      const email = body.email.trim().toLowerCase();
      let cuenta = cuentasMock().find((x) => x.email === email);
      if (cuenta && cuenta.rol !== 'arrendatario') fallo(409, 'Ese correo pertenece a una cuenta de otro rol.');
      if (!cuenta) {
        const c = JSON.parse(localStorage.getItem('agro.cuentas') || '{"editadas":{},"nuevas":[]}');
        cuenta = { id: `usr-${crypto.randomUUID()}`, nombre: body.nombre.trim(), email, rol: 'arrendatario', activo: true };
        c.nuevas.push(cuenta);
        localStorage.setItem('agro.cuentas', JSON.stringify(c));
        window.dispatchEvent(new Event('postllave:cuentas'));
      }
      v.arrendatario = cuenta.nombre;
      v.arrendatarioId = cuenta.id;
      const actual = db.arriendos.find((a) => a.viviendaId === id && a.arrendatarioId === cuenta.id);
      db.arriendos = db.arriendos.filter((a) => a.viviendaId !== id);
      db.arriendos.push({ id: actual?.id || crypto.randomUUID(), arrendatarioId: cuenta.id,
        viviendaId: id, nombre: cuenta.nombre, telefono: body.telefono, montoUf: body.montoUf, diaPago: body.diaPago });
      generar(db);
      return persistir({ ...v, simulado: true });
    }
  }
  if (area === 'cobros') {
    if (method === 'GET' && !id) return persistir(cobros.filter((c) => !q.estado || c.estado === q.estado));
    if (method === 'POST' && id === 'generar-mes') { exigirGestion(); return persistir({ creados: generar(db) }); }
    if (method === 'POST' && id === 'recordatorios') {
      exigirGestion();
      return { enviados: 0, simulados: cobros.filter((c) => c.estado !== 'pagado').length };
    }
    const c = cobros.find((x) => x.id === id);
    if (!c) fallo(404, 'Cobro no encontrado.');
    if (c.estado === 'pagado') fallo(409, 'Ese cobro ya está pagado.');
    if (method === 'POST' && accion === 'pagar') return { pasarela: 'prueba', url: `/pago-prueba/${id}`, monto: c.monto };
    if (method === 'POST' && accion === 'pagar-prueba') {
      const original = db.cobros.find((x) => x.id === id);
      Object.assign(original, { estado: 'pagado', pagadoEn: new Date().toISOString(), medioPago: 'prueba local' });
      return persistir(original);
    }
    if (accion === 'verificar') fallo(400, 'La demo local solo admite la pasarela de prueba, no pagos externos.');
  }
  if (area === 'finanzas') {
    if (!['trabajador', 'superadmin'].includes(u.rol)) fallo(403, 'Solo postventa puede consultar finanzas.');
    if (method === 'PATCH') {
      const d = db.decisiones.find((x) => x.id === id);
      if (!d) fallo(404, 'Decisión no encontrada.');
      if (body.pagadorManual != null && !['propietario', 'inmobiliaria', 'constructora', 'subcontratista'].includes(body.pagadorManual)) fallo(400, 'Pagador inválido.');
      if (body.gastoEstado != null && !['por_aprobar', 'aprobado', 'enviado', 'pagado'].includes(body.gastoEstado)) fallo(400, 'Estado de gasto inválido.');
      if (body.costoReal != null && !(Number.isFinite(Number(body.costoReal)) && Number(body.costoReal) >= 0)) fallo(400, 'Costo real inválido.');
      for (const k of ['pagadorManual', 'gastoEstado', 'notaFinanzas']) if (Object.hasOwn(body, k)) d[k] = body[k];
      if (Object.hasOwn(body, 'costoReal')) d.costoReal = body.costoReal == null ? null : Number(body.costoReal);
      return persistir(finanzas(db).find((x) => x.decisionId === id));
    }
    const filas = finanzas(db);
    if (id) {
      const fila = filas.find((x) => x.solicitudId === id);
      if (!fila) fallo(404, 'Expediente no encontrado.');
      return { ...fila, solicitud: { ...db.solicitudes.find((s) => s.id === id),
        orden: db.ordenes.find((o) => o.solicitudId === id) || null } };
    }
    return filas.filter((x) => !q.pagador || x.pagador === q.pagador);
  }
  if (area === 'kpis' && method === 'GET') {
    const ss = db.solicitudes.filter(visible);
    const ds = db.decisiones.filter((d) => ss.some((s) => s.id === d.solicitudId));
    const vs = (db.visitas || []).filter(visible);
    const suma = (xs, campo) => xs.reduce((n, x) => n + Number(x[campo] || 0), 0);
    const pagados = cobros.filter((c) => c.estado === 'pagado');
    return {
      alcance: gestion(u) ? 'inmobiliaria' : 'mis propiedades', propiedades: viviendas.length,
      reclamos: { abiertos: ss.filter((s) => !['cerrada', 'rechazada'].includes(s.estado)).length,
        cerrados: ss.filter((s) => s.estado === 'cerrada').length, urgentesAbiertos: ss.filter((s) => !['cerrada', 'rechazada'].includes(s.estado) && ds.some((d) => d.id === s.decisionId && d.criticidad === 'urgente')).length },
      decisiones: { automaticas: ds.filter((d) => d.estado === 'automatica').length, pendientesRevision: ds.filter((d) => d.estado === 'pendiente').length,
        confianzaPromedio: ds.length ? suma(ds, 'confianza') / ds.length : null, costoEstimadoTotal: suma(ds, 'costoEstimado'), costoRealTotal: suma(ds, 'costoReal') },
      visitas: { propuestasPorConfirmar: vs.filter((v) => v.estado === 'propuesta').length, agendadas: vs.filter((v) => v.estado === 'agendada').length,
        realizadas: vs.filter((v) => v.estado === 'realizada').length, confirmadasPorCliente: vs.filter((v) => v.confirmacionCliente === 'confirmada').length,
        proximas: vs.filter((v) => ['propuesta', 'agendada'].includes(v.estado) && new Date(`${v.fecha}T${v.hora}`) > new Date()).length },
      cobros: { atrasados: cobros.filter((c) => c.estado === 'atrasado').length, montoAtrasado: suma(cobros.filter((c) => c.estado === 'atrasado'), 'monto'),
        pendientes: cobros.filter((c) => c.estado === 'pendiente').length, recaudadoMes: suma(pagados.filter((c) => c.pagadoEn?.startsWith(mes())), 'monto'),
        porPagar: suma(cobros.filter((c) => c.estado !== 'pagado'), 'monto'), arriendosCobrados: suma(pagados.filter((c) => c.tipo === 'arriendo'), 'monto') },
      alertasCriticas: { total: db.alertas.filter((a) => visible(a) && a.severidad === 'critica').length },
      ocupacionMaestros: cuentasMock().filter((m) => m.rol === 'maestro' && m.activo !== false).map((m) => ({ nombre: m.nombre, especialidad: m.especialidad,
        visitasProximos7Dias: vs.filter((v) => v.maestroId === m.id && ['propuesta', 'agendada'].includes(v.estado) && new Date(`${v.fecha}T${v.hora}`) > new Date() && new Date(`${v.fecha}T${v.hora}`) < new Date(Date.now() + 7 * 86400000)).length,
        realizadas: vs.filter((v) => v.maestroId === m.id && v.estado === 'realizada').length })),
    };
  }
  if (area === 'datos') {
    if (!['admin', 'superadmin'].includes(u.rol)) fallo(403, 'Solo administración consulta estas fuentes.');
    if (ruta === '/datos/importar' && method === 'POST') {
      if (u.rol !== 'superadmin') fallo(403, 'Solo el responsable del asistente importa datos.');
      return { demoLocal: { registros: 0, simulado: true } };
    }
    if (ruta === '/datos/fuentes' && method === 'GET') return { uf: { valor: UF, fecha: hoy(), simulada: true },
      propiedadesPublicas: { total: 0 }, mercadoPublico: 'No conectado en demo local', fuentes: [], proximosFeriados: [], licitaciones: [] };
  }
  return undefined;
}
