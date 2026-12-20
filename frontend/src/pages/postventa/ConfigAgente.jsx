import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { ETIQUETA_CATEGORIA } from '../../lib/garantia.js';

export default function ConfigAgente() {
  const { datos, error, cargando } = useCarga(() => api.configAgente());
  const [form, setForm] = useState(null);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    if (datos) setForm(datos);
  }, [datos]);

  const num = (campo) => (e) => setForm({ ...form, [campo]: Number(e.target.value) });
  const plazo = (tipo) => (e) =>
    setForm({ ...form, plazosGarantiaAnios: { ...form.plazosGarantiaAnios, [tipo]: Number(e.target.value) } });

  return (
    <Pagina titulo="Reglas de aprobación" subtitulo="Configura los límites del asistente. Las fallas de estructura y las garantías rechazadas siempre requieren revisión humana.">
      <Estado cargando={cargando} error={error}>
        {form && (
          <form noValidate
            className="formulario ancho"
            onSubmit={async (e) => {
              e.preventDefault();
              await api.guardarConfigAgente(form);
              setGuardado(true);
              setTimeout(() => setGuardado(false), 2000);
            }}
          >
            <Tarjeta titulo="Cuándo le pide aprobación a una persona">
              <p className="sutil">Siempre: fallas de estructura y garantías rechazadas. Además:</p>
              <label>
                Confianza mínima para actuar solo (0 a 1)
                <input type="number" step="0.05" min="0" max="1" value={form.umbralConfianza} onChange={num('umbralConfianza')} />
              </label>
              <label>
                Costo máximo a la constructora sin aprobación (CLP)
                <input type="number" step="10000" min="0" value={form.montoMaximoSinAprobacion} onChange={num('montoMaximoSinAprobacion')} />
              </label>
            </Tarjeta>
            <Tarjeta titulo="Plazos de garantía (años)">
              <p className="sutil">Estructura e instalaciones: desde la recepción definitiva municipal (DOM). Terminaciones: desde la inscripción a nombre del comprador en el Conservador de Bienes Raíces (CBR).</p>
              {['terminacion', 'instalacion', 'estructura'].map((t) => (
                <label key={t}>
                  {ETIQUETA_CATEGORIA[t]}
                  <input type="number" min="1" max="20" value={form.plazosGarantiaAnios[t]} onChange={plazo(t)} />
                </label>
              ))}
              <label>
                Avisar cuando falten (días)
                <input type="number" min="1" value={form.diasAvisoGarantia} onChange={num('diasAvisoGarantia')} />
              </label>
            </Tarjeta>
            <div className="acciones">
              <button className="boton">Guardar</button>
              {guardado && <span className="ok-texto">Guardado</span>}
            </div>
          </form>
        )}
      </Estado>
    </Pagina>
  );
}
