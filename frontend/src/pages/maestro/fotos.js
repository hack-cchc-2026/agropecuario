// Las fotos del cierre se suben con nombre por tipo (antes-1.jpg, talonario-1.jpg…),
// así el historial las agrupa sin cambiar la base de datos.
export const GRUPOS_FOTO = [
  ['talonario', 'Talonario firmado'],
  ['antes', 'Antes del trabajo'],
  ['despues', 'Trabajo terminado'],
  ['visita', 'Evidencia de la visita'],
];

export function grupoFoto(key = '') {
  const nombre = key.split('/').pop().toLowerCase();
  const g = GRUPOS_FOTO.find(([p]) => nombre.startsWith(`${p}-`));
  return g ? g[0] : 'visita';
}

// Reduce fotos del celular a máx. 1600 px en JPEG para que suban rápido con señal débil.
export async function comprimir(file, nombre) {
  const renombrar = (blob, ext) => new File([blob], `${nombre}.${ext}`, { type: blob.type || file.type });
  if (typeof document === 'undefined' || !file.type?.startsWith('image/') || typeof createImageBitmap !== 'function') {
    return renombrar(file, (file.name.split('.').pop() || 'jpg').toLowerCase());
  }
  try {
    const img = await createImageBitmap(file);
    const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82));
    return blob ? renombrar(blob, 'jpg') : renombrar(file, 'jpg');
  } catch {
    return renombrar(file, 'jpg');
  }
}
