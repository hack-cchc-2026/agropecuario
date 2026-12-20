import test from 'node:test';
import assert from 'node:assert/strict';
import { garantiasVivienda, sumarAnios } from './garantia.js';

test('usa recepción DOM para 10/5 e inscripción CBR para 3 años', () => {
  const g = Object.fromEntries(garantiasVivienda({ fechaRecepcion: '2024-01-01', fechaInscripcion: '2025-06-01' }, undefined, '2026-06-01').map((x) => [x.tipo, x]));
  assert.equal(g.estructura.vence, '2034-01-01');
  assert.equal(g.instalacion.vence, '2029-01-01');
  assert.equal(g.terminacion.vence, '2028-06-01');
  assert.equal(g.terminacion.porcentajeRestante, 67);
});

test('fecha ausente o inválida no se convierte en garantía vencida', () => {
  const g = garantiasVivienda({ fechaRecepcion: '2024-02-30' });
  assert(g.every((x) => !x.conocida && x.vigente === null && x.porcentajeRestante === null));
});

test('el anillo respeta límites y los años bisiestos sin cambiar por zona horaria', () => {
  assert.equal(sumarAnios('2024-02-29', 3), '2027-02-28');
  assert(garantiasVivienda({ fechaRecepcion: '2000-01-01', fechaInscripcion: '2000-01-01' }, undefined, '2026-01-01').every((g) => g.porcentajeRestante === 0));
  assert(garantiasVivienda({ fechaRecepcion: '2026-01-01', fechaInscripcion: '2026-01-01' }, undefined, '2025-01-01').every((g) => g.porcentajeRestante === 100));
});
