import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { config } from '../../config.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Kpi, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, TEXTO_COBRO, TIPO_COBRO, TONO_COBRO, periodo, pesos } from '../../lib/formato.js';

// Arrendatario: arriendo, luz, agua, gas y gastos comunes, con su estado y botón para pagar.
// Con MERCADOPAGO_ACCESS_TOKEN abre el checkout de Mercado Pago (sandbox); sin él, la pasarela de prueba interna.
export default function MisPagos() {
  const { datos, error, cargando, recargar } = useCarga(() => api.cobros(), []);
  const navegar = useNavigate();
  const [pagando, setPagando] = useState(null);
  const [fallo, setFallo] = useState(null);

  const pagar = async (c) => {
    setPagando(c.id);
    setFallo(null);
    try {
      const r = await api.pagarCobro(c.id);
      if (r.pasarela === 'mercadopago') window.location.assign(r.url);
      else navegar(r.url);
    } catch (e) {
      setFallo(e.message);
      setPagando(null);
    }
  };

  const lista = datos || [];
  const porPagar = lista.filter((c) => c.estado !== 'pagado');
  const total = porPagar.reduce((s, c) => s + Number(c.monto || 0), 0);
  const pagados = lista.filter((c) => c.estado === 'pagado');

  return (
    <Pagina titulo="Mis pagos" subtitulo={config.apiMode === 'mock' ? 'Arriendo y cuentas de tu vivienda. Demo local: pagos y avisos simulados, sin cobros ni envíos reales.' : 'Arriendo y cuentas de tu vivienda. Te recordamos por correo y WhatsApp antes del vencimiento.'}>
      <Estado cargando={cargando} error={error} vacio={lista.length === 0 && 'No tienes cobros.'}>
        <div className="kpis">
          <Kpi etiqueta="Por pagar" valor={pesos(total)} />
          <Kpi etiqueta="Atrasados" valor={porPagar.filter((c) => c.estado === 'atrasado').length} />
          <Kpi etiqueta="Pagados" valor={pagados.length} />
        </div>
        {fallo && <p className="error">{fallo}</p>}
        <Tarjeta titulo="Pendientes">
          {porPagar.length === 0 ? <p className="ok-texto">Estás al día.</p> : (
            <ul className="cobros-residente" role="list" aria-label="Cargos pendientes">
                {porPagar.map((c) => (
                  <li className="cobro-residente" key={c.id}>
                    <div className="cobro-concepto">
                      <strong>{TIPO_COBRO[c.tipo]}</strong> <span className="sutil">· {periodo(c.periodo)}</span>
                      <div className="sutil">vence {c.vence} · {c.viviendaCodigo}</div>
                    </div>
                    <div className="cobro-importe"><span className="sutil">Por pagar</span><strong>{pesos(c.monto)}</strong><Etiqueta tono={TONO_COBRO[c.estado]}>{TEXTO_COBRO[c.estado]}</Etiqueta></div>
                    <button className="boton chico" disabled={pagando === c.id} onClick={() => pagar(c)}>{pagando === c.id ? 'Abriendo…' : 'Pagar'}</button>
                  </li>
                ))}
            </ul>
          )}
        </Tarjeta>
        {pagados.length > 0 && (
          <Tarjeta titulo="Pagados">
            <ul className="cobros-residente" role="list" aria-label="Cargos pagados">
                {pagados.slice(0, 20).map((c) => (
                  <li className="cobro-residente" key={c.id}>
                    <div className="cobro-concepto">{TIPO_COBRO[c.tipo]} <span className="sutil">· {periodo(c.periodo)}</span></div>
                    <div className="cobro-importe"><span className="sutil">Pagado</span><strong>{pesos(c.monto)}</strong></div>
                    <div>{c.pagadoEn?.slice(0, 10)} <span className="sutil">· {c.medioPago || '—'}</span></div>
                  </li>
                ))}
            </ul>
          </Tarjeta>
        )}
        <button className="enlace" onClick={recargar}>Actualizar</button>
      </Estado>
    </Pagina>
  );
}

// Pasarela de prueba interna (cuando no hay token de Mercado Pago): simula el pago aprobado.
export function PagoPrueba() {
  const { id } = useParams();
  const { datos } = useCarga(() => api.cobros(), []);
  const [estado, setEstado] = useState('listo');
  const c = (datos || []).find((x) => x.id === id);

  const pagar = async () => {
    setEstado('pagando');
    try {
      await api.pagarPrueba(id);
      setEstado('pagado');
    } catch (e) {
      setEstado(e.message);
    }
  };

  return (
    <Pagina titulo="Pasarela de pago de prueba" subtitulo="Entorno de prueba: no se cobra dinero real.">
      <Tarjeta>
        {c ? (
          <p>{TIPO_COBRO[c.tipo]} de {periodo(c.periodo)} · {c.viviendaCodigo} · <strong>{pesos(c.monto)}</strong></p>
        ) : <p className="sutil">Cobro {id}</p>}
        {estado === 'pagado' ? (
          <>
            <p className="ok-texto">{config.apiMode === 'mock' ? 'Pago de prueba registrado. No se cobró dinero ni se enviaron comprobantes.' : 'Pago aprobado. Te enviamos el comprobante por correo y WhatsApp.'}</p>
            <Link className="boton" to="/mis-pagos">Volver a mis pagos</Link>
          </>
        ) : (
          <div className="acciones">
            <button className="boton" disabled={estado === 'pagando'} onClick={pagar}>{estado === 'pagando' ? 'Procesando…' : 'Aprobar pago de prueba'}</button>
            <Link className="boton secundario" to="/mis-pagos">Cancelar</Link>
          </div>
        )}
        {!['listo', 'pagando', 'pagado'].includes(estado) && <p className="error">{estado}</p>}
      </Tarjeta>
    </Pagina>
  );
}

// Vuelta desde Mercado Pago: verifica el pago con la API antes de darlo por pagado.
export function ResultadoPago() {
  const [params] = useSearchParams();
  const [texto, setTexto] = useState('Verificando el pago…');
  const cobro = params.get('cobro');
  const pago = params.get('payment_id') || params.get('collection_id');

  useEffect(() => {
    if (!cobro || !pago) {
      setTexto('El pago no se completó.');
      return;
    }
    api.verificarPago(cobro, pago)
      .then((r) => setTexto(r.estado === 'pagado' ? 'Pago aprobado. Te enviamos el comprobante.' : `Estado del pago: ${r.estado}`))
      .catch((e) => setTexto(e.message));
  }, [cobro, pago]);

  return (
    <Pagina titulo="Resultado del pago">
      <Tarjeta>
        <p>{texto}</p>
        <Link className="boton" to="/mis-pagos">Volver a mis pagos</Link>
      </Tarjeta>
    </Pagina>
  );
}
