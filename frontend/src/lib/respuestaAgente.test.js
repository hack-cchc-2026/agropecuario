import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tarjetasRespuesta } from './respuestaAgente.js';

test('separa títulos y conserva los datos aunque el modelo deje líneas vacías', () => {
  const tarjetas = tarjetasRespuesta('### Tu visita\n\nLuis irá el lunes a las 09:00.\n\n### Qué sigue\nMarca 1 para confirmar.');
  assert.deepEqual(tarjetas, [
    { titulo: 'Tu visita', lineas: ['Luis irá el lunes a las 09:00.'] },
    { titulo: 'Qué sigue', lineas: ['Marca 1 para confirmar.'] },
  ]);
});

test('conserva texto libre y etiquetas como texto, sin interpretar HTML del agente', () => {
  const texto = '<img src=x onerror=alert(1)>\n- No hay fecha confirmada.';
  assert.deepEqual(tarjetasRespuesta(texto)[0].lineas, texto.split('\n'));
  assert.deepEqual(tarjetasRespuesta(''), []);
});
