import { useState } from 'react';
import { api, subirFoto } from '../../api/client.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta, fechaCorta } from '../../components/ui.jsx';

export default function Cierre() {
  const { datos, error, cargando, recargar } = useCarga(() => api.ordenes({ estado: 'agendada', paraCierre: true }));

  return (
    <Pagina titulo="Cerrar un trabajo" subtitulo="Sube la foto del trabajo terminado para cerrar la orden.">
      <Estado cargando={cargando} error={error} vacio={datos?.length === 0 && 'No hay visitas por cerrar.'}>
        <div className="pila">
          {datos?.map((o) => <FormCierre key={o.id} o={o} alCerrar={recargar} />)}
        </div>
      </Estado>
    </Pagina>
  );
}

function FormCierre({ o, alCerrar }) {
  const [foto, setFoto] = useState(null);
  const [observaciones, setObservaciones] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const cerrar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!foto) {
      setError('Adjunta una foto del trabajo terminado antes de cerrar la orden.');
      return;
    }
    setEnviando(true);
    try {
      const fotoCierreKey = foto ? await subirFoto(foto) : null;
      await api.actualizarOrden(o.id, { estado: 'cerrada', fotoCierreKey, observaciones });
      alCerrar();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Tarjeta titulo={`${o.viviendaCodigo} · visita ${fechaCorta(o.fechaVisita)}`}>
      <p>{o.descripcion}</p>
      <form noValidate className="formulario" onSubmit={cerrar}>
        <label>
          Foto del trabajo terminado
          <input name="fotoCierreKey" type="file" accept="image/*" required onChange={(e) => setFoto(e.target.files?.[0] || null)} />
        </label>
        <label>
          Observaciones
          <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton" disabled={enviando}>{enviando ? 'Cerrando…' : 'Cerrar orden'}</button>
      </form>
    </Tarjeta>
  );
}
