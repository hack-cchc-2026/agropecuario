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
  const [tema, setTema] = useState(() => {
    try { return localStorage.getItem('postllave.tema') === 'oscuro' ? 'oscuro' : 'claro'; }
    catch { return 'claro'; }
  });
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    document.documentElement.style.colorScheme = tema === 'oscuro' ? 'dark' : 'light';
    try { localStorage.setItem('postllave.tema', tema); } catch { /* Preferencia disponible sin almacenamiento. */ }
  }, [tema]);
  return (
    <details className="preferencias-vista">
      <summary>Apariencia <span aria-hidden="true">◐</span></summary>
      <div className="preferencias-panel">
        <p><strong>Hazlo cómodo para ti</strong></p>
        <div className="acciones" role="group" aria-label="Color de la interfaz">
          <button type="button" className="boton secundario" aria-pressed={tema === 'claro'} onClick={() => setTema('claro')}>Claro</button>
          <button type="button" className="boton secundario" aria-pressed={tema === 'oscuro'} onClick={() => setTema('oscuro')}>Oscuro</button>
        </div>
        <div className="tamano-texto" role="group" aria-label="Tamaño del texto">
          <span>Tamaño del texto</span>
          <button type="button" aria-label="Achicar texto" disabled={indice === 0} onClick={() => setTamano(TAMANOS[indice - 1])}>A−</button>
          <output aria-live="polite" aria-label="Tamaño actual del texto">{tamano}%</output>
          <button type="button" aria-label="Agrandar texto" disabled={indice === TAMANOS.length - 1} onClick={() => setTamano(TAMANOS[indice + 1])}>A+</button>
          <button type="button" className="texto-restablecer" disabled={tamano === 100} onClick={() => setTamano(100)}>Restablecer</button>
        </div>
      </div>
    </details>
  );
}
