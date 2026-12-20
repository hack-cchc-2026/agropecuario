import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import TamanoTexto from '../components/TamanoTexto.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';

// Llega desde el enlace del correo: crea la contraseña nueva y entra.
export default function Restablecer() {
  const { restablecer } = useAuth();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const [clave, setClave] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    try {
      await restablecer(params.get('token') || '', clave);
      navegar('/', { replace: true });
    } catch {
      setOcupado(false);
    }
  };

  return (
    <div className="login">
      <div className="login-caja">
        <TamanoTexto />
        <Link className="volver" to="/entrar">Volver a entrar</Link>
        <img className="login-logo" src="/llavi-cara.png" alt="" width="72" height="72" />
        <h1>{params.get('bienvenida') ? 'Bienvenido a PostLlave: crea tu contraseña' : 'Crea tu contraseña nueva'}</h1>
        <p className="sutil">Usa al menos 8 caracteres. Después entras directo a tu cuenta.</p>
        {restablecer ? (
          <form noValidate className="formulario login-form" onSubmit={enviar}>
            <label>Contraseña nueva<input type="password" name="clave" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} /></label>
            <button className="boton" disabled={ocupado}>Guardar y entrar</button>
          </form>
        ) : (
          <p className="sutil">Esta demostración funciona sin servidor: aquí no se puede cambiar la contraseña.</p>
        )}
      </div>
    </div>
  );
}
