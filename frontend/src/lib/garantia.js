// LGUC art. 18: 10/5 años desde recepción DOM; 3 desde inscripción CBR.
export const PLAZOS_DEFAULT = { terminacion: 3, instalacion: 5, estructura: 10 };

export function sumarAnios(fechaIso, anios) {
  const d = new Date(`${fechaIso}T00:00:00Z`);
  const mes = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + anios);
  if (d.getUTCMonth() !== mes) d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

export function diasEntre(desdeIso, hastaIso) {
  const ms = new Date(`${hastaIso}T00:00:00Z`) - new Date(`${desdeIso}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

export function hoyIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
}

export function calcularGarantias(fechaRecepcion, plazos = PLAZOS_DEFAULT, hoy = hoyIso(), fechaInscripcion = null) {
  return Object.entries(plazos).map(([tipo, anios]) => {
    const inicio = tipo === 'terminacion' ? fechaInscripcion : fechaRecepcion;
    const base = tipo === 'terminacion' ? 'inscripción a tu nombre en el CBR' : 'recepción definitiva municipal (DOM)';
    const valida = typeof inicio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(inicio)
      && Number.isFinite(Date.parse(`${inicio}T00:00:00Z`))
      && new Date(`${inicio}T00:00:00Z`).toISOString().slice(0, 10) === inicio;
    if (!valida) return { tipo, anios, base, conocida: false, vigente: null, vence: null, diasRestantes: null, porcentajeRestante: null };
    const vence = sumarAnios(inicio, anios);
    const diasRestantes = diasEntre(hoy, vence);
    const porcentajeRestante = Math.max(0, Math.min(100, Math.round(diasRestantes / diasEntre(inicio, vence) * 100)));
    return { tipo, anios, inicio, base, conocida: true, vence, vigente: diasRestantes >= 0, diasRestantes, porcentajeRestante };
  });
}

export function garantiasVivienda(vivienda, plazos = PLAZOS_DEFAULT, hoy = hoyIso()) {
  return calcularGarantias(vivienda.fechaRecepcion, plazos, hoy, vivienda.fechaInscripcion || vivienda.ficha?.fechaInscripcion);
}

export const ETIQUETA_CATEGORIA = {
  terminacion: 'Terminación',
  instalacion: 'Instalación',
  estructura: 'Estructura',
  mantencion_propietario: 'Mantención del propietario',
  mal_uso: 'Mal uso',
};

export const fechaCorta = (iso) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('es-CL') : '—';
