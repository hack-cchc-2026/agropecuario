# PostLlave — guion de demo (6:15)

**Hack CChC 2026 · Track 3: Agentes para la cadena de valor**

**Tesis:** PostLlave convierte un reclamo disperso en una orden trazable, con un responsable y un siguiente paso para propietario, postventa y maestro.

## Antes de salir

- Abrir la demo con cuentas y datos ficticios. Dejar listo un archivo de foto ficticio y tres sesiones: propietario, postventa y maestro. Si usan pestañas, comprobar que comparten los datos pero no pisan la sesión de otro rol.
- Ensayar un goteo sin señales de urgencia, una grieta diagonal que necesita revisión humana y una caída controlada solo del análisis. Guardar los tres IDs para seguirlos sin buscar por descripción.
- Tener una copia local ya levantada: desde `frontend/`, `npm ci` y luego `VITE_API_MODE=mock npm run dev`. Este modo usa reglas simuladas y almacenamiento del navegador: no ejecuta Gemini, ni envía WhatsApp, correo o llamadas reales.
- Mostrar las tarjetas de visitas, los anillos 10/5/3 con sus fechas DOM/CBR y **Apariencia** (tema claro/oscuro y texto ajustable), sin atribuir fechas a una vivienda que no las tenga.
- Para la llamada, usar el MP3 identificado como ejemplo; no confirma la visita. El correo de acceso y un WhatsApp trial en inglés llegaron al destinatario de prueba, pero la llamada real fue rechazada por Twilio y la plantilla española quedó pendiente. No presentar esos ensayos aislados como una confirmación automática multicanal. [Estado de los canales](../README.md#avisos-qué-se-comprobó-el-20-de-diciembre-de-2026).
- Mostrar el contraste entre declaración inicial, control de avance y commits/PR del evento. No atribuir al hackathon mejoras previas o posteriores.

## Cronómetro

| Tiempo | Quién | Pantalla y acción | Frase clave |
|---|---|---|---|
| 0:00–0:45 | Persona 1 | Una lámina: propietario → postventa → maestro. | «Sin un expediente común, postventa reconstruye el reclamo por teléfono y el maestro recibe datos incompletos. Aquí los tres siguen el mismo ID». |
| 0:45–1:55 | Persona 2 | **Reportar**: adjuntar una foto ficticia, describir un goteo y enviar. Mostrar recibo e ID; abrir **Mis solicitudes** y mostrar cobertura, cita y **Orden creada**. | «La decisión no se queda en el chat: en un caso claro y permitido por las reglas, Llavi crea una orden. La fecha orientativa no es una reserva». |
| 1:55–3:10 | Persona 2 | **Por revisar**: buscar el ID de la grieta. Leer el motivo, la cita y la confianza estimada. Cambiar el responsable según el caso ficticio, registrar la razón y mostrar el aviso de corrección guardada. | «Estructura siempre pasa por una persona. La confianza orienta, no autoriza. La corrección queda registrada y sirve de ejemplo; no reentrenamos el modelo». |
| 3:10–4:30 | Persona 2 | **Órdenes → Agenda**: abrir el ID del goteo, elegir bloque y proponer. Desde agenda de postventa, **Confirmar bloque**; como propietario, **Confirmo** en **Mis visitas**. Cambiar al maestro y mostrar fecha, ID y **Visita confirmada**. | «Una orden no es una cita. Postventa coordina, el propietario acepta o pide otro horario y el maestro ejecuta y registra el trabajo. No hay confirmación del maestro antes de la visita». |
| 4:30–5:15 | Persona 2 | **Reportar** con caída controlada. Mostrar «El reclamo está guardado» y abrir ese ID en **Mis solicitudes**; como postventa, localizarlo en **Reclamos** o **Por revisar** si el agente registró una salida de contingencia. | «Si el análisis falla, no se pierde el trabajo ni pedimos que se envíe dos veces. Postventa retoma el caso». |
| 5:15–6:15 | Persona 1 | Una lámina: métricas, alcance del piloto, avance del evento y decisión que pedimos al jurado. | «Probemos en un edificio, con postventa responsable y un manual validado. Mediremos velocidad y errores; no afirmamos todavía un ahorro en producción». |

## Evidencia para cada criterio

| Evaluación | Criterio y peso | Qué mostrar |
|---|---|---|
| Preselección | Pertinencia frente al desafío · **25%** | El traspaso entre propietario, inmobiliaria/postventa y maestro, con un expediente compartido. |
| Preselección | Avance construido durante la hackathon · **30%** | Comparación con la declaración inicial y el control de avance, más pruebas y commits fechados del equipo. |
| Preselección | Calidad y adecuación de las decisiones técnicas · **25%** | Clasificación con manual, reglas separadas del modelo, permisos por rol, revisión humana y falla sin pérdida del reclamo. |
| Preselección | Valor de uso y experiencia · **20%** | Adjuntar evidencia, entender quién actúa ahora y confirmar en el mismo flujo sin volver a ingresar datos. |
| Final | Demostración funcional · **30%** | Los tres casos con IDs y el recorrido hasta la agenda del maestro. |
| Final | Pertinencia y potencial de impacto · **25%** | Un piloto en postventa y métricas comparables con el proceso manual. |
| Final | Calidad y adecuación de las decisiones técnicas · **25%** | Motivo de escalamiento, cita verificable, corrección persistida, permisos y degradación explícita. |
| Final | Claridad de la presentación y del uso previsto · **20%** | Mostrar el siguiente responsable en cada pantalla y cerrar con el dueño, límites y requerimientos del piloto. |

Fuente: [Bases Generales v4, rúbricas y Anexo 1](https://cdn.prod.website-files.com/66e838bf0c96df9e55a46891/6b2448a067a3d05424be0bc5_v4%20Bases%20Generales%20Hack%20CChC%202026.pdf).

## Métricas y cinco preguntas del Anexo 1

- **En vivo, datos simulados:** tres casos, una orden automática para el caso simple, una corrección humana, un reclamo conservado en la falla inducida. Contar y mostrar solo lo que ocurra. Cronometrar desde envío hasta orden o derivación en el ensayo; no extrapolar a operación real.
- **Piloto propuesto, no medido:** comparar mediana de tiempo de triaje, intervenciones por reclamo, proporción de citas verificables y casos sensibles liberados incorrectamente. Separar por tipo y complejidad; postventa etiqueta los resultados.
- **Dueño:** jefatura de postventa; asigna casos, aprueba reglas con el equipo responsable y monitorea excepciones.
- **Cuándo actúa:** al guardar y enviar el reclamo al análisis; en chat responde a una consulta dentro del rol del usuario.
- **Hasta dónde llega sola:** clasifica, cita y crea órdenes cuando las reglas lo permiten. Postventa decide excepciones y coordina la visita; el cliente responde y el maestro registra el trabajo realizado.
- **Cómo se corrige:** postventa cambia categoría, cobertura o responsable y registra la razón; los ejemplos persistidos sirven de contexto en análisis posteriores.
- **Qué necesita en una empresa real:** manual autorizado y versionado, catálogo de viviendas y maestros, reglas validadas, cuentas con permisos, almacenamiento privado, trazabilidad y revisión periódica de decisiones.

## Plan B y preguntas del jurado

- **Gemini falla, pero la API está disponible:** mostrar primero el recibo del reclamo real de prueba y la derivación a postventa. Completar la explicación con un caso prevalidado; no presentar una decisión simulada como respuesta del modelo.
- **Sin internet o API:** usar el servidor local ya levantado y anunciar «modo simulado». Para ensayar el tercer caso en ese modo, activar *Offline* en DevTools cuando el formulario ya está cargado, enviar y luego restaurar la conexión. Si ni eso está disponible, usar las capturas del ensayo y decir qué parte no es en vivo.
- **¿No es solo un chat?** El flujo persiste el reclamo, crea una orden si corresponde y muestra qué persona toma el siguiente paso.
- **¿Qué pasa si el modelo inventa una cita o una cobertura?** El manual aporta evidencia y las reglas calculan cobertura; los casos sensibles se revisan. En el piloto se evalúa cada cita de la muestra contra el manual, no se presume exactitud.
- **¿Qué impide que un propietario agende por su cuenta?** El agendamiento lo autoriza la API por rol. El propietario consulta y responde sobre sus propias visitas.
- **¿Ya lograron ahorro?** No en producción. Los datos de demo son simulados; la comparación propuesta mide tiempos e intervenciones por tipo de caso.
- **¿Qué integran primero?** Un edificio, un manual aprobado y el equipo de postventa con permisos y responsables definidos; canales y ERP después de validar el flujo.
