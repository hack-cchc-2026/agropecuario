import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider.jsx';
import App from './App.jsx';
import Aviso from './components/Aviso.jsx';
import TamanoTexto from './components/TamanoTexto.jsx';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <TamanoTexto />
        <App />
        <Aviso />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
