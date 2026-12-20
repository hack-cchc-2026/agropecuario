// Solo organiza texto; nunca ejecuta HTML ni transforma enlaces del modelo.
export function tarjetasRespuesta(texto = '') {
  const tarjetas = [];
  let actual = null;
  for (const linea of String(texto).split('\n')) {
    const titulo = linea.match(/^\s*(?:#{1,4}\s+(.+)|\*\*([^*]+)\*\*\s*:?)\s*$/);
    if (titulo) {
      actual = { titulo: (titulo[1] || titulo[2]).replace(/:$/, ''), lineas: [] };
      tarjetas.push(actual);
    } else if (linea.trim()) {
      if (!actual) { actual = { titulo: 'Llavi te cuenta', lineas: [] }; tarjetas.push(actual); }
      actual.lineas.push(linea.trim());
    } else if (actual?.lineas.length) { actual = null; }
  }
  return tarjetas;
}
