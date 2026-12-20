import { useState } from 'react';
import { Link } from 'react-router-dom';
import TamanoTexto from '../components/TamanoTexto.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';

// Login limpio: correo y contraseña. Los datos que faltan los revisa la API y salen en un pop-up.
export default function Login() {
  const { entrarConClave, recuperar } = useAuth();
  const [modo, setModo] = useState('entrar'); // entrar | recuperar
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState(null);
  const [form, setForm] = useState({ email: '', clave: '' });
  const campo = (k) => ({ name: k, value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  const cambiar = (m) => { setModo(m); setListo(null); };

  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    try {
      if (modo === 'recuperar') setListo((await recuperar(form.email)).mensaje);
      else await entrarConClave(form.email, form.clave);
    } catch {
      /* el pop-up ya avisó qué corregir */
    } finally {
      setOcupado(false);
    }
  };

  const titulo = { entrar: 'Entra a PostLlave', recuperar: 'Recupera tu contraseña' }[modo];

  return (
    <div className="login">
      <div className="login-caja">
        <div className="login-cabecera"><Link className="volver" to="/">Volver a la portada</Link><TamanoTexto /></div>
        <img className="login-logo" src="/llavi-cara.png" alt="" width="72" height="72" />
        <h1>{titulo}</h1>
        {modo === 'recuperar' && (
          <p className="sutil">Escribe tu correo y te mandamos un enlace para crear una contraseña nueva. Vence en 30 minutos.</p>
        )}

        {listo ? (
          <div className="login-listo">
            <p>{listo}</p>
            <button type="button" className="boton" onClick={() => cambiar('entrar')}>Volver a entrar</button>
          </div>
        ) : (
          <form noValidate className="formulario login-form" onSubmit={enviar}>
            <label>Correo<input type="email" autoComplete="email" {...campo('email')} /></label>
            {modo !== 'recuperar' && (
              <label>
                Contraseña
                <input type="password" autoComplete="current-password" {...campo('clave')} />
              </label>
            )}
            {modo === 'entrar' && (
              <button type="button" className="enlace login-olvido" onClick={() => cambiar('recuperar')}>¿Olvidaste tu contraseña?</button>
            )}
            <button className="boton" disabled={ocupado}>
              {modo === 'entrar' ? 'Entrar' : 'Enviar enlace'}
            </button>
          </form>
        )}

        <p className="login-pie">
          {modo === 'entrar' ? (
            <>¿Aún no tienes cuenta? Tu inmobiliaria te la entrega al recibir tu vivienda: te llegará un correo de PostLlave para crear tu contraseña.</>
          ) : (
            <button type="button" className="enlace" onClick={() => cambiar('entrar')}>Ya tengo cuenta, quiero entrar</button>
          )}
        </p>
      </div>
    </div>
  );
}
