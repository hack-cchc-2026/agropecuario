import { useEffect, useState } from 'react';

const CLAVE = 'postllave.texto';
const TAMANOS = [90, 100, 115, 130, 150];

export default function TamanoTexto() {
  const [tamano, setTamano] = useState(() => {
    try {
      const guardado = Number(localStorage.getItem(CLAVE));
      return TAMANOS.includes(guardado) ? guardado : 100;
    } catch { return 100; }
  });
  useEffect(() => {
    document.documentElement.style.setProperty('--escala-texto', tamano / 100);
    try { localStorage.setItem(CLAVE, tamano); } catch { /* Lectura disponible sin almacenamiento. */ }
  }, [tamano]);
  const indice = TAMANOS.indexOf(tamano);
  return (
    <div className="tamano-texto" role="group" aria-label="Tamaño del texto">
      <span>Texto</span>
      <button type="button" aria-label="Achicar texto" disabled={indice === 0} onClick={() => setTamano(TAMANOS[indice - 1])}>A−</button>
      <output aria-live="polite" aria-label="Tamaño actual del texto">{tamano}%</output>
      <button type="button" aria-label="Agrandar texto" disabled={indice === TAMANOS.length - 1} onClick={() => setTamano(TAMANOS[indice + 1])}>A+</button>
      <button type="button" className="texto-restablecer" disabled={tamano === 100} onClick={() => setTamano(100)}>Restablecer</button>
    </div>
  );
}
