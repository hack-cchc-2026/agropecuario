export function visitasActivas(visitas = []) {
  const porReclamo = new Map();
  for (const v of visitas) {
    if (!v.solicitudId || !['propuesta', 'agendada'].includes(v.estado)) continue;
    const anterior = porReclamo.get(v.solicitudId);
    if (!anterior || (v.creadaEn || '') > (anterior.creadaEn || '')) porReclamo.set(v.solicitudId, v);
  }
  return porReclamo;
}

export function pasoVisita(v) {
  if (v.estado === 'realizada') return { estado: 'Visita realizada', siguiente: 'Postventa verifica la reparación y su cierre con foto en Cerrar un trabajo.' };
  if (v.estado === 'cancelada') return { estado: 'Visita cancelada', siguiente: 'Postventa puede proponer una nueva hora.' };
  if (new Date(`${v.fecha}T${v.hora}`) <= new Date()) {
    return { estado: 'Hora cumplida', siguiente: 'El maestro o postventa debe registrar si la visita se realizó o coordinar otra hora.' };
  }
  if (v.confirmacionCliente === 'rechazada') return { estado: 'Cambio solicitado', siguiente: 'Postventa debe proponer otra hora.' };
  if (v.estado === 'agendada' && v.confirmacionCliente === 'confirmada') {
    return { estado: 'Visita confirmada', siguiente: 'El maestro acudirá en el bloque acordado.' };
  }
  if (v.estado === 'agendada') return { estado: 'Visita agendada', siguiente: 'El cliente debe aceptar la hora.' };
  return { estado: 'Visita propuesta', siguiente: 'Postventa o el cliente pueden confirmar la hora.' };
}
