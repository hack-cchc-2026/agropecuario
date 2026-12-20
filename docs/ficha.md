# Ficha del proyecto · PostLlave

| | |
|---|---|
| **Equipo** | Agropecuario |
| **Track** | 03 · Agentes para la cadena de valor |
| **Demo** | https://garantia-viva.vercel.app |
| **Repositorio** | https://github.com/hack-cchc-2026/agropecuario |

## Problema

Tras la entrega, la inmobiliaria responde por la vivienda 3 años en terminaciones, 5 en instalaciones y 10 en estructura (LGUC art. 18). La postventa se gestiona por correo y planillas: cada reclamo requiere una visita para clasificarlo, una discusión sobre si está cubierto y quién paga, y un seguimiento que el propietario no ve. Las fallas previsibles, como la humedad o la falta de mantención, se atienden cuando ya hay daño y cuestan más.

**Quién lo sufre:** el equipo de postventa de la inmobiliaria (carga manual y repetitiva), el propietario (no sabe en qué va su caso) y finanzas (no sabe qué gasto le corresponde y qué puede repetir contra la constructora o los subcontratistas).

## Solución

Un agente de postventa que atiende el reclamo de principio a fin:

1. **Recibe** el reclamo desde la app o por conversación, con foto.
2. **Clasifica** con IA (Google Gemini): categoría, responsable, costo estimado y la cita textual del manual del propietario que lo respalda.
3. **Aplica reglas en código** para lo que tiene consecuencia legal o de costo: plazo de garantía, cobertura, quién paga y cuándo decide una persona.
4. **Actúa:** los casos simples pueden generar una orden de trabajo, sin reservar una hora. Postventa coordina la visita y el cliente responde. Estructura, garantía vencida, baja confianza o costo alto esperan aprobación humana con el motivo explicado.
5. **Aprende:** cada corrección de postventa entra como ejemplo en las decisiones siguientes.
6. **Previene:** la revisión de mantenimiento cruza sensores, garantías por vencer y mantenciones, y genera alertas.
7. **Cierra la cuenta:** cada reclamo queda con su pagador, costo real, estado del gasto y un expediente con evidencia.

## Las cinco preguntas

| Pregunta | Respuesta |
|---|---|
| **¿Quién es su dueño?** | El área de postventa de la inmobiliaria. El superadmin escribe las instrucciones del agente (el texto que se agrega a su prompt) sin tocar código, el admin crea las cuentas de trabajadores, maestros y arrendatarios, y postventa responde por cada decisión que el agente toma. |
| **¿Cuándo actúa?** | Al enviar un reclamo al análisis o al escribir en el chat. Vercel Schedules programa una tarea diaria a las 8:00 de Chile para datos públicos, cobros, recordatorios y mantenimiento; la tarea de visitas libera propuestas vencidas y ofrece otro bloque. Las visitas realizadas se cierran manualmente. La entrega de avisos depende del proveedor. |
| **¿Hasta dónde llega sola?** | Clasifica, cita el manual y crea una orden cuando las reglas lo permiten. La agenda puede sugerir un bloque para urgencias, pero postventa coordina la visita y el cliente responde. Estructura, garantía vencida, baja confianza o costo alto pasan a revisión humana. El agente no realiza pagos. |
| **¿Cómo se corrige?** | Postventa aprueba, rechaza o corrige cada decisión en la bandeja, y la corrección entra como ejemplo en las siguientes. El trabajador reasigna o cancela visitas. El superadmin ajusta las instrucciones del agente. Las reglas con consecuencia legal o de costo (plazos de la LGUC, quién paga) están en código con tests, así que el modelo no las puede saltar. |
| **¿Qué necesita para funcionar en una empresa real?** | Cargar sus proyectos, viviendas, manual del propietario y proveedores (hoy son datos de ejemplo, más datos públicos de feriados, UF y permisos de edificación). Conectar sensores reales. Un número de WhatsApp Business y una cuenta de Mercado Pago de producción. Validar con su área legal los plazos y las reglas de quién paga. Y medir durante un piloto qué porcentaje de casos resuelve sin intervención. |

## Qué organizaciones conecta y qué ve cada una

El track pide cuidar qué datos ve cada parte. Los permisos se aplican en la API (no en la pantalla) y el agente conversa con los permisos de quien le escribe, así que tampoco puede ver más.

| Parte | Comparte | Ve |
|---|---|---|
| **Inmobiliaria (postventa)** | Decisiones, órdenes, agenda y reglas de pago | Todos los reclamos, viviendas, finanzas, cobranza y métricas |
| **Constructora y subcontratistas (maestros)** | Diagnóstico, visita realizada y evidencia | Solo las visitas que tienen asignadas y la dirección de cada una |
| **Propietario** | El reclamo con foto, y los datos de su arrendatario | Sus viviendas, garantías, reclamos y el estado de los cobros de sus arriendos |
| **Arrendatario** | Fallas de la vivienda que arrienda y sus pagos | Solo sus cobros y las solicitudes de esa vivienda |
| **Finanzas** | Costo real y estado del gasto | Quién paga cada reclamo, con la regla que lo decidió, y lo que se puede repetir contra la constructora |

## Cómo usa agentes

- **Agente clasificador** (Ruby + RubyLLM + `gemini-3.5-flash-lite`): una llamada con salida estructurada validada por esquema, con contexto traído de la API (vivienda, manual, proveedores, correcciones humanas).
- **Agente conversacional con herramientas** (`RubyLLM::Tool`): el cliente reclama y consulta sus garantías; postventa pregunta qué priorizar. Las herramientas llaman a la API con el token de la persona, así el agente nunca ve más de lo que ella puede ver.
- **Humano en el ciclo:** bandeja de aprobación con motivos, correcciones que retroalimentan al agente e instrucciones de la inmobiliaria que el superadmin edita sin tocar código.

## Valor para la cadena de valor

- **Postventa:** automatiza la clasificación y la orden de casos permitidos; conserva la coordinación y las excepciones humanas.
- **Propietario:** ve la cita del manual y el siguiente paso; la fecha solo es una visita confirmada después de coordinarla y aceptarla.
- **Inmobiliaria y finanzas:** quién paga cada reclamo según regla explícita, costo real contra estimado y lo que se puede repetir a constructora y subcontratistas.
- **Constructora:** órdenes con diagnóstico, agenda y cierre con foto de evidencia.

## Tecnología

| Capa | Elección | Por qué |
|---|---|---|
| Agente | Ruby, RubyLLM 2.2, Google Gemini (`gemini-3.5-flash-lite`) | Herramientas y salida estructurada con poco código; RubyLLM permite cambiar a Claude con una variable |
| API | Java 21 + Javalin | Única puerta a los datos: permisos por rol y validación |
| Frontend | React + Vite | Panel por rol, sin librerías de UI |
| Datos | Supabase (Postgres + Storage) | Base gestionada y fotos con URLs firmadas |
| Despliegue | Vercel Services (3 servicios, un proyecto) | Despliegue atómico y previews por rama |

**Seguridad:** secretos solo en variables cifradas del servidor; la API usa un rol de base de datos con permisos mínimos; el agente solo acepta llamadas firmadas por la API; las fotos se sirven con URLs que vencen en 1 hora.

## Estado

Implementado: seis roles (superadmin, admin, trabajador, cliente, maestro y arrendatario), reclamos con ID, evidencia y criticidad, revisión humana, mantenimiento predictivo, mapa, agenda, órdenes y cierre, chat con herramientas y límites de temas, finanzas, arriendos, cobros y tareas programadas. La interfaz incluye tarjetas, anillos de garantías 10/5/3 con fechas DOM/CBR y tema/texto ajustables. Frontend, API y agente tienen pruebas automáticas y compilaciones definidas en [GitHub Actions](../.github/workflows/).

El correo de acceso y un WhatsApp trial en inglés llegaron al destinatario de prueba; ese WhatsApp se envió directamente por la API de Twilio y no prueba confirmaciones automáticas de visitas. Twilio trial rechazó la llamada personalizada y crear una plantilla española; el español quedó pendiente por decisión del usuario. No se verificaron pagos reales. La demo local es simulada y el código de `dev-design` requiere su despliegue antes de atribuir sus mejoras a la URL pública. [Estado y límites de la demo](../README.md#experiencia-de-la-demo).

**Próximos pasos:** integrar sensores reales (hoy son lecturas de ejemplo), recibir reclamos por correo y WhatsApp (hoy esos canales solo envían avisos) y validar los plazos y reglas de pago con el área legal de una inmobiliaria.
