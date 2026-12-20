import { useState } from 'react';
import { api } from '../../api/client.js';
import { config } from '../../config.js';
import { useCarga } from '../../lib/useCarga.js';
import { Estado, Pagina, Tarjeta } from '../../components/ui.jsx';
import { Etiqueta, TEXTO_COBRO, TIPOS_COBRO, TIPO_COBRO, TONO_COBRO, periodo, pesos } from '../../lib/formato.js';

// Cliente (propietario): sus viviendas, quién las arrienda y si están al día
// el arriendo, la luz, el agua, el gas y los gastos comunes.
export default function MisPropiedades() {
  const { datos, error, cargando, recargar } = useCarga(() => api.propiedades(), []);
  const [abierta, setAbierta] = useState(null);

  const props = datos?.propiedades || [];
  const uf = datos?.uf;

  return (
    <Pagina
      titulo="Arriendos y cuentas"
      subtitulo="Arrendatarios y estado de pago de cada vivienda. El arrendatario paga desde su propia cuenta."
      acciones={uf?.valor ? <span className="chip">{uf.simulada ? 'UF de ejemplo' : 'UF hoy'} <strong>{pesos(uf.valor)}</strong></span> : null}
    >
      <Estado cargando={cargando} error={error} vacio={props.length === 0 && 'Aún no tienes propiedades registradas.'}>
        <div className="propiedades">
          {props.map((p) => (
            <Propiedad key={p.id} p={p} abierta={abierta === p.id} onAbrir={() => setAbierta(abierta === p.id ? null : p.id)} onCambio={recargar} />
          ))}
        </div>
      </Estado>
      <p className="sutil nota-fuente">
        {config.apiMode === 'mock' ? 'Demo local: viviendas ficticias y UF de ejemplo, no vigente. Las cuentas agregadas usan la clave pública postllave; no se guardan contraseñas ni se envían avisos.' : 'Viviendas de ejemplo construidas a partir de permisos de edificación públicos (datos.gob.cl, licencia PDDL). Arriendo convertido con la UF del día (mindicador.cl).'}
      </p>
    </Pagina>
  );
}

function Propiedad({ p, abierta, onAbrir, onCambio }) {
  // Último período de cada tipo
  const actuales = {};
  for (const c of p.cobros || []) if (!actuales[c.tipo] || c.periodo >= actuales[c.tipo].periodo) actuales[c.tipo] = c;
  const atrasados = (p.cobros || []).filter((c) => c.estado === 'atrasado');

  return (
    <Tarjeta className={`propiedad ${p.resumen?.estado === 'atrasado' ? 'con-atraso' : ''}`}>
      <div className="propiedad-cabecera">
        <div>
          <h3>{p.codigo}</h3>
          <p className="sutil">{[p.direccion, p.comuna, p.region].filter(Boolean).join(', ')}{p.m2 ? ` · ${p.m2} m²` : ''}</p>
        </div>
        <Etiqueta tono={TONO_COBRO[p.resumen?.estado]}>{TEXTO_COBRO[p.resumen?.estado] || '—'}</Etiqueta>
      </div>

      {p.arrendatario ? (
        <p>
          Arrendatario: <strong>{p.arrendatario}</strong>
          <span className="sutil"> · {p.montoUf} UF al mes · paga el día {p.diaPago}</span>
          {p.arrendatarioTelefono && <span className="sutil"> · {p.arrendatarioTelefono}</span>}
        </p>
      ) : (
        <p className="sutil">Sin arrendatario.</p>
      )}

      {Object.keys(actuales).length > 0 && (
        <div className="cobros-estado">
          {TIPOS_COBRO.filter((t) => actuales[t]).map((t) => (
            <div key={t} className={`cobro-celda ${actuales[t].estado}`}>
              <span className="sutil">{TIPO_COBRO[t]}</span>
              <strong>{pesos(actuales[t].monto)}</strong>
              <Etiqueta tono={TONO_COBRO[actuales[t].estado]}>{TEXTO_COBRO[actuales[t].estado]}</Etiqueta>
            </div>
          ))}
        </div>
      )}
      {atrasados.length > 0 && (
        <p className="error">
          Atrasado: {atrasados.map((c) => `${TIPO_COBRO[c.tipo]} de ${periodo(c.periodo)} (${pesos(c.monto)})`).join(', ')}
        </p>
      )}

      <div className="acciones">
        <button className="boton chico secundario" onClick={onAbrir}>
          {abierta ? 'Cerrar' : p.arrendatario ? 'Cambiar arrendatario' : 'Agregar arrendatario'}
        </button>
        {p.arrendatario && <TerminarArriendo id={p.id} onCambio={onCambio} />}
      </div>
      {abierta && <FormArrendatario id={p.id} onListo={onCambio} />}
    </Tarjeta>
  );
}

function TerminarArriendo({ id, onCambio }) {
  const [confirmar, setConfirmar] = useState(false);
  if (!confirmar) return <button className="boton chico peligro" onClick={() => setConfirmar(true)}>Terminar arriendo</button>;
  return (
    <span className="acciones">
      <span className="sutil">¿Seguro? Sus cobros pendientes se mantienen.</span>
      <button className="boton chico peligro" onClick={() => api.terminarArriendo(id).then(onCambio)}>Sí, terminar</button>
      <button className="boton chico secundario" onClick={() => setConfirmar(false)}>No</button>
    </span>
  );
}

function FormArrendatario({ id, onListo }) {
  const [form, setForm] = useState({ nombre: '', email: '', telefono: '', clave: '', montoUf: '12', diaPago: '5' });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const campo = (k) => ({ name: k, value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const resultado = await api.agregarArrendatario(id, {
        ...form, montoUf: Number(form.montoUf), diaPago: Number(form.diaPago), clave: form.clave || undefined, telefono: form.telefono || undefined,
      });
      setGuardado(true);
      setMensaje('Arrendatario guardado. Cierra este formulario para continuar.');
      if (resultado.avisoInvitacion?.estado === 'fallida') {
        setError(`Arrendatario guardado, pero el correo de acceso falló: ${resultado.avisoInvitacion.detalle}`);
      }
      if (resultado.avisoInvitacion?.estado === 'simulada') setMensaje(`Arrendatario guardado; no hubo correo real. ${resultado.avisoInvitacion.detalle}`);
      onListo();
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <form noValidate className="formulario" onSubmit={enviar}>
      <label>Nombre<input required {...campo('nombre')} /></label>
      <label>Correo (con él entra a pagar)<input type="email" required {...campo('email')} /></label>
      <label>Teléfono para WhatsApp<input type="tel" autoComplete="tel" inputMode="tel" placeholder="+56 9 1234 5678" {...campo('telefono')} /></label>
      <label>Contraseña inicial<small className="sutil">{config.apiMode === 'mock' ? 'Demo local: usa la clave pública postllave. No enviamos correos ni guardamos contraseñas.' : 'Opcional, mínimo 8 caracteres. Sin contraseña intentamos enviar un correo para crearla.'}</small><input type="password" minLength={8} autoComplete="new-password" {...campo('clave')} /></label>
      <div className="fila-campos">
        <label>Arriendo (UF)<input type="number" step="0.1" min="1" max="500" required {...campo('montoUf')} /></label>
        <label>Día de pago<input type="number" min="1" max="28" required {...campo('diaPago')} /></label>
      </div>
      {error && <p className="error">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      <button className="boton" disabled={enviando || guardado}>{guardado ? 'Arrendatario guardado' : enviando ? 'Guardando…' : 'Guardar arrendatario'}</button>
    </form>
  );
}
