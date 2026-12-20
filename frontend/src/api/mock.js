// API simulada en el navegador para desarrollar y demostrar sin backend.
// Responde las mismas rutas que la API Java y guarda el estado en
// localStorage. El "agente" de este archivo es una simulación con reglas
// simples; el agente real vive en agent/ y usa Google Gemini.
import { USUARIOS_DEMO, arrendatarioIdMock, cuentasMock } from './usuarios-demo.js';
import { rutaAgenda, visitaParaOrden } from './mockAgenda.js';
import { rutaNegocio } from './mockNegocio.js';
import { garantiasVivienda, ETIQUETA_CATEGORIA, fechaCorta, PLAZOS_DEFAULT, hoyIso } from '../lib/garantia.js';
import { diaLargo } from '../lib/formato.js';

const CLAVE = 'agro.mock.v2';
const ORDEN_CRIT = { urgente: 0, moderada: 1, leve: 2 };
const ORDEN_PRIO = { alta: 0, media: 1, baja: 2 };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
const ahora = () => new Date().toISOString();
const masDias = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function semilla() {
  const diaVisitaDemo = new Date();
  const diaSemana = diaVisitaDemo.getDay();
  diaVisitaDemo.setDate(diaVisitaDemo.getDate() - (diaSemana === 1 ? 3 : diaSemana === 0 ? 2 : 1));
  const fechaVisitaDemo = `${diaVisitaDemo.getFullYear()}-${String(diaVisitaDemo.getMonth() + 1).padStart(2, '0')}-${String(diaVisitaDemo.getDate()).padStart(2, '0')}`;
  const descripcionVisitaDemo = 'Ventana del dormitorio no cierra bien.';
  const proximaVisita = new Date();
  do { proximaVisita.setDate(proximaVisita.getDate() + 1); } while ([0, 6].includes(proximaVisita.getDay()));
  const fechaProxima = `${proximaVisita.getFullYear()}-${String(proximaVisita.getMonth() + 1).padStart(2, '0')}-${String(proximaVisita.getDate()).padStart(2, '0')}`;
  const diagnosticoVisitaDemo = 'Ajuste de carro y cierre de ventana de aluminio.';
  const viviendas = [
    {
      id: 'viv-504', proyectoId: 'proy-aromos', proyectoNombre: 'Edificio Los Aromos', codigo: 'Torre A - 504',
      direccion: 'Av. Los Aromos 1200, Ñuñoa', fechaRecepcion: '2024-03-01', propietario: 'Matías Fuentes', arrendatario: null,
      fechaInscripcion: '2024-04-15', fuente: 'demo',
      equipos: [
        { tipo: 'calefont', marca: 'Splendid', instaladoEn: '2024-02-10', mantencionCadaMeses: 12 },
        { tipo: 'ventanas de aluminio', marca: 'Indalum', instaladoEn: '2024-01-20', mantencionCadaMeses: 12 },
      ],
    },
    {
      id: 'viv-302', proyectoId: 'proy-aromos', proyectoNombre: 'Edificio Los Aromos', codigo: 'Torre A - 302',
      direccion: 'Av. Los Aromos 1200, Ñuñoa', fechaRecepcion: '2024-03-01', propietario: 'Paula Herrera', arrendatario: 'Diego Soto',
      equipos: [{ tipo: 'calefont', marca: 'Splendid', instaladoEn: '2024-02-10', mantencionCadaMeses: 12 }],
    },
    {
      id: 'viv-1101', proyectoId: 'proy-quillay', proyectoNombre: 'Condominio El Quillay', codigo: 'Casa 11',
      direccion: 'Camino El Quillay 455, Puente Alto', fechaRecepcion: '2024-01-15', propietario: 'Rodrigo Muñoz', arrendatario: null,
      equipos: [{ tipo: 'termo eléctrico', marca: 'Rheem', instaladoEn: '2023-12-01', mantencionCadaMeses: 12 }],
    },
    {
      id: 'viv-0702', proyectoId: 'proy-quillay', proyectoNombre: 'Condominio El Quillay', codigo: 'Casa 7',
      direccion: 'Camino El Quillay 455, Puente Alto', fechaRecepcion: '2022-08-20', propietario: 'Javiera Pino', arrendatario: null,
      equipos: [],
    },
  ];

  const solicitudes = [
    {
      id: 'sol-001', viviendaId: 'viv-302', viviendaCodigo: 'Torre A - 302', estado: 'pendiente_aprobacion',
      descripcion: 'Apareció una grieta diagonal en el muro del living, cerca de la ventana. Mide como 40 cm.',
      fotoKey: null, disponibilidad: 'Sábados en la mañana', creadaEn: '2026-12-16T14:20:00Z', decisionId: 'dec-001', ordenId: null,
    },
    {
      id: 'sol-002', viviendaId: 'viv-1101', viviendaCodigo: 'Casa 11', estado: 'asignada',
      descripcion: 'Gotea la llave del lavamanos del baño principal.',
      fotoKey: null, disponibilidad: 'Tardes', creadaEn: '2026-12-15T10:05:00Z', decisionId: 'dec-002', ordenId: 'ord-001',
    },
    {
      id: 'sol-003', viviendaId: 'viv-0702', viviendaCodigo: 'Casa 7', estado: 'pendiente_aprobacion',
      descripcion: 'Se soltó el guardapolvo de la cocina y hay una fisura en la pintura del pasillo.',
      fotoKey: null, disponibilidad: 'Cualquier día', creadaEn: '2026-12-17T18:40:00Z', decisionId: 'dec-003', ordenId: null,
    },
    {
      id: 'sol-000', viviendaId: 'viv-504', viviendaCodigo: 'Torre A - 504', estado: 'agendada',
      descripcion: descripcionVisitaDemo, fotoKey: null, disponibilidad: 'Tardes',
      creadaEn: masDias(-4), decisionId: 'dec-000', ordenId: 'ord-002',
    },
    {
      id: 'sol-demo-cano', viviendaId: 'viv-504', viviendaCodigo: 'Torre A - 504', estado: 'agendada',
      descripcion: 'Revisar y reparar el caño que gotea bajo el lavaplatos.', disponibilidad: 'Mañana',
      creadaEn: ahora(), decisionId: null, ordenId: null,
    },
  ];

  const decisiones = [
    {
      id: 'dec-001', solicitudId: 'sol-001', estado: 'pendiente', creadaEn: '2026-12-16T14:21:10Z',
      descripcionSolicitud: solicitudes[0].descripcion, viviendaCodigo: 'Torre A - 302',
      categoria: 'estructura', cubierta: true, venceGarantia: '2034-03-01', responsable: 'constructora',
      fechaPropuesta: masDias(3), requiereAprobacion: true,
      motivosAprobacion: ['Falla de estructura: siempre la revisa una persona'],
      motivo: 'Grieta diagonal en muro cerca de un vano: patrón compatible con falla estructural. Requiere visita de ingeniería.',
      cita: { documento: 'manual-propietario', pagina: 22, texto: 'Las fisuras diagonales en muros deben ser informadas de inmediato a la inmobiliaria.' },
      costoEstimado: null, confianza: 0.74, modelo: 'claude-opus-5-5',
      criticidad: 'urgente', prioridad: 'alta', urgenciaDias: 1,
      guiaManual: {
        resumen: 'No intervengas la grieta hasta la evaluación de ingeniería.',
        pasos: [
          'Toma una foto semanal con una regla al lado para registrar si crece.',
          'Evita colgar peso o perforar esa zona del muro.',
          'Avisa a conserjería si escuchas crujidos, ves desprendimientos o se traban puertas cercanas.',
        ],
        advertenciaSeguridad: 'No tapes ni pintes la fisura antes de la inspección técnica.',
        puedeResolverSolo: false, requiereEmergencia: false,
      },
    },
    {
      id: 'dec-002', solicitudId: 'sol-002', estado: 'automatica', creadaEn: '2026-12-15T10:06:00Z',
      descripcionSolicitud: solicitudes[1].descripcion, viviendaCodigo: 'Casa 11',
      categoria: 'instalacion', cubierta: true, venceGarantia: '2029-01-15', responsable: 'subcontratista:prov-2',
      fechaPropuesta: masDias(1), requiereAprobacion: false, motivosAprobacion: [],
      motivo: 'Filtración en grifería de baño: instalación sanitaria dentro de garantía. Se asigna al subcontratista de gasfitería.',
      cita: { documento: 'manual-propietario', pagina: 14, texto: 'Grifería y artefactos sanitarios: garantía de instalaciones.' },
      costoEstimado: 35000, confianza: 0.91, modelo: 'claude-opus-5-5',
      criticidad: 'moderada', prioridad: 'media', urgenciaDias: 2,
      guiaManual: {
        resumen: 'Contén el goteo para evitar humedad en el mueble del baño.',
        pasos: [
          'Cierra la llave de paso angular ubicada bajo el lavamanos.',
          'Coloca un recipiente o paño absorbente bajo la filtración.',
        ],
        advertenciaSeguridad: 'No desarmes la grifería si la red sigue presurizada.',
        puedeResolverSolo: false, requiereEmergencia: false,
      },
    },
    {
      id: 'dec-003', solicitudId: 'sol-003', estado: 'pendiente', creadaEn: '2026-12-17T18:41:00Z',
      descripcionSolicitud: solicitudes[2].descripcion, viviendaCodigo: 'Casa 7',
      categoria: 'terminacion', cubierta: false, venceGarantia: '2025-08-20', responsable: 'propietario',
      fechaPropuesta: null, requiereAprobacion: true,
      motivosAprobacion: ['Garantía de terminaciones vencida: rechazo lo confirma una persona'],
      motivo: 'Guardapolvo y pintura son terminaciones. La garantía de 3 años venció el 20-08-2025.',
      cita: { documento: 'manual-propietario', pagina: 9, texto: 'Terminaciones: pinturas, guardapolvos, cerámicas.' },
      costoEstimado: null, confianza: 0.88, modelo: 'claude-opus-5-5',
      criticidad: 'leve', prioridad: 'baja', urgenciaDias: 7,
      guiaManual: {
        resumen: 'Es un detalle estético; puedes asegurarlo de forma segura sin esperar visita.',
        pasos: [
          'Limpia el polvo del sector y guarda el guardapolvo en un lugar seco.',
          'Si deseas fijarlo tú, usa adhesivo de montaje para madera siguiendo el tiempo de secado del envase.',
        ],
        advertenciaSeguridad: null,
        puedeResolverSolo: true, requiereEmergencia: false,
      },
    },
    {
      id: 'dec-000', solicitudId: 'sol-000', estado: 'automatica', creadaEn: masDias(-4),
      descripcionSolicitud: descripcionVisitaDemo, viviendaCodigo: 'Torre A - 504',
      categoria: 'instalacion', cubierta: true, venceGarantia: '2029-03-01', responsable: 'constructora',
      fechaPropuesta: fechaVisitaDemo, requiereAprobacion: false, motivosAprobacion: [],
      motivo: diagnosticoVisitaDemo, requiereVisita: true,
    },
  ];

  const ordenes = [
    {
      id: 'ord-001', solicitudId: 'sol-002', decisionId: 'dec-002', viviendaCodigo: 'Casa 11',
      descripcion: solicitudes[1].descripcion, categoria: 'instalacion', diagnostico: decisiones[1].motivo,
      responsable: 'subcontratista:prov-2', estado: 'asignada', fechaPropuesta: masDias(1), fechaVisita: null,
      fotoUrl: null, fotoCierreKey: null, observaciones: null,
    },
    {
      id: 'ord-002', solicitudId: 'sol-000', decisionId: 'dec-000', viviendaCodigo: 'Torre A - 504',
      descripcion: descripcionVisitaDemo, categoria: 'instalacion',
      diagnostico: diagnosticoVisitaDemo, responsable: 'constructora',
      estado: 'agendada', fechaPropuesta: fechaVisitaDemo, fechaVisita: fechaVisitaDemo, fotoUrl: null, fotoCierreKey: null, observaciones: null,
    },
  ];

  const alertas = [
    { id: 'al-1', viviendaId: 'viv-1101', viviendaCodigo: 'Casa 11', tipo: 'garantia_por_vencer', severidad: 'advertencia',
      mensaje: 'La garantía de terminaciones vence el 15-01-2027 (en menos de 30 días).', fecha: '2027-01-15', creadaEn: ahora() },
    { id: 'al-2', viviendaId: 'viv-504', viviendaCodigo: 'Torre A - 504', tipo: 'mantencion_proxima', severidad: 'info',
      mensaje: 'Mantención anual del calefont: corresponde en febrero.', fecha: '2027-02-10', creadaEn: ahora() },
    { id: 'al-3', viviendaId: 'viv-302', viviendaCodigo: 'Torre A - 302', tipo: 'sensor_fuera_de_rango', severidad: 'critica',
      mensaje: 'Humedad del baño en 84% por tres días seguidos (umbral 70%). Posible filtración o falta de ventilación.', fecha: hoyIso(), creadaEn: ahora() },
  ];

  const lecturas = [];
  for (let i = 6; i >= 0; i--) {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() - i);
    lecturas.push({ viviendaId: 'viv-302', tipo: 'humedad', valor: [62, 66, 71, 79, 83, 84, 84][6 - i], unidad: '%', umbral: 70, medidaEn: fecha.toISOString() });
    lecturas.push({ viviendaId: 'viv-504', tipo: 'humedad', valor: [55, 54, 57, 56, 58, 55, 56][6 - i], unidad: '%', umbral: 70, medidaEn: fecha.toISOString() });
    lecturas.push({ viviendaId: 'viv-1101', tipo: 'consumo_agua', valor: [310, 295, 320, 300, 305, 315, 298][6 - i], unidad: 'L/día', umbral: 600, medidaEn: fecha.toISOString() });
  }
  lecturas.forEach((l) => (l.fueraDeRango = l.valor > l.umbral));

  const mantenciones = {
    'viv-504': [
      { id: 'm-1', tarea: 'Limpiar rieles y desagües de ventanas', responsable: 'propietario', fecha: '2026-12-28', hecha: false },
      { id: 'm-2', tarea: 'Mantención anual del calefont (técnico certificado SEC)', responsable: 'propietario', fecha: '2027-02-10', hecha: false },
      { id: 'm-3', tarea: 'Revisar sellos de silicona en ducha y lavaplatos', responsable: 'propietario', fecha: '2027-03-01', hecha: false },
      { id: 'm-4', tarea: 'Ventilar baños y cocina a diario para evitar hongos', responsable: 'propietario', fecha: '2026-12-01', hecha: true },
    ],
  };

  const manual = [
    { documento: 'manual-propietario', pagina: 9, texto: 'Terminaciones: pinturas, guardapolvos, cerámicas, papeles murales y quincallería. Garantía de 3 años desde la recepción definitiva.' },
    { documento: 'manual-propietario', pagina: 14, texto: 'Instalaciones: redes de agua potable, alcantarillado, gas, electricidad, grifería y artefactos sanitarios. Garantía de 5 años.' },
    { documento: 'manual-propietario', pagina: 17, texto: 'Sellos de silicona en zonas húmedas: el propietario debe revisarlos y renovarlos cada 12 meses. Su deterioro no es falla de construcción.' },
    { documento: 'manual-propietario', pagina: 19, texto: 'Condensación y hongos: ventilar a diario. La humedad por falta de ventilación se considera mantención del propietario.' },
    { documento: 'manual-propietario', pagina: 22, texto: 'Las fisuras diagonales en muros y losas deben ser informadas de inmediato. Las fisuras capilares en pintura son normales por retracción.' },
    { documento: 'manual-propietario', pagina: 25, texto: 'Calefont: mantención anual por técnico certificado SEC. Sin mantención, la garantía del equipo puede perderse.' },
  ];

  const proveedores = [
    { id: 'prov-1', nombre: 'Constructora Andes', tipo: 'constructora', especialidad: 'Obra gruesa y terminaciones', ordenesAbiertas: 1, diasPromedioCierre: 6.5, reaperturas: 1 },
    { id: 'prov-2', nombre: 'Gasfitería Sur', tipo: 'subcontratista', especialidad: 'Sanitarias y gas', ordenesAbiertas: 1, diasPromedioCierre: 3.2, reaperturas: 0 },
    { id: 'prov-3', nombre: 'Aluminios Cordillera', tipo: 'subcontratista', especialidad: 'Ventanas', ordenesAbiertas: 0, diasPromedioCierre: 4.8, reaperturas: 2 },
  ];

  const config = { umbralConfianza: 0.7, montoMaximoSinAprobacion: 150000, diasAvisoGarantia: 30, plazosGarantiaAnios: { ...PLAZOS_DEFAULT } };

  const maestro = USUARIOS_DEMO.find((u) => u.rol === 'maestro');
  const visitas = [{
    id: 'vis-demo-002', solicitudId: 'sol-000', viviendaId: viviendas[0].id, clienteId: 'u-cliente',
    cliente: viviendas[0].propietario, maestroId: maestro.id, maestro: maestro.nombre, especialidad: maestro.especialidad,
    fecha: fechaVisitaDemo, hora: '15:00', estado: 'agendada', confirmacionCliente: 'confirmada',
    direccion: viviendas[0].direccion, unidad: viviendas[0].codigo, viviendaCodigo: viviendas[0].codigo,
    descripcion: descripcionVisitaDemo, creadaEn: masDias(-4),
  }, {
    id: 'vis-demo-cano', solicitudId: 'sol-demo-cano', viviendaId: viviendas[0].id, clienteId: 'u-cliente',
    cliente: viviendas[0].propietario, maestroId: maestro.id, maestro: maestro.nombre, especialidad: maestro.especialidad,
    fecha: fechaProxima, hora: '09:00', estado: 'agendada', confirmacionCliente: 'pendiente',
    direccion: viviendas[0].direccion, unidad: viviendas[0].codigo, viviendaCodigo: viviendas[0].codigo,
    descripcion: 'Revisar y reparar el caño que gotea bajo el lavaplatos.', creadaEn: ahora(),
  }];

  return { viviendas, solicitudes, decisiones, ordenes, visitas, alertas, lecturas, mantenciones, manual, proveedores, config, correcciones: [] };
}

function leer() {
  const raw = localStorage.getItem(CLAVE);
  if (raw) return JSON.parse(raw);
  const s = semilla();
  localStorage.setItem(CLAVE, JSON.stringify(s));
  return s;
}
function guardar(db) {
  localStorage.setItem(CLAVE, JSON.stringify(db));
}
export function reiniciarMock() {
  localStorage.removeItem(CLAVE);
}

function usuarioActual() {
  const raw = sessionStorage.getItem('agro.usuario');
  return raw ? cuentasMock().find((u) => u.id === JSON.parse(raw).id && u.activo !== false) : null;
}

// --- Simulación del agente (solo modo mock) ---------------------------------
const PALABRAS = [
  { categoria: 'estructura', re: /grieta|fisura diagonal|losa|viga|pilar|muro.*(grieta|fisura)|asentamiento/i },
  { categoria: 'instalacion', re: /gotea|filtra|filtración|agua|enchufe|eléctric|gas|calefont|desagüe|wc|lavamanos|ducha no|ventana no cierra|inundaci[oó]n|ca[nñ]er[ií]a/i },
  { categoria: 'mantencion_propietario', re: /hongo|moho|silicona|condensación|sello/i },
  { categoria: 'mal_uso', re: /golpe|rompí|se cayó|mascota|perforé/i },
  { categoria: 'terminacion', re: /pintura|guardapolvo|cerámica|puerta|piso|baldosa|papel|quincaller/i },
];

function simularDecision(db, sol) {
  const viv = db.viviendas.find((v) => v.id === sol.viviendaId);
  const categoria = (PALABRAS.find((p) => p.re.test(sol.descripcion)) || { categoria: 'terminacion' }).categoria;
  const cfg = db.config;
  let cubierta = false;
  let venceGarantia = null;
  const garantia = garantiasVivienda(viv, cfg.plazosGarantiaAnios).find((g) => g.tipo === categoria);
  if (['terminacion', 'instalacion', 'estructura'].includes(categoria)) {
    venceGarantia = garantia.vence;
    cubierta = garantia.vigente === true;
  }
  const responsable = !cubierta ? 'propietario' : categoria === 'instalacion' ? 'subcontratista:prov-2' : 'constructora';
  const confianza = categoria === 'terminacion' && !PALABRAS[4].re.test(sol.descripcion) ? 0.55 : 0.86;
  const motivos = [];
  if (garantia && !garantia.conocida) motivos.push('Falta la fecha legal de inicio: revisar documentos antes de decidir la cobertura');
  if (categoria === 'estructura') motivos.push('Falla de estructura: siempre la revisa una persona');
  if (!cubierta) motivos.push('Garantía rechazada o no aplica: lo confirma una persona');
  if (confianza < cfg.umbralConfianza) motivos.push(`Confianza ${confianza} bajo el umbral ${cfg.umbralConfianza}`);
  const pagina = { terminacion: 9, instalacion: 14, estructura: 22, mantencion_propietario: 17, mal_uso: 9 }[categoria];
  const frag = db.manual.find((m) => m.pagina === pagina);

  const desc = sol.descripcion;
  const riesgo = desc.replace(/\b(?:sin|no hay)\s+(?:riesgo de\s+)?(?:olor a gas|fuga de gas|humo|chispas?|corto\s*circuito|incendio|inundaci[oó]n|ca[nñ]er[ií]a rota|agua activa)\b/gi, '');
  const esEmergencia = /olor a gas|fuga de gas|humo|chispa|corto\s*circuito|incendio/i.test(riesgo);
  const urgenciaDias = categoria === 'estructura' || esEmergencia || /inundaci[oó]n|ca[nñ]er[ií]a rota|agua activa/i.test(riesgo)
    ? 1 : categoria === 'instalacion' ? 2 : 7;
  const criticidad = urgenciaDias === 1 ? 'urgente' : urgenciaDias <= 3 ? 'moderada' : 'leve';
  const diasRestantes = venceGarantia ? Math.ceil((new Date(venceGarantia) - new Date(hoyIso())) / 86400000) : null;
  const porVencer = cubierta && diasRestantes !== null && diasRestantes <= cfg.diasAvisoGarantia;
  const prioridad = criticidad === 'urgente' ? 'alta' : criticidad === 'moderada' ? (porVencer ? 'alta' : 'media') : (porVencer ? 'media' : 'baja');

  let guiaManual = null;
  if (/gas/i.test(desc) && esEmergencia) {
    guiaManual = {
      resumen: 'Posible fuga de gas: prioriza la seguridad de inmediato.',
      pasos: ['Ventila abriendo puertas y ventanas.', 'Si es seguro, cierra la llave de paso de gas.', 'Evacua el recinto y avisa a conserjería.'],
      advertenciaSeguridad: 'No enciendas ni apagues luces ni artefactos eléctricos.',
      puedeResolverSolo: false, requiereEmergencia: true,
    };
  } else if (esEmergencia) {
    guiaManual = {
      resumen: 'Riesgo eléctrico o de humo: aísla el circuito sin intervenir cables.',
      pasos: ['Si es seguro acceder al tablero, baja el automático correspondiente.', 'Aleja personas y objetos inflamables del sector.'],
      advertenciaSeguridad: 'No toques cables expuestos ni manipules el tablero con humedad.',
      puedeResolverSolo: false, requiereEmergencia: true,
    };
  } else if (categoria === 'estructura') {
    guiaManual = {
      resumen: 'No intervengas la grieta hasta la revisión de ingeniería.',
      pasos: ['Fotografía la grieta junto a una regla para seguir su evolución.', 'Evita colgar peso en el muro afectado.'],
      advertenciaSeguridad: 'No tapes ni pintes la fisura antes de la inspección.',
      puedeResolverSolo: false, requiereEmergencia: false,
    };
  } else if (categoria === 'instalacion' && /agua|gotea|filtra|filtraci[oó]n|lavamanos|ducha|wc|inundaci[oó]n|ca[nñ]er[ií]a/i.test(desc)) {
    guiaManual = {
      resumen: 'Contén el agua mientras llega el técnico.',
      pasos: ['Cierra la llave de paso del artefacto o la general de la vivienda.', 'Seca el sector y ubica un recipiente bajo el goteo.'],
      advertenciaSeguridad: 'No desarmes cañerías presurizadas ni uses enchufes cercanos si están húmedos.',
      puedeResolverSolo: false, requiereEmergencia: false,
    };
  } else if (categoria === 'mantencion_propietario') {
    guiaManual = {
      resumen: 'Corresponde a mantención preventiva que puedes realizar tú mismo.',
      pasos: ['Ventila el ambiente al menos 20 minutos diarios.', 'Limpia la superficie afectada con producto antihongos y verifica el sello de silicona.'],
      advertenciaSeguridad: 'Usa guantes y mantén el área ventilada al aplicar limpiadores.',
      puedeResolverSolo: true, requiereEmergencia: false,
    };
  }

  return {
    id: uid('dec'), solicitudId: sol.id, estado: motivos.length ? 'pendiente' : 'automatica', creadaEn: ahora(),
    descripcionSolicitud: sol.descripcion, viviendaCodigo: viv.codigo,
    categoria, cubierta, venceGarantia, responsable, fechaPropuesta: cubierta ? masDias(urgenciaDias) : null,
    requiereAprobacion: motivos.length > 0, motivosAprobacion: motivos,
    motivo: `Corresponde a ${ETIQUETA_CATEGORIA[categoria].toLowerCase()} según el manual del propietario (pág. ${pagina}). ${
      venceGarantia ? `Garantía ${cubierta ? 'vigente' : 'vencida'} desde la ${garantia.base} del ${fechaCorta(garantia.inicio)}.` : garantia ? 'Falta la fecha para calcular el plazo: lo revisará una persona.' : 'No es una falla cubierta por garantía.'
    }`,
    cita: frag ? { documento: frag.documento, pagina: frag.pagina, texto: frag.texto } : null,
    costoEstimado: null, confianza, modelo: 'simulacion-local',
    criticidad, prioridad, urgenciaDias, guiaManual,
  };
}

// Lo que ve el propietario: solo decisiones definitivas, sin confianza ni costo
const DECISION_FINAL = ['automatica', 'aprobada', 'corregida'];
function conResumen(db, sol) {
  if (!sol) return sol;
  const dec = db.decisiones.find((d) => d.id === sol.decisionId);
  if (!dec) {
    return { ...sol, criticidad: null, prioridad: null, urgenciaDias: null, guiaManual: null, resumen: null };
  }
  const base = {
    ...sol,
    criticidad: dec.criticidad || null,
    prioridad: dec.prioridad || null,
    urgenciaDias: dec.urgenciaDias ?? null,
    guiaManual: dec.guiaManual || null,
    estadoDecision: dec.estado,
    categoria: dec.categoria,
    responsable: dec.responsable,
  };
  if (!DECISION_FINAL.includes(dec.estado)) return { ...base, resumen: null };
  const { categoria, cubierta, venceGarantia, fechaPropuesta, motivo, cita } = dec;
  return { ...base, resumen: { categoria, cubierta, venceGarantia, fechaPropuesta, motivo, cita } };
}

function crearOrdenDesde(db, dec) {
  const sol = db.solicitudes.find((s) => s.id === dec.solicitudId);
  const visita = visitaParaOrden(db, sol.id);
  const orden = {
    id: uid('ord'), solicitudId: sol.id, decisionId: dec.id, viviendaCodigo: dec.viviendaCodigo,
    descripcion: sol.descripcion, categoria: dec.categoria, diagnostico: dec.motivo, responsable: dec.responsable,
    estado: visita ? 'agendada' : 'asignada', fechaPropuesta: dec.fechaPropuesta || masDias(3), fechaVisita: visita?.fecha || null,
    fotoUrl: null, fotoCierreKey: null, observaciones: null,
  };
  db.ordenes.push(orden);
  sol.estado = orden.estado;
  sol.ordenId = orden.id;
  return orden;
}

// --- Rutas -------------------------------------------------------------------
export async function mockFetch(method, path, body) {
  await esperar(150);
  const db = leer();
  const [ruta, query = ''] = path.split('?');
  const q = Object.fromEntries(new URLSearchParams(query));
  const u = usuarioActual();
  if (!u) throw Object.assign(new Error('Inicia sesión con una cuenta activa.'), { status: 401 });
  const seg = ruta.split('/').filter(Boolean);
  const res = (x) => JSON.parse(JSON.stringify(x));

  const viviendasVisibles = () => {
    if (u?.rol === 'cliente') return db.viviendas.filter((v) => v.id === u.viviendaId);
    if (u?.rol === 'arrendatario') return db.viviendas.filter((v) => arrendatarioIdMock(v) === u.id);
    return db.viviendas;
  };
  // El trabajador ve postventa, constructora y subcontratistas; el superadmin, todo
  const esMia = () => u?.rol === 'trabajador' || u?.rol === 'superadmin';

  const agenda = rutaAgenda(db, u, method, ruta, q, body, guardar);
  if (agenda !== undefined) return res(agenda);
  const negocio = rutaNegocio(db, u, method, ruta, q, body, guardar);
  if (negocio !== undefined) return res(negocio);

  if (seg[0] === 'viviendas') {
    if (seg.length === 1) return res(viviendasVisibles().filter((v) => !q.proyectoId || v.proyectoId === q.proyectoId));
    const viv = viviendasVisibles().find((v) => v.id === seg[1]);
    if (!viv) throw new Error('404 vivienda no encontrada');
    if (seg[2] === 'garantias') return garantiasVivienda(viv, db.config.plazosGarantiaAnios);
    if (seg[2] === 'fechas' && method === 'PATCH') {
      if (!['admin', 'superadmin', 'trabajador'].includes(u?.rol)) throw new Error('Solo el equipo de administración registra las fechas');
      const f = body.fechaInscripcion;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '') || !Number.isFinite(Date.parse(f)) || f > hoyIso()) throw new Error('Ingresa una fecha de inscripción válida y no futura');
      viv.fechaInscripcion = f;
      viv.ficha = { ...viv.ficha, fechaInscripcion: f };
      guardar(db);
      return viv;
    }
    if (seg[2] === 'mantenciones') return res(db.mantenciones[viv.id] || []);
    return res(viv);
  }

  if (seg[0] === 'solicitudes') {
    const visibles = db.solicitudes.filter((s) => viviendasVisibles().some((v) => v.id === s.viviendaId));
    if (method === 'POST' && seg[2] === 'analizar') {
      const sol = visibles.find((s) => s.id === seg[1]);
      if (!sol) throw new Error('Reclamo no encontrado.');
      if (sol.decisionId) return res(db.decisiones.find((d) => d.id === sol.decisionId));
      if (!navigator.onLine) return { modelo: 'ninguno' };
      sol.estado = 'en_analisis';
      guardar(db);
      await esperar(2500);
      const actual = leer();
      const s = actual.solicitudes.find((x) => x.id === sol.id);
      if (!s) throw new Error('Reclamo no encontrado.');
      if (s.decisionId) return res(actual.decisiones.find((d) => d.id === s.decisionId));
      const dec = simularDecision(actual, s);
      actual.decisiones.unshift(dec);
      s.decisionId = dec.id;
      s.estado = dec.requiereAprobacion ? 'pendiente_aprobacion' : 'asignada';
      if (!dec.requiereAprobacion) crearOrdenDesde(actual, dec);
      guardar(actual);
      return res(dec);
    }
    if (method === 'POST') {
      const opciones = viviendasVisibles();
      const viv = body.viviendaId ? opciones.find((v) => v.id === body.viviendaId) : opciones[0];
      if (!viv) throw new Error('No encontramos una vivienda para el reclamo.');
      if ((body.descripcion || '').trim().length < 10) throw new Error('Describe la falla con al menos 10 caracteres.');
      const sol = {
        id: uid('sol'), ...body, viviendaId: viv.id, viviendaCodigo: viv.codigo, viviendaDireccion: viv.direccion,
        estado: 'recibida', creadaEn: ahora(), decisionId: null, ordenId: null,
      };
      // Ventana posible de visita (el primer bloque libre de cualquier maestro); postventa confirma la hora exacta
      const libres = rutaAgenda(db, u, 'GET', '/agenda/bloques', { dias: 5 }, undefined, guardar)?.bloques || [];
      if (libres[0]) {
        const fin = libres.find((x) => x.fecha === libres[0].fecha && x.hora > libres[0].hora)?.hora || libres[0].hora;
        sol.propuestaVisita = { desde: `${libres[0].fecha} ${libres[0].hora}`, hasta: `${libres[0].fecha} ${fin}`, maestro: libres[0].maestro };
      }
      db.solicitudes.unshift(sol);
      guardar(db);
      return res(sol);
    }
    if (seg[1]) {
      const sol = visibles.find((s) => s.id === seg[1]);
      if (!sol) throw new Error('Reclamo no encontrado.');
      const orden = db.ordenes.find((o) => o.solicitudId === sol.id);
      return res({ ...conResumen(db, sol), orden });
    }
    let lista = visibles;
    if (q.estado) lista = lista.filter((s) => s.estado === q.estado);
    if (q.viviendaId) lista = lista.filter((s) => s.viviendaId === q.viviendaId);
    let salida = lista.map((s) => conResumen(db, s));
    if (q.criticidad) salida = salida.filter((s) => s.criticidad === q.criticidad);
    if (q.prioridad) salida = salida.filter((s) => s.prioridad === q.prioridad);
    if (q.ordenar === 'prioridad') {
      salida.sort((a, b) => (ORDEN_CRIT[a.criticidad] ?? 3) - (ORDEN_CRIT[b.criticidad] ?? 3)
        || (ORDEN_PRIO[a.prioridad] ?? 3) - (ORDEN_PRIO[b.prioridad] ?? 3));
    }
    return res(salida);
  }

  if (ruta === '/archivos/url-subida') {
    return { url: 'about:blank', key: `solicitudes/${uid('tmp')}/${body.nombre}` };
  }

  if (ruta === '/manual/buscar') {
    const palabras = (q.q || '').toLowerCase().split(/\s+/).filter((p) => p.length > 3);
    return res(
      db.manual
        .map((m) => ({ ...m, similitud: palabras.filter((p) => m.texto.toLowerCase().includes(p)).length / (palabras.length || 1) }))
        .filter((m) => m.similitud > 0)
        .sort((a, b) => b.similitud - a.similitud)
        .slice(0, Number(q.limite || 5)),
    );
  }

  if (seg[0] === 'decisiones') {
    if (seg.length === 1 && method === 'GET') {
      let listaDec = db.decisiones.filter((d) => !q.estado || d.estado === q.estado);
      if (q.criticidad) listaDec = listaDec.filter((d) => d.criticidad === q.criticidad);
      if (q.prioridad) listaDec = listaDec.filter((d) => d.prioridad === q.prioridad);
      listaDec = [...listaDec].sort((a, b) => (ORDEN_CRIT[a.criticidad] ?? 3) - (ORDEN_CRIT[b.criticidad] ?? 3)
        || (ORDEN_PRIO[a.prioridad] ?? 3) - (ORDEN_PRIO[b.prioridad] ?? 3));
      return res(listaDec);
    }
    const dec = db.decisiones.find((d) => d.id === seg[1]);
    if (!dec) throw new Error('404 decisión no encontrada');
    const sol = db.solicitudes.find((s) => s.id === dec.solicitudId);
    if (seg[2] === 'aprobar') {
      if (['terminacion', 'instalacion', 'estructura'].includes(dec.categoria) && !dec.venceGarantia) {
        throw new Error('Esta propuesta no pudo calcular la garantía. Completa la fecha y corrige la cobertura de la propuesta antes de aprobarla.');
      }
      dec.estado = 'aprobada';
      if (dec.cubierta) crearOrdenDesde(db, dec);
      else sol.estado = 'rechazada';
    } else if (seg[2] === 'corregir') {
      const original = { ...dec };
      Object.assign(dec, Object.fromEntries(Object.entries(body).filter(([k, v]) => k !== 'motivo' && v !== undefined && v !== '')));
      dec.estado = 'corregida';
      // El texto original del agente queda en correcciones (decisionOriginal); aquí manda la corrección
      dec.motivo = `Corregido por postventa: ${body.motivo}`;
      db.correcciones.unshift({ descripcionSolicitud: dec.descripcionSolicitud, decisionOriginal: original, ...body });
      if (dec.cubierta) crearOrdenDesde(db, dec);
      else sol.estado = 'rechazada';
    } else if (seg[2] === 'rechazar') {
      dec.estado = 'rechazada';
      sol.estado = 'recibida';
    }
    guardar(db);
    return res(dec);
  }

  if (seg[0] === 'ordenes') {
    const visitaIniciada = (o) => {
      const v = visitaParaOrden(db, o.solicitudId, o.fechaVisita);
      return o.fechaVisita && v && new Date(`${v.fecha}T${v.hora}`) <= new Date();
    };
    if (method === 'PATCH') {
      const o = db.ordenes.find((x) => x.id === seg[1]);
      if (!o) throw Object.assign(new Error('Orden no encontrada.'), { status: 404 });
      if (body.estado === 'cerrada' && !body.fotoCierreKey?.trim()) {
        throw Object.assign(new Error('Adjunta una foto del trabajo terminado.'), { status: 400, campos: ['fotoCierreKey'] });
      }
      if (body.estado === 'cerrada' && (o.estado !== 'agendada' || !visitaIniciada(o))) {
        throw Object.assign(new Error('Solo se cierran órdenes cuya visita agendada ya empezó'), { status: 409 });
      }
      Object.assign(o, body);
      const sol = db.solicitudes.find((s) => s.id === o.solicitudId);
      if (sol) sol.estado = o.estado === 'cerrada' ? 'cerrada' : o.estado === 'agendada' ? 'agendada' : sol.estado;
      guardar(db);
      return res(o);
    }
    return res(db.ordenes.filter((o) => esMia(o.responsable) && (!q.estado || o.estado === q.estado)
      && (q.paraCierre !== 'true' || visitaIniciada(o))));
  }

  if (ruta === '/alertas') {
    const visibles = viviendasVisibles().map((v) => v.id);
    return res(db.alertas.filter((a) => visibles.includes(a.viviendaId)).filter((a) => !q.viviendaId || a.viviendaId === q.viviendaId));
  }
  if (ruta === '/sensores/lecturas') {
    return res(db.lecturas.filter((l) => q.fueraDeRango === undefined || String(l.fueraDeRango) === q.fueraDeRango));
  }
  if (ruta === '/proveedores') return res(db.proveedores);
  if (ruta === '/agente/config') {
    if (method === 'PUT') {
      db.config = { ...body, instrucciones: db.config?.instrucciones ?? '' };
      guardar(db);
    }
    return res(db.config);
  }
  if (ruta === '/agente/chat' && method === 'POST') {
    const pregunta = body?.mensajes?.at(-1)?.texto || '';
    if (/visita|maestro|cu[aá]ndo|viene/i.test(pregunta)) {
      const soloUrgentes = /urgent|urgencia/i.test(pregunta);
      const visitas = rutaAgenda(db, u, 'GET', '/visitas', {}, undefined, guardar)
        .filter((v) => ['propuesta', 'agendada'].includes(v.estado) && new Date(`${v.fecha}T${v.hora}`) > new Date()
          && (!soloUrgentes || v.urgente));
      return res({ texto: visitas.length ? visitas.map((v) => `### Tu visita\n${v.maestro} tiene una visita ${v.estado === 'propuesta' ? 'propuesta' : 'agendada'} el ${diaLargo(v.fecha)} a las ${v.hora}.\n### Para qué va\n${v.descripcion || v.notas || 'Revisar el problema que reportaste.'}\n### Qué sigue\n${v.confirmacionCliente === 'confirmada' ? 'Ya confirmaste la hora.' : v.confirmacionCliente === 'rechazada' ? 'Pediste otra hora. Espera una nueva propuesta.' : 'En Mis visitas puedes escuchar la llamada de ejemplo y confirmar o pedir otra hora.'}`).join('\n\n')
        + '\n\n### Modo demostración\nEstos son datos de este navegador, no una respuesta del agente de Vercel.'
        : soloUrgentes ? '### Sin visitas urgentes\nNo hay visitas urgentes futuras visibles en esta cuenta.\n### Qué sigue\nRevisa la agenda para coordinar las demás visitas.\n### Modo demostración\nDatos de este navegador.'
          : '### Sin próximas visitas\nNo tienes visitas futuras en esta cuenta.\n### Qué sigue\nSi algo se rompió, usa Reportar un problema. El equipo de ayuda buscará una hora.\n### Modo demostración\nDatos de este navegador.', herramientas: ['ver_visitas'] });
    }
    return res({
      texto: '### Te ayudo paso a paso\nSi algo se rompió en tu casa, abre Reportar un problema y cuéntanos qué pasó.\n### Qué sigue\nEn Mis visitas verás quién va, cuándo y podrás confirmar la hora.\n### Modo demostración\nEsta respuesta es un ejemplo local. En Vercel responde el agente conectado; aquí no se registra un problema desde el chat.',
      herramientas: [],
    });
  }
  if (ruta === '/agente/instrucciones' && method === 'PUT') {
    db.config = { ...(db.config || {}), instrucciones: (body?.texto || '').trim() };
    guardar(db);
    return res({ instrucciones: db.config.instrucciones });
  }
  // Cuentas: los cambios del admin (correo, teléfono, nombre, estado) y las cuentas nuevas viven en el navegador
  const cuentas = () => JSON.parse(localStorage.getItem('agro.cuentas') || '{"editadas":{},"nuevas":[]}');
  const listaCuentas = cuentasMock;
  if (ruta === '/usuarios' && method === 'GET') return res(listaCuentas());
  if (ruta === '/usuarios' && method === 'POST') {
    const c = cuentas();
    const email = (body.email || '').trim().toLowerCase();
    const faltan = [['nombre', 'Nombre'], ['email', 'Correo'], ...(body.rol === 'cliente' ? [['viviendaId', 'Vivienda que compró']] : [])]
      .filter(([k]) => !String(body[k] || '').trim());
    if (faltan.length) {
      const e = new Error(`${faltan.length > 1 ? 'Faltan por' : 'Falta'} completar: ${faltan.map((f) => f[1]).join(', ')}`);
      e.campos = faltan.map((f) => f[0]);
      throw e;
    }
    if (listaCuentas().some((x) => x.email?.toLowerCase() === email)) throw new Error('Ese correo ya está registrado');
    const { clave, ...datos } = body;
    const nueva = { ...datos, email, id: `usr-${Date.now()}`, activo: true, conClave: Boolean(clave) };
    c.nuevas.push(nueva);
    localStorage.setItem('agro.cuentas', JSON.stringify(c));
    window.dispatchEvent(new Event('postllave:cuentas'));
    return res(nueva);
  }
  if (seg[0] === 'usuarios' && seg.length === 2 && method === 'PATCH') {
    const c = cuentas();
    const { clave, invitar, ...cambios } = body;
    if (cambios.email) {
      cambios.email = cambios.email.trim().toLowerCase();
      if (listaCuentas().some((x) => x.id !== seg[1] && x.email?.toLowerCase() === cambios.email)) throw new Error('Ese correo ya está registrado');
    }
    c.editadas[seg[1]] = { ...(c.editadas[seg[1]] || {}), ...cambios };
    localStorage.setItem('agro.cuentas', JSON.stringify(c));
    window.dispatchEvent(new Event('postllave:cuentas'));
    return res(listaCuentas().find((x) => x.id === seg[1]));
  }
  if (seg[0] === 'usuarios' && seg[2] === 'rol' && method === 'PUT') {
    const roles = JSON.parse(localStorage.getItem('agro.roles') || '{}');
    roles[seg[1]] = body.rol;
    localStorage.setItem('agro.roles', JSON.stringify(roles));
    window.dispatchEvent(new Event('postllave:cuentas'));
    const x = USUARIOS_DEMO.find((y) => y.id === seg[1]);
    return res({ ...x, rol: body.rol });
  }

  throw new Error(`Mock: ruta no implementada ${method} ${path}`);
}