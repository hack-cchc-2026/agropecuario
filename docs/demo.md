# Guion de demo (3 minutos)

**Antes de empezar:** ensaya con las cuentas ficticias de la [demo local](../README.md#demo-local-en-modo-simulado). Ten listas las sesiones de **Cliente (Matías Fuentes)**, **Trabajador (Carla Rojas)** y **Arrendatario (Diego Soto)**. Distingue el simulador local de la [demo pública](https://garantia-viva.vercel.app/entrar): no asumas que su despliegue ya contiene `dev-design`.

**Estado verificado de avisos:** el correo de acceso y el WhatsApp trial en inglés llegaron al destinatario autorizado. WhatsApp se probó directamente contra Twilio, no como confirmación automática de PostLlave. La cuenta trial rechazó la llamada personalizada y crear una plantilla española; el usuario dejó el español pendiente. En esta presentación usa el MP3 como ejemplo y la confirmación desde la app; no anuncies llamadas, WhatsApp personalizados ni pagos reales operativos. [Resultados y límites](../README.md#avisos-qué-se-comprobó-el-20-de-diciembre-de-2026).

### Desplegar las garantías y los correos

- Aplicar las migraciones `20261220000014_conserva_asignaciones_y_fechas.sql` y `20261220000015_permite_enlaces_desde_api.sql`, y desplegar frontend, API y agente juntos. La primera conserva propietarios, viviendas principales, fechas CBR e invitaciones vigentes al reiniciar; la segunda permite crear enlaces únicamente al rol privado `api_garantia`. No desactivar RLS ni conceder acceso a `anon` o `authenticated`.
- En **Mi vivienda**, 10 y 5 años parten de recepción DOM; 3 años, de inscripción CBR. Si falta esa fecha, administración la registra. Una propuesta antigua calculada sin fecha exige corregir su cobertura y responsable: no basta con aprobarla después de registrar el documento.
- El MP3 **Escuchar ejemplo** no realiza llamadas, no confirma visitas ni envía avisos. La llamada real es una acción separada: marcar **1** confirma y **2** pide otro horario. Revisar **Avisos enviados** distingue solicitudes simuladas, enviadas, respondidas y fallidas.
- Los correos `@demo.cl` son simulados. Para una cuenta real, revisar el diagnóstico de Resend y verificar remitente/dominio; la presencia de variables no prueba entrega. Un HTTP 500 al crear el enlace es anterior al envío: revisar RLS de `recuperaciones_clave` antes de reenviar.
- **Apariencia** integra tema claro/oscuro y texto 90–150 %; ambos se conservan en este navegador. Para validar sin efectos externos, iniciar el frontend con `VITE_API_MODE=mock` y usar únicamente las cuentas demo.

## 0:00 – 0:20 · El problema
"Una inmobiliaria responde por cada vivienda hasta 10 años. Cada reclamo es un correo, una visita y una discusión sobre si la garantía cubre y quién paga. PostLlave es un agente que hace ese trabajo, conecta a la inmobiliaria, la constructora, el propietario y el arrendatario, y deja a postventa solo las decisiones que importan."

## 0:20 – 1:00 · Una urgencia en domingo (pestaña Cliente)
1. En el panel del agente escribe: *"Se rompió la llave del lavaplatos y sale mucha agua"*.
2. El agente registra el reclamo, lo clasifica (instalación, cubierta, cita del manual) y lo marca **URGENTE**. La regla está en código: funciona aunque el modelo falle.
3. Es domingo: no hay maestros. Propone el **primer bloque del lunes** con el maestro de gasfitería y muestra la guía para cortar el agua mientras llega.
4. Pregunta: *"¿Qué garantías tengo vigentes?"*. Responde con las fechas de su vivienda. "El agente usa los permisos de Matías: no puede ver la vivienda de otro."

## 1:00 – 1:45 · Postventa tiene la última palabra (pestaña Trabajador)
1. **Agenda de maestros**: la visita urgente aparece marcada en rojo con el motivo. Carla la **confirma** o la **reasigna** a otro bloque.
2. **Escuchar ejemplo de llamada**: reproduce el MP3 y muestra su texto, aclarando que no hace una llamada real. El cliente confirma o pide otra hora desde **Mis visitas**. El flujo telefónico 1/2 está implementado, pero no se completó una llamada real con la cuenta trial actual.
3. **Bandeja del agente**: la grieta diagonal es **estructura** y la decide una persona; la Casa 7 tiene la garantía **vencida**. Corrige uno: "esta corrección entra como ejemplo en las próximas decisiones".
4. **Mantenimiento predictivo**: la humedad del baño de Torre A - 302 sube 7 días seguidos (84% con umbral de 70%). Alerta antes de que haya daño. "Esta revisión corre sola todos los días a las 8:00."

## 1:45 – 2:20 · Arriendos y cobros (pestañas Cliente y Arrendatario)
1. Cliente → **Mis propiedades**: ve a su arrendatario y el estado de arriendo (en UF del día), luz, agua, gas y gastos comunes: pagado, pendiente o atrasado.
2. Arrendatario → **Mis pagos**: muestra los cargos como tarjetas. Si ensayas un pago en modo local, identifícalo como simulado; no se verificó un pago real de Mercado Pago.
3. "La tarea diaria solicita recordatorios. Que lleguen depende del proveedor: correo y WhatsApp tienen resultados y límites distintos, visibles en Avisos enviados."

## 2:20 – 3:00 · Finanzas y cierre (pestaña Trabajador)
1. **Quién paga**: cada reclamo con su pagador y la regla que lo decidió. **Resumen de costos**: lo que asume la inmobiliaria y lo que puede repetir contra la constructora y los subcontratistas.
2. **Métricas**: reclamos abiertos y urgentes, decisiones automáticas, ocupación de los maestros y cobros atrasados.
3. Cierre: "El modelo (Gemini) clasifica y cita el manual. Las reglas de garantía, urgencia, días hábiles, quién paga y la aprobación humana están en código con pruebas automáticas. Corre en Vercel y Supabase con datos públicos de Chile (feriados, UF y permisos de edificación)."

**Si algo falla en vivo:** sin clave del modelo, el chat lo dice y los reclamos quedan en la bandeja para revisión manual; la urgencia y la agenda siguen funcionando porque son reglas en código. Usa el reclamo ya clasificado de la Torre A - 504 (sol-000) para mostrar una decisión completa.
