import { HORAS } from '../lib/formato.js';
import { arrendatarioIdMock, cuentasMock } from './usuarios-demo.js';

const maestros = () => cuentasMock().filter((u) => u.rol === 'maestro' && u.activo !== false);
const ACTIVAS = ['propuesta', 'agendada'];
const DIAS = [1, 2, 3, 4, 5];
const DISPONIBILIDAD = DIAS.flatMap((diaSemana) => HORAS.map((hora) => ({ diaSemana, hora })));

// La cita confirmada vigente tiene prioridad sobre el historial de visitas.
export function visitaParaOrden(db, solicitudId, fecha) {
  return (db.visitas || []).filter((v) => v.solicitudId === solicitudId
    && ['agendada', 'realizada'].includes(v.estado) && (!fecha || v.fecha === fecha))
    .sort((a, b) => Number(b.estado === 'agendada') - Number(a.estado === 'agendada')
      || (b.creadaEn || '').localeCompare(a.creadaEn || '') || b.id.localeCompare(a.id))[0];
}

function fallo(status, mensaje) {
  throw Object.assign(new Error(mensaje), { status });
}

function bloquesLibres(db, { dias, maestroId, desde }, excluirId = null) {
  const resultado = [];
  const primero = new Date();
  const ahora = new Date();
  ahora.setHours(ahora.getHours() + 1);
  primero.setHours(12, 0, 0, 0);
  if (desde && new Date(`${desde}T12:00:00`) > primero) primero.setTime(new Date(`${desde}T12:00:00`).getTime());
  const total = Math.max(1, Math.min(15, Number(dias) || 5));
  let habiles = 0;
  for (const d = primero; habiles < total; d.setDate(d.getDate() + 1)) {
    const diaSemana = d.getDay();
    if (!DIAS.includes(diaSemana)) continue;
    habiles++;
    const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (const hora of HORAS) {
      if (new Date(`${fecha}T${hora}`) < ahora) continue;
      for (const m of maestros()) {
        if (maestroId && m.id !== maestroId) continue;
        if (!(db.disponibilidad?.[m.id] ?? DISPONIBILIDAD).some((b) => b.diaSemana === diaSemana && b.hora === hora)) continue;
        if (db.visitas.some((v) => v.id !== excluirId && v.maestroId === m.id && v.fecha === fecha && v.hora === hora && ACTIVAS.includes(v.estado))) continue;
        resultado.push({ maestroId: m.id, maestro: m.nombre, especialidad: m.especialidad, fecha, hora });
      }
    }
  }
  return resultado;
}

export function rutaAgenda(db, u, method, ruta, q, body, guardar) {
  const [, area, id, accion] = ruta.split('/');
  if (area === 'solicitudes' && accion === 'revisada' && method === 'POST') {
    const sol = db.solicitudes.find((s) => s.id === id);
    if (sol) { sol.revisadaEn ??= new Date().toISOString(); guardar(db); }
    return { ok: true };
  }
  if (!['agenda', 'visitas', 'maestros', 'avisos', 'notificaciones'].includes(area)) return undefined;
  db.visitas ??= [];
  const postventa = ['trabajador', 'superadmin'].includes(u?.rol);
  const clienteVisita = (v) => Boolean(u && (v.clienteId === u.id
    || (u.viviendaId && v.viviendaId === u.viviendaId)
    || (u.rol === 'arrendatario' && db.viviendas.some((x) => x.id === v.viviendaId && arrendatarioIdMock(x) === u.id))));
  const visibles = (v) => postventa || u?.rol === 'admin' || u?.id === v.maestroId || clienteVisita(v);
  const requierePostventa = () => { if (!postventa) fallo(403, 'Postventa coordina la visita.'); };
  const guardarVisita = (v) => { guardar(db); return v; };
  const registrarLlamada = (v, estado, asunto, mensaje) => {
    const n = { id: crypto.randomUUID(), canal: 'llamada', usuarioId: v.clienteId, visitaId: v.id,
      asunto, mensaje, estado, proveedor: 'demo', creadaEn: new Date().toISOString() };
    db.notificaciones = [n, ...(db.notificaciones || [])];
    guardar(db);
    return n;
  };
  const sincronizarOrden = (v) => {
    const orden = db.ordenes.find((o) => o.solicitudId === v.solicitudId);
    if (!orden || !['asignada', 'agendada'].includes(orden.estado)) return;
    const agendadas = db.visitas.filter((otra) => otra.solicitudId === v.solicitudId && otra.estado === 'agendada');
    const actual = agendadas.at(-1);
    if (!actual && (orden.estado !== 'agendada' || orden.fechaVisita !== v.fecha)) return;
    orden.estado = actual ? 'agendada' : 'asignada';
    orden.fechaVisita = actual?.fecha ?? null;
  };
  const confirmar = (v) => {
    v.estado = 'agendada';
    const sol = db.solicitudes.find((s) => s.id === v.solicitudId);
    if (sol && !['cerrada', 'rechazada'].includes(sol.estado)) sol.estado = 'agendada';
    sincronizarOrden(v);
  };
  const elegirBloque = (excluirId = null) => {
    const bloque = bloquesLibres(db, { dias: 1, maestroId: body.maestroId, desde: body.fecha }, excluirId)
      .find((b) => b.fecha === body.fecha && b.hora === body.hora && b.maestroId === body.maestroId);
    if (!bloque) fallo(409, 'Ese bloque ya no está disponible.');
    return bloque;
  };

  if (ruta === '/agenda/bloques' && method === 'GET') return { bloques: bloquesLibres(db, q) };
  if (ruta === '/agenda/recomendacion' && method === 'GET') {
    requierePostventa();
    const sol = db.solicitudes.find((s) => s.id === q.solicitudId);
    if (!sol) fallo(404, 'Reclamo no encontrado');
    const t = (sol.descripcion || '').toLowerCase();
    const clave = /luz|enchufe|electric|tablero|corto/.test(t) ? 'electric' : /agua|fuga|gote|llave|calefont|ducha|baño|wc/.test(t) ? 'gasfit' : 'terminac';
    const preferidos = maestros().filter((m) => (m.especialidad || '').toLowerCase().includes(clave)).map((m) => m.id);
    for (const id of preferidos) {
      const b = bloquesLibres(db, { dias: 10, maestroId: id })[0];
      if (b) return { ...b, motivo: 'Especialidad que calza con el reclamo y su hora libre más próxima.' };
    }
    const b = bloquesLibres(db, { dias: 10 })[0];
    if (!b) fallo(409, 'No quedan bloques libres en los próximos días');
    return { ...b, motivo: 'Primer maestro con hora libre.' };
  }
  if (ruta === '/avisos/estado' && method === 'GET') return { llamada: 'simulado', whatsapp: 'simulado', sms: 'simulado', email: 'simulado' };
  if (ruta === '/notificaciones' && method === 'GET') return (db.notificaciones || []).filter((n) => postventa || u?.rol === 'admin' || n.usuarioId === u?.id);
  if (ruta === '/maestros' && method === 'GET') return maestros();
  if (area === 'maestros' && accion === 'disponibilidad') {
    if (!postventa && u?.id !== id) fallo(403, 'No puedes cambiar la disponibilidad de otro maestro.');
    if (!maestros().some((m) => m.id === id)) fallo(404, 'Maestro no encontrado.');
    db.disponibilidad ??= {};
    if (method === 'PUT') {
      db.disponibilidad[id] = body.bloques.filter((b) => DIAS.includes(b.diaSemana) && HORAS.includes(b.hora));
      guardar(db);
    }
    return db.disponibilidad[id] ?? DISPONIBILIDAD;
  }
  if (area !== 'visitas') return undefined;
  if (id && accion === 'fotos' && method === 'GET') {
    const v = db.visitas.find((x) => x.id === id && visibles(x));
    if (!v) fallo(404, 'Visita no encontrada');
    return [v.firmaKey, ...(v.evidencia || [])].filter(Boolean).map((key) => ({ key, url: null }));
  }
  if (!id && method === 'GET') {
    return db.visitas.filter((v) => visibles(v) && (!q.estado || v.estado === q.estado))
      .sort((a, b) => `${a.fecha}T${a.hora}`.localeCompare(`${b.fecha}T${b.hora}`));
  }
  if (!id && method === 'POST') {
    requierePostventa();
    const { direccion, unidad, telefono, notas, solicitudId } = body;
    if (![direccion, unidad, telefono].every((v) => v?.trim())) fallo(400, 'Completa dirección, unidad y teléfono.');
    const solicitud = db.solicitudes.find((s) => s.id === solicitudId);
    if (solicitudId && !solicitud) fallo(404, 'Reclamo no encontrado.');
    const viviendaId = solicitud?.viviendaId || body.viviendaId;
    const vivienda = db.viviendas.find((v) => v.id === viviendaId);
    const propietario = cuentasMock().find((x) => x.rol === 'cliente' && x.viviendaId === viviendaId && x.activo !== false);
    const decision = db.decisiones.find((d) => d.id === solicitud?.decisionId);
    const v = {
      ...elegirBloque(), id: crypto.randomUUID(), direccion, unidad, telefono, notas, solicitudId, viviendaId,
      descripcion: solicitud?.descripcion, clienteId: propietario?.id, cliente: vivienda?.propietario,
      viviendaCodigo: vivienda?.codigo, creadaEn: new Date().toISOString(), estado: 'propuesta',
      confirmacionCliente: 'pendiente', urgente: decision?.criticidad === 'urgente',
    };
    db.visitas.push(v);
    return guardarVisita(v);
  }
  if (method !== 'POST') return undefined;
  const v = db.visitas.find((x) => x.id === id && visibles(x));
  if (!v) fallo(404, 'Visita no encontrada.');
  if (!ACTIVAS.includes(v.estado)) fallo(409, 'La visita ya no está activa.');

  switch (accion) {
    case 'confirmar':
      requierePostventa();
      if (v.estado !== 'propuesta') fallo(409, 'Solo se confirman visitas propuestas.');
      confirmar(v);
      return guardarVisita(v);
    case 'respuesta':
      if (!clienteVisita(v)) fallo(403, 'Solo el cliente puede responder a esta visita.');
      if (!['1', '2'].includes(body.digito)) fallo(400, 'Respuesta inválida.');
      v.confirmacionCliente = body.digito === '1' ? 'confirmada' : 'rechazada';
      if (body.digito === '1') confirmar(v);
      registrarLlamada(v, 'respondida', 'Respuesta a la llamada', body.digito === '1' ? 'Marcó 1: confirma la visita' : 'Marcó 2: pide cambiar la hora');
      return guardarVisita(v);
    case 'reasignar':
      requierePostventa();
      Object.assign(v, elegirBloque(v.id), { confirmacionCliente: 'pendiente' });
      if (v.estado === 'agendada') sincronizarOrden(v);
      return guardarVisita(v);
    case 'cancelar':
      if (!postventa && !clienteVisita(v)) fallo(403, 'No puedes cancelar esta visita.');
      const estabaAgendada = v.estado === 'agendada';
      v.estado = 'cancelada';
      if (estabaAgendada) sincronizarOrden(v);
      return guardarVisita(v);
    case 'realizada': {
      if (!postventa && u?.id !== v.maestroId) fallo(403, 'No puedes cerrar esta visita.');
      if (v.estado !== 'agendada' || new Date(`${v.fecha}T${v.hora}`) > new Date()) fallo(409, 'La visita aún no empieza.');
      v.estado = 'realizada';
      v.notas = body.observaciones || v.notas;
      // Registrar la visita no sustituye el cierre de la orden con foto.
      return guardarVisita(v);
    }
    case 'cierre': {
      if (!postventa && u?.id !== v.maestroId) fallo(403, 'Solo el maestro de la visita o postventa');
      if (!['terminada', 'ausente', 'reagendar'].includes(body.resultado)) fallo(400, 'Resultado inválido');
      if (!body.informe || body.informe.trim().length < 5) fallo(400, 'Escribe qué se hizo (5 a 2000 caracteres)');
      if ((body.evidencia || []).length > 15) fallo(400, 'Máximo 15 fotos');
      if (body.resultado === 'terminada' && !body.firmaKey) fallo(400, 'Falta la foto del talonario firmado por el cliente');
      Object.assign(v, { resultado: body.resultado, informe: body.informe, evidencia: body.evidencia || [], firmaKey: body.firmaKey || null });
      if (body.resultado === 'terminada') {
        v.estado = 'realizada';
        v.realizadaEn = new Date().toISOString();
        return guardarVisita(v);
      }
      v.estado = 'cancelada';
      const b = bloquesLibres(db, { dias: 10, maestroId: v.maestroId })
        .find((x) => `${x.fecha}T${x.hora}` > `${v.fecha}T${v.hora}`);
      if (!b) return guardarVisita(v);
      const nueva = { ...v, ...b, id: crypto.randomUUID(), estado: 'propuesta', confirmacionCliente: 'pendiente',
        resultado: null, informe: null, evidencia: [], firmaKey: null, creadaEn: new Date().toISOString() };
      db.visitas.push(nueva);
      return guardarVisita(nueva);
    }
    case 'llamar':
      if (!postventa && u?.rol !== 'admin' && !clienteVisita(v)) fallo(403, 'No puedes llamar para confirmar esta visita.');
      if (v.estado !== 'agendada') fallo(409, 'Solo se confirma por llamada una visita agendada.');
      if (new Date(`${v.fecha}T${v.hora}`) <= new Date()) fallo(409, 'La hora de esta visita ya pasó.');
      const n = registrarLlamada(v, 'simulada', 'Confirmación de visita', `Visita de ${v.maestro} el ${v.fecha} a las ${v.hora}. Marca 1 para confirmar o 2 para pedir otra hora. No se llamó a un teléfono.`);
      return { modo: 'simulado', estado: 'simulada', notificacionId: n.id };
    default:
      return undefined;
  }
}
