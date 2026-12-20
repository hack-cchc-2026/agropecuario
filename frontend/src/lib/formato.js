import { createElement } from 'react';

// Formatos chilenos compartidos por las páginas de agenda y arriendos.
export const pesos = (n) => (n == null ? '—' : `$${Math.round(Number(n)).toLocaleString('es-CL')}`);

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const DIAS_HABILES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
export const HORAS = ['09:00', '11:00', '13:00', '15:00'];

// "2026-12-21" → "lunes 21 dic"
export function diaLargo(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  return `${DIAS[d.getDay()]} ${d.getDate()} ${d.toLocaleString('es-CL', { month: 'short' }).replace('.', '')}`;
}

export const TIPO_COBRO = { arriendo: 'Arriendo', luz: 'Luz', agua: 'Agua', gas: 'Gas', gastos_comunes: 'Gastos comunes' };
export const TIPOS_COBRO = Object.keys(TIPO_COBRO);

export const TONO_COBRO = { pagado: 'ok', pendiente: 'aviso', atrasado: 'mal', al_dia: 'ok' };
export const TEXTO_COBRO = { pagado: 'pagado', pendiente: 'pendiente', atrasado: 'atrasado', al_dia: 'al día' };

export const TONO_VISITA = { propuesta: 'aviso', agendada: 'info', realizada: 'ok', cancelada: 'neutro' };

export function Etiqueta({ tono = 'neutro', children }) {
  return createElement('span', { className: `insignia insignia-${tono}` }, children);
}

// "2026-12" → "diciembre 2026"
export function periodo(p) {
  if (!p) return '';
  const [a, m] = p.split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleString('es-CL', { month: 'long', year: 'numeric' });
}

// Triaje del asistente
export const TONO_PRIORIDAD = { urgente: 'mal', alta: 'aviso', media: 'info', baja: 'neutro' };
export const ORDEN_PRIORIDAD = { urgente: 0, alta: 1, media: 2, baja: 3 };

// Qué garantía aplica (DFL 458, art. 18 LGUC) o por qué no
export function garantiaDe(categoria, cubierta) {
  const nombre = {
    terminacion: 'Garantía de terminaciones (3 años)',
    instalacion: 'Garantía de instalaciones (5 años)',
    estructura: 'Garantía de estructura (10 años)',
    mantencion_propietario: 'Mantención del propietario',
    mal_uso: 'Mal uso',
  }[categoria];
  if (!nombre) return null;
  if (['mantencion_propietario', 'mal_uso'].includes(categoria)) return `${nombre}: no cubre garantía`;
  return cubierta === false ? `${nombre}: vencida` : `${nombre}: vigente`;
}
