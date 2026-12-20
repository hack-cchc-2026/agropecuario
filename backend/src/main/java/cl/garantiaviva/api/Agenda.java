package cl.garantiaviva.api;

import io.javalin.Javalin;
import io.javalin.http.Context;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static cl.garantiaviva.api.App.Falla;
import static cl.garantiaviva.api.App.Usuario;
import static cl.garantiaviva.api.App.cuerpo;
import static cl.garantiaviva.api.App.rol;
import static cl.garantiaviva.api.App.texto;
import static cl.garantiaviva.api.App.usuario;

/**
 * Agenda de visitas con 3 maestros. El cliente toma un bloque libre (queda ocupado),
 * el agente propone las urgencias y el trabajador tiene la última palabra. Una hora
 * después del inicio la visita se da por realizada y se envía el respaldo.
 */
final class Agenda {
    private static final List<String> AVISO_CLIENTE = List.of("whatsapp", "email");
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", new Locale("es", "CL"));

    private final Db db;
    private final Calendario cal;
    private final Avisos avisos;
    private volatile long ultimoCierre = 0;

    Agenda(Db db, Calendario cal, Avisos avisos) {
        this.db = db;
        this.cal = cal;
        this.avisos = avisos;
    }

    void registrar(Javalin app) {
        app.get("/api/maestros", ctx -> {
            rol(ctx, "propietario", "inmobiliaria", "admin", "maestro");
            ctx.json(db.lista("select m.id, m.nombre, m.especialidad, (select count(*) from visitas v where v.maestro_id = m.id"
                    + " and v.estado in ('propuesta','agendada') and v.fecha >= current_date) as proximas"
                    + " from usuarios m where m.rol = 'maestro' and m.activo order by m.nombre"));
        });
        app.get("/api/maestros/{id}/disponibilidad", ctx -> {
            String id = maestroEditable(ctx);
            ctx.json(db.lista("select dia_semana, to_char(hora, 'HH24:MI') as hora from disponibilidad_maestro"
                    + " where maestro_id = ? order by dia_semana, hora", id));
        });
        app.put("/api/maestros/{id}/disponibilidad", this::guardarDisponibilidad);

        app.get("/api/agenda/bloques", ctx -> {
            rol(ctx, "propietario", "inmobiliaria", "maestro", "arrendatario");
            int dias = Math.max(1, Math.min(15, parseInt(ctx.queryParam("dias"), 5)));
            LocalDateTime desde = Calendario.ahora().plusHours(1);
            String f = ctx.queryParam("desde");
            if (f != null && !f.isBlank()) {
                LocalDate d = LocalDate.parse(f);
                if (d.isAfter(desde.toLocalDate())) desde = d.atStartOfDay();
            }
            ctx.json(Map.of("bloques", cal.bloquesLibres(ctx.queryParam("maestroId"), desde, dias),
                    "horario", "Lunes a viernes, 9:00 a 17:30. Visitas de 1 hora: 9:00, 11:00, 13:00 y 15:00."));
        });

        app.get("/api/visitas", this::visitas);
        app.post("/api/visitas", this::agendar);
        app.post("/api/visitas/{id}/confirmar", this::confirmar);
        app.post("/api/visitas/{id}/reasignar", this::reasignar);
        app.post("/api/visitas/{id}/realizada", this::realizada);
        app.post("/api/visitas/{id}/cancelar", this::cancelar);
        app.post("/api/visitas/{id}/llamar", this::llamar);
        app.post("/api/visitas/{id}/cierre", this::cierre);
        app.get("/api/agenda/recomendacion", ctx -> {
            rol(ctx, "inmobiliaria");
            String sid = ctx.queryParam("solicitudId");
            if (sid == null || sid.isBlank()) throw new Falla(400, "Falta solicitudId");
            ctx.json(recomendar(sid));
        });
        app.post("/api/visitas/{id}/respuesta", ctx -> {
            Map<String, Object> v = visitaVisible(ctx, ctx.pathParam("id"));
            String digito = texto(cuerpo(ctx), "digito", true);
            ctx.json(registrarRespuesta((String) v.get("id"), digito, "app"));
        });

        // Twilio llama aquí con la tecla que marcó la persona (sin sesión: se valida la firma)
        app.post("/api/twilio/voz", this::respuestaTwilio);
        app.post("/api/twilio/estado", this::estadoTwilio);

        app.get("/api/notificaciones", ctx -> {
            Usuario u = usuario(ctx);
            int limite = Math.max(1, Math.min(200, parseInt(ctx.queryParam("limite"), 80)));
            if (u.es("inmobiliaria", "admin")) {
                ctx.json(db.lista("select n.id, n.canal, n.destino, n.asunto, n.mensaje, n.estado, n.proveedor, n.detalle, n.visita_id,"
                        + " n.cobro_id, n.creada_en, us.nombre as usuario from notificaciones n left join usuarios us on us.id = n.usuario_id"
                        + " order by n.creada_en desc limit ?", limite));
            } else {
                ctx.json(db.lista("select id, canal, destino, asunto, mensaje, estado, proveedor, detalle, visita_id, cobro_id, creada_en from notificaciones"
                        + " where usuario_id = ? order by creada_en desc limit ?", u.id(), limite));
            }
        });
        app.get("/api/avisos/estado", ctx -> ctx.json(avisos.estado()));
        app.get("/api/kpis", this::kpis);
    }

    // ------------------------------------------------------------- consultas

    static final String SQL_VISITA = "select v.id, v.solicitud_id, v.vivienda_id, vi.codigo as vivienda_codigo, v.maestro_id,"
            + " m.nombre as maestro, m.especialidad, v.cliente_id, c.nombre as cliente, to_char(v.fecha, 'YYYY-MM-DD') as fecha,"
            + " to_char(v.hora, 'HH24:MI') as hora, v.estado, v.urgente, v.direccion, v.unidad, v.telefono, v.notas,"
            + " v.confirmacion_cliente, v.creada_por, v.confirmada_por, v.creada_en, v.realizada_en, s.descripcion, s.motivo_urgencia,"
            + " v.vence_confirmacion, v.resultado, v.evidencia, v.firma_key, v.informe"
            + " from visitas v join usuarios m on m.id = v.maestro_id left join usuarios c on c.id = v.cliente_id"
            + " left join viviendas vi on vi.id = v.vivienda_id left join solicitudes s on s.id = v.solicitud_id";

    private void visitas(Context ctx) {
        cerrarVencidas();
        Usuario u = usuario(ctx);
        String estado = ctx.queryParam("estado");
        String filtro;
        Object[] p;
        if (u.es("inmobiliaria", "admin")) {
            filtro = " where (?::text is null or v.estado = ?)";
            p = new Object[]{estado, estado};
        } else if ("maestro".equals(u.rol())) {
            filtro = " where v.maestro_id = ? and (?::text is null or v.estado = ?)";
            p = new Object[]{u.id(), estado, estado};
        } else {
            filtro = " where (v.cliente_id = ? or v.vivienda_id = any(?::text[])) and (?::text is null or v.estado = ?)";
            p = new Object[]{u.id(), Acceso.arreglo(Acceso.viviendas(db, u)), estado, estado};
        }
        ctx.json(db.lista(SQL_VISITA + filtro + " order by v.urgente desc, v.fecha, v.hora", p));
    }

    Map<String, Object> visita(String id) {
        Map<String, Object> v = db.uno(SQL_VISITA + " where v.id = ?", id);
        if (v == null) throw new Falla(404, "Visita no encontrada");
        return v;
    }

    private Map<String, Object> visitaVisible(Context ctx, String id) {
        Map<String, Object> v = visita(id);
        Usuario u = usuario(ctx);
        if (u.es("inmobiliaria")) return v;
        if ("maestro".equals(u.rol()) && u.id().equals(v.get("maestroId"))) return v;
        if (u.id().equals(v.get("clienteId")) || Acceso.viviendas(db, u).contains(v.get("viviendaId"))) return v;
        throw new Falla(404, "Visita no encontrada");
    }

    // ----------------------------------------------------------------- agendar

    private void agendar(Context ctx) {
        // Las visitas las agenda postventa a partir del reclamo triado: el cliente solo indica su horario
        // al reportar y después confirma o pide cambiar la hora. Así no se gastan visitas en consultas menores.
        Usuario u = rol(ctx, "inmobiliaria");
        Map<String, Object> b = cuerpo(ctx);
        String maestro = texto(b, "maestroId", true);
        LocalDate fecha = LocalDate.parse(texto(b, "fecha", true));
        LocalTime hora = LocalTime.parse(texto(b, "hora", true));
        String vivienda = texto(b, "viviendaId", false);
        String solicitud = texto(b, "solicitudId", false);
        String direccion = texto(b, "direccion", true);
        String unidad = texto(b, "unidad", true);
        String telefono = texto(b, "telefono", true);
        String notas = texto(b, "notas", false);
        if (direccion.length() > 200 || unidad.length() > 60 || telefono.length() > 20 || (notas != null && notas.length() > 1000)) {
            throw new Falla(400, "Datos de la visita demasiado largos");
        }
        if (!telefono.replaceAll("[^0-9]", "").matches("\\d{8,12}")) throw new Falla(400, "Teléfono inválido");

        if (vivienda == null && solicitud != null) {
            Map<String, Object> s = db.uno("select vivienda_id from solicitudes where id = ?", solicitud);
            if (s == null) throw new Falla(404, "Reclamo no encontrado");
            vivienda = (String) s.get("viviendaId");
        }
        String cliente = texto(b, "clienteId", false);
        if (cliente == null && vivienda != null) {
            Map<String, Object> v = db.uno("select propietario_id from viviendas where id = ?", vivienda);
            if (v != null) cliente = (String) v.get("propietarioId");
        }
        if (Acceso.restringido(u)) {
            List<String> mias = Acceso.viviendas(db, u);
            if (vivienda == null && !mias.isEmpty()) vivienda = mias.get(0);
            if (vivienda != null && !mias.contains(vivienda)) throw new Falla(403, "Esa vivienda no es tuya");
            if (solicitud != null) {
                Map<String, Object> s = db.uno("select vivienda_id from solicitudes where id = ?", solicitud);
                if (s == null || !mias.contains(s.get("viviendaId"))) throw new Falla(403, "Ese reclamo no es tuyo");
            }
        }
        validarBloque(maestro, fecha, hora);

        boolean urgente = solicitud != null && db.uno("select 1 as ok from solicitudes s left join decisiones d on d.id = s.decision_id"
                + " where s.id = ? and (s.urgente or d.prioridad = 'urgente')", solicitud) != null;
        String id = insertarVisita(solicitud, vivienda, maestro, cliente, fecha, hora, "propuesta", urgente, direccion, unidad,
                telefono, notas, u.id());
        fijarPlazo(id, urgente);
        if (solicitud != null) {
            db.ejecutar("update solicitudes set revisada_en = coalesce(revisada_en, now()) where id = ?", solicitud);
        }
        Map<String, Object> v = visita(id);
        avisarPropuesta(v);
        ctx.status(201).json(v);
    }

    void validarBloque(String maestro, LocalDate fecha, LocalTime hora) {
        if (!Calendario.BLOQUES.contains(hora)) throw new Falla(400, "Elige un bloque: 9:00, 11:00, 13:00 o 15:00");
        if (Calendario.finDeSemana(fecha)) throw new Falla(400, "Los maestros atienden de lunes a viernes");
        String fer = cal.feriado(fecha);
        if (fer != null) throw new Falla(400, "Ese día es feriado (" + fer + ")");
        if (fecha.atTime(hora).isBefore(Calendario.ahora())) throw new Falla(400, "Ese bloque ya pasó");
        if (db.uno("select 1 as ok from usuarios where id = ? and rol = 'maestro' and activo", maestro) == null) {
            throw new Falla(400, "Maestro desconocido");
        }
        if (db.uno("select 1 as ok from disponibilidad_maestro where maestro_id = ? and dia_semana = ? and hora = ?::time",
                maestro, fecha.getDayOfWeek().getValue(), hora.toString()) == null) {
            throw new Falla(409, "El maestro no atiende en ese bloque");
        }
        if (db.uno("select 1 as ok from visitas where maestro_id = ? and fecha = ?::date and hora = ?::time"
                + " and estado in ('propuesta','agendada','realizada')", maestro, fecha.toString(), hora.toString()) != null) {
            throw new Falla(409, "Ese bloque ya está ocupado");
        }
    }

    private String insertarVisita(String solicitud, String vivienda, String maestro, String cliente, LocalDate fecha, LocalTime hora,
                                  String estado, boolean urgente, String direccion, String unidad, String telefono, String notas,
                                  String creadaPor) {
        try {
            Map<String, Object> r = db.uno("insert into visitas (solicitud_id, vivienda_id, maestro_id, cliente_id, fecha, hora, estado,"
                    + " urgente, direccion, unidad, telefono, notas, creada_por) values (?, ?, ?, ?, ?::date, ?::time, ?, ?, ?, ?, ?, ?, ?)"
                    + " returning id", solicitud, vivienda, maestro, cliente, fecha.toString(), hora.toString(), estado, urgente,
                    direccion, unidad, telefono, notas, creadaPor);
            return (String) r.get("id");
        } catch (RuntimeException e) {
            if (String.valueOf(e.getMessage()).contains("visitas_bloque_ocupado")) throw new Falla(409, "Ese bloque ya está ocupado");
            throw e;
        }
    }

    /** El cliente tiene 24 h para aceptar (2 h si es urgente); si no, el cupo se libera. */
    static final int PLAZO_HORAS = 24, PLAZO_URGENTE_HORAS = 2;

    private void fijarPlazo(String visitaId, boolean urgente) {
        db.ejecutar("update visitas set vence_confirmacion = now() + make_interval(hours => ?) where id = ?",
                urgente ? PLAZO_URGENTE_HORAS : PLAZO_HORAS, visitaId);
    }

    private void avisarPropuesta(Map<String, Object> v) {
        boolean urgente = Boolean.TRUE.equals(v.get("urgente"));
        avisos.aUsuario((String) v.get("clienteId"), AVISO_CLIENTE, "Le proponemos una visita",
                "Postventa le propone la visita del " + cuando(v) + " con " + v.get("maestro") + " (" + v.get("especialidad")
                        + "). Acéptela en PostLlave (Mis visitas) dentro de " + (urgente ? PLAZO_URGENTE_HORAS : PLAZO_HORAS)
                        + " horas; si no, liberamos el cupo y le ofrecemos la siguiente hora disponible.", (String) v.get("id"), null);
        avisos.aUsuario((String) v.get("maestroId"), List.of("whatsapp"), "Visita propuesta",
                "Visita propuesta el " + cuando(v) + " en " + v.get("direccion") + ", " + v.get("unidad")
                        + ". Queda firme cuando el cliente la acepte.", (String) v.get("id"), null);
    }

    /** Maestro recomendado para un reclamo: la especialidad que calza y su hora libre más próxima. */
    Map<String, Object> recomendar(String solicitudId) {
        Map<String, Object> s = db.uno("select s.descripcion, d.categoria from solicitudes s left join decisiones d on d.id = s.decision_id"
                + " where s.id = ?", solicitudId);
        if (s == null) throw new Falla(404, "Reclamo no encontrado");
        String clave = Urgencia.especialidad((String) s.get("descripcion"));
        if ("estructura".equals(s.get("categoria"))) clave = "terminac";
        List<String> preferidos = new ArrayList<>();
        for (Map<String, Object> m : db.lista("select id from usuarios where rol = 'maestro' and activo and especialidad ilike ?",
                "%" + clave + "%")) {
            preferidos.add((String) m.get("id"));
        }
        LocalDateTime desde = Calendario.ahora().plusHours(1);
        for (String p : preferidos) {
            List<Map<String, Object>> libres = cal.bloquesLibres(p, desde, 10);
            if (!libres.isEmpty()) {
                Map<String, Object> r = new LinkedHashMap<>(libres.get(0));
                r.put("motivo", "Especialidad que calza con el reclamo y su hora libre más próxima.");
                return r;
            }
        }
        Map<String, Object> b = cal.primerBloque(desde, preferidos);
        if (b == null) throw new Falla(409, "No quedan bloques libres en los próximos días");
        Map<String, Object> r = new LinkedHashMap<>(b);
        r.put("motivo", "Primer maestro con hora libre.");
        return r;
    }

    /** Ventana de visita posible que el agente le muestra al cliente al reportar (postventa la confirma). */
    Map<String, Object> ventanaPropuesta(String descripcion) {
        String clave = Urgencia.especialidad(descripcion);
        List<String> preferidos = new ArrayList<>();
        for (Map<String, Object> m : db.lista("select id from usuarios where rol = 'maestro' and activo and especialidad ilike ?",
                "%" + clave + "%")) {
            preferidos.add((String) m.get("id"));
        }
        LocalDateTime desde = Calendario.ahora().plusHours(20);
        List<Map<String, Object>> libres = preferidos.isEmpty() ? cal.bloquesLibres(null, desde, 5)
                : cal.bloquesLibres(preferidos.get(0), desde, 5);
        if (libres.isEmpty()) return null;
        Map<String, Object> a = libres.get(0);
        Map<String, Object> z = libres.get(Math.min(2, libres.size() - 1));
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("desde", a.get("fecha") + " " + a.get("hora"));
        r.put("hasta", z.get("fecha") + " " + LocalTime.parse((String) z.get("hora")).plusMinutes(Calendario.DURACION_MIN));
        r.put("maestroId", a.get("maestroId"));
        r.put("maestro", a.get("maestro"));
        r.put("especialidad", a.get("especialidad"));
        return r;
    }

    private void avisarAgendada(Map<String, Object> v) {
        String cuando = cuando(v);
        avisos.aUsuario((String) v.get("clienteId"), AVISO_CLIENTE, "Visita agendada",
                "Su visita quedó agendada para el " + cuando + " con " + v.get("maestro") + " ("
                        + v.get("especialidad") + "). Dirección: " + v.get("direccion") + ", " + v.get("unidad")
                        + ". Le llamaremos para confirmar.", (String) v.get("id"), null);
        avisos.aUsuario((String) v.get("maestroId"), List.of("whatsapp"), "Nueva visita",
                "Nueva visita el " + cuando + " en " + v.get("direccion") + ", " + v.get("unidad") + ".",
                (String) v.get("id"), null);
    }

    static String cuando(Map<String, Object> v) {
        LocalDate f = LocalDate.parse((String) v.get("fecha"));
        return f.format(DIA) + " a las " + v.get("hora");
    }

    // -------------------------------------------------------------- urgencias

    /**
     * Reclamo urgente: alerta crítica y visita PROPUESTA en el primer bloque libre
     * (hoy si es hábil y queda horario; si no, el siguiente día hábil a primera hora).
     * El trabajador la confirma o la cambia: tiene la última palabra.
     */
    Map<String, Object> proponerUrgente(String solicitudId, String motivo) {
        Map<String, Object> s = db.uno("select s.id, s.vivienda_id, s.descripcion, v.codigo, v.direccion, v.propietario_id"
                + " from solicitudes s join viviendas v on v.id = s.vivienda_id where s.id = ?", solicitudId);
        if (s == null) return null;
        db.ejecutar("update solicitudes set urgente = true, motivo_urgencia = ? where id = ?", motivo, solicitudId);

        LocalDateTime ahora = Calendario.ahora();
        LocalDate hoy = ahora.toLocalDate();
        boolean habilHoy = cal.habil(hoy);
        String feriadoHoy = cal.feriado(hoy);
        LocalDateTime desde = habilHoy ? ahora.plusHours(1) : cal.siguienteHabil(hoy).atStartOfDay();

        String clave = Urgencia.especialidad((String) s.get("descripcion"));
        List<String> preferidos = new ArrayList<>();
        for (Map<String, Object> m : db.lista("select id from usuarios where rol = 'maestro' and activo and especialidad ilike ?",
                "%" + clave + "%")) {
            preferidos.add((String) m.get("id"));
        }
        Map<String, Object> bloque = cal.primerBloque(desde, preferidos);

        String porque = habilHoy ? "hoy es día hábil"
                : (feriadoHoy != null ? "hoy es feriado (" + feriadoHoy + ")" : "hoy es fin de semana");
        String texto = "Reclamo urgente en " + s.get("codigo") + ": " + s.get("descripcion");
        db.ejecutar("insert into alertas (vivienda_id, tipo, severidad, mensaje, fecha) values (?, 'reclamo_urgente', 'critica', ?, ?::date)"
                + " on conflict do nothing", s.get("viviendaId"), texto, hoy.toString());

        Map<String, Object> r = new LinkedHashMap<>();
        r.put("urgente", true);
        r.put("motivo", motivo);
        r.put("contexto", porque);
        if (bloque == null) {
            r.put("mensaje", "Urgencia registrada. No quedan bloques libres esta semana: postventa la asignará a mano.");
            avisarTrabajadores("Reclamo urgente sin bloque libre", texto + ". No hay bloques libres: asígnalo a mano.", null);
            return r;
        }
        LocalDate fecha = LocalDate.parse((String) bloque.get("fecha"));
        LocalTime hora = LocalTime.parse((String) bloque.get("hora"));
        String visitaId = insertarVisita(solicitudId, (String) s.get("viviendaId"), (String) bloque.get("maestroId"),
                (String) s.get("propietarioId"), fecha, hora, "propuesta", true, (String) s.get("direccion"), (String) s.get("codigo"),
                null, motivo, "agente");
        fijarPlazo(visitaId, true);
        Map<String, Object> v = visita(visitaId);
        r.put("visita", v);
        r.put("mensaje", "Marcado como URGENTE (" + porque + "). Propuse la visita del " + cuando(v) + " con " + v.get("maestro")
                + ". Postventa la confirma o la cambia.");
        avisarTrabajadores("Urgencia: confirma la visita propuesta",
                texto + ". Propuesta: " + cuando(v) + " con " + v.get("maestro") + ". Entra a Agenda para confirmarla.", visitaId);
        avisos.aUsuario((String) s.get("propietarioId"), AVISO_CLIENTE, "Recibimos su urgencia",
                "Recibimos su urgencia. Propusimos la visita del " + cuando(v) + " a primera hora disponible."
                        + " Postventa la confirmará y le llamaremos.", visitaId, null);
        return r;
    }

    private void avisarTrabajadores(String asunto, String mensaje, String visitaId) {
        for (Map<String, Object> t : db.lista("select id from usuarios where rol = 'trabajador' and activo")) {
            avisos.aUsuario((String) t.get("id"), List.of("whatsapp", "email"), asunto, mensaje, visitaId, null);
        }
    }

    // --------------------------------------------------- acciones de la visita

    private void sincronizarOrden(Map<String, Object> v) {
        Object solicitud = v.get("solicitudId");
        if (solicitud == null) return;
        db.tx(() -> {
            // Crear la orden usa el mismo bloqueo: no perder una cancelación concurrente.
            db.uno("select id from solicitudes where id = ? for update", solicitud);
            db.ejecutar("with fecha as (select (select fecha from visitas where solicitud_id = ? and estado = 'agendada'"
                    + " order by creada_en desc, id desc limit 1) as visita)"
                    + " update ordenes set estado = case when fecha.visita is null then 'asignada' else 'agendada' end,"
                    + " fecha_visita = fecha.visita from fecha where solicitud_id = ? and estado in ('asignada','agendada')"
                    + " and (fecha.visita is not null or (estado = 'agendada' and fecha_visita = ?::date))",
                    solicitud, solicitud, v.get("fecha"));
            return null;
        });
    }

    private void confirmar(Context ctx) {
        Usuario u = rol(ctx, "inmobiliaria");
        Map<String, Object> v = visita(ctx.pathParam("id"));
        confirmarPropuesta(v, u.id(), false);
        Map<String, Object> nueva = visita((String) v.get("id"));
        avisarAgendada(nueva);
        llamarCliente(nueva);
        ctx.json(nueva);
    }

    private void confirmarPropuesta(Map<String, Object> v, String por, boolean aceptaCliente) {
        db.tx(() -> {
            if (db.ejecutar("update visitas set estado = 'agendada', confirmada_por = coalesce(confirmada_por, ?),"
                    + " confirmacion_cliente = case when ? then 'confirmada' else confirmacion_cliente end"
                    + " where id = ? and estado = 'propuesta'", por, aceptaCliente, v.get("id")) == 0) {
                throw new Falla(409, "Solo se confirman visitas propuestas");
            }
            if (v.get("solicitudId") != null) {
                db.ejecutar("update solicitudes set estado = 'agendada' where id = ? and estado not in ('cerrada','rechazada')",
                        v.get("solicitudId"));
            }
            sincronizarOrden(v);
            return null;
        });
    }

    private void reasignar(Context ctx) {
        rol(ctx, "inmobiliaria");
        Map<String, Object> v = visita(ctx.pathParam("id"));
        if (!List.of("propuesta", "agendada").contains(v.get("estado"))) throw new Falla(409, "La visita ya no se puede cambiar");
        Map<String, Object> b = cuerpo(ctx);
        String maestro = texto(b, "maestroId", true);
        LocalDate fecha = LocalDate.parse(texto(b, "fecha", true));
        LocalTime hora = LocalTime.parse(texto(b, "hora", true));
        boolean mismo = maestro.equals(v.get("maestroId")) && fecha.toString().equals(v.get("fecha"))
                && hora.toString().equals(v.get("hora"));
        if (!mismo) {
            db.tx(() -> {
                db.ejecutar("update visitas set estado = 'cancelada', cancelada_en = now() where id = ?", v.get("id"));
                validarBloque(maestro, fecha, hora);
                db.ejecutar("update visitas set maestro_id = ?, fecha = ?::date, hora = ?::time, estado = ?, cancelada_en = null,"
                        + " confirmacion_cliente = 'pendiente' where id = ?", maestro, fecha.toString(), hora.toString(),
                        v.get("estado"), v.get("id"));
                return null;
            });
        }
        Map<String, Object> nueva = visita((String) v.get("id"));
        if ("agendada".equals(nueva.get("estado"))) {
            sincronizarOrden(nueva);
            avisarAgendada(nueva);
        }
        ctx.json(nueva);
    }

    private void realizada(Context ctx) {
        Usuario u = usuario(ctx);
        Map<String, Object> v = visita(ctx.pathParam("id"));
        boolean suya = "maestro".equals(u.rol()) && u.id().equals(v.get("maestroId"));
        if (!suya && !u.es("inmobiliaria")) throw new Falla(403, "Solo el maestro de la visita o postventa");
        if (!"agendada".equals(v.get("estado"))) throw new Falla(409, "Solo se cierran visitas agendadas");
        java.time.LocalDateTime inicio = LocalDate.parse((String) v.get("fecha")).atTime(LocalTime.parse((String) v.get("hora")));
        if (Calendario.ahora().isBefore(inicio)) throw new Falla(409, "La visita aún no empieza: se marca realizada después de la hora agendada");
        String obs = texto(cuerpo(ctx), "observaciones", false);
        cerrar(v, obs, u.id());
        ctx.json(visita((String) v.get("id")));
    }

    private void cancelar(Context ctx) {
        Map<String, Object> v = visitaVisible(ctx, ctx.pathParam("id"));
        if (!List.of("propuesta", "agendada").contains(v.get("estado"))) throw new Falla(409, "La visita ya no se puede cancelar");
        db.tx(() -> {
            if (db.ejecutar("update visitas set estado = 'cancelada', cancelada_en = now() where id = ? and estado = ?",
                    v.get("id"), v.get("estado")) == 0) {
                throw new Falla(409, "La visita cambió de estado. Actualiza la agenda e inténtalo nuevamente");
            }
            if ("agendada".equals(v.get("estado"))) sincronizarOrden(v);
            return null;
        });
        avisos.aUsuario((String) v.get("maestroId"), List.of("whatsapp"), "Visita cancelada",
                "Se canceló la visita del " + cuando(v) + ". El bloque quedó libre.", (String) v.get("id"), null);
        ctx.json(visita((String) v.get("id")));
    }

    private void llamar(Context ctx) {
        Map<String, Object> v = visitaVisible(ctx, ctx.pathParam("id"));
        if (!"agendada".equals(v.get("estado"))) throw new Falla(409, "Solo se confirman visitas agendadas");
        if (!LocalDateTime.parse(v.get("fecha") + "T" + v.get("hora")).isAfter(Calendario.ahora())) {
            throw new Falla(409, "La hora de esta visita ya pasó; agenda una nueva antes de llamar");
        }
        if (db.uno("select id from notificaciones where visita_id = ? and canal = 'llamada'"
                + " and creada_en > now() - interval '1 minute' limit 1", v.get("id")) != null) {
            throw new Falla(429, "Espera un minuto antes de solicitar otra llamada");
        }
        String id = llamarCliente(v);
        Map<String, Object> n = db.uno("select id, estado, detalle from notificaciones where id = ?", id);
        Map<String, Object> resultado = new LinkedHashMap<>(n);
        resultado.put("notificacionId", id);
        resultado.put("modo", avisos.estado().get("llamada"));
        ctx.json(resultado);
    }

    private String llamarCliente(Map<String, Object> v) {
        String telefono = (String) v.get("telefono");
        if ((telefono == null || telefono.isBlank()) && v.get("clienteId") != null) {
            Map<String, Object> c = db.uno("select telefono from usuarios where id = ?", v.get("clienteId"));
            telefono = c == null ? null : (String) c.get("telefono");
        }
        String dia = LocalDate.parse((String) v.get("fecha")).format(java.time.format.DateTimeFormatter.ofPattern("EEEE d 'de' MMMM 'de' yyyy", java.util.Locale.forLanguageTag("es-CL")));
        String texto = "Hola, soy Llavi de PostLlave. " + (v.get("maestro") == null ? "Un maestro" : v.get("maestro"))
                + " irá a su casa el " + dia + " a las " + v.get("hora") + ". Motivo: "
                + (v.get("descripcion") == null ? "revisar el problema que reportó" : v.get("descripcion")) + ".";
        return avisos.llamarConfirmacion(v, telefono, texto);
    }

    Map<String, Object> registrarRespuesta(String visitaId, String digito, String via) {
        if (!List.of("1", "2").contains(digito)) throw new Falla(400, "Marca 1 para confirmar o 2 para pedir otra hora");
        Map<String, Object> v = visita(visitaId);
        String nuevo = "1".equals(digito) ? "confirmada" : "rechazada";
        if ("1".equals(digito) && "propuesta".equals(v.get("estado"))) {
            // El cliente acepta: la visita queda agendada (firme)
            confirmarPropuesta(v, "cliente", true);
            avisarAgendada(visita(visitaId));
        } else {
            db.ejecutar("update visitas set confirmacion_cliente = ? where id = ?", nuevo, visitaId);
        }
        db.ejecutar("insert into notificaciones (canal, usuario_id, asunto, mensaje, estado, proveedor, visita_id)"
                + " values ('llamada', ?, 'Respuesta a la llamada', ?, 'respondida', ?, ?)", v.get("clienteId"),
                "Marcó " + digito + ": " + ("1".equals(digito) ? "confirma la visita" : "pide cambiar la hora"), via, visitaId);
        if (!"1".equals(digito)) {
            avisarTrabajadores("El cliente pide cambiar la hora",
                    "La visita del " + cuando(v) + " en " + v.get("viviendaCodigo") + " necesita otra hora.", visitaId);
        }
        return visita(visitaId);
    }

    private void respuestaTwilio(Context ctx) {
        String visitaId = ctx.queryParam("visita");
        Map<String, String> params = new LinkedHashMap<>();
        ctx.formParamMap().forEach((k, vs) -> params.put(k, vs.isEmpty() ? "" : vs.get(0)));
        String url = avisos.urlPublica() + "/api/twilio/voz?visita=" + visitaId;
        if (!avisos.firmaTwilioValida(url, params, ctx.header("X-Twilio-Signature"))) {
            ctx.status(403).result("Firma inválida");
            return;
        }
        String digito = params.getOrDefault("Digits", "");
        String voz;
        try {
            registrarRespuesta(visitaId, digito, "twilio");
            voz = "1".equals(digito) ? "Gracias. Su visita quedó confirmada. Hasta pronto."
                    : "Entendido. Postventa le contactará para cambiar la hora. Hasta pronto.";
        } catch (Falla f) {
            voz = "No pudimos registrar esa respuesta. Confirme desde Mis visitas en PostLlave o pida ayuda al equipo. Hasta pronto.";
        }
        ctx.contentType("text/xml").result("<Response><Say language=\"es-MX\">" + voz + "</Say></Response>");
    }

    private void estadoTwilio(Context ctx) {
        Map<String, String> params = new LinkedHashMap<>();
        ctx.formParamMap().forEach((k, vs) -> params.put(k, vs.isEmpty() ? "" : vs.getFirst()));
        if (!avisos.firmaTwilioValida(avisos.urlPublica() + "/api/twilio/estado", params, ctx.header("X-Twilio-Signature"))) {
            ctx.status(403).result("Firma inválida");
            return;
        }
        String estado = params.getOrDefault("CallStatus", "");
        if (List.of("completed", "busy", "no-answer", "failed", "canceled").contains(estado)) {
            boolean completada = "completed".equals(estado);
            db.ejecutar("update notificaciones set estado = ?, detalle = ? where ref_externa = ? and canal = 'llamada' and proveedor = 'twilio'",
                    completada ? "enviada" : "fallida", completada ? "La llamada terminó. La visita solo se confirma al marcar 1."
                            : "La llamada no se completó (" + estado + "). Revisa el teléfono, permisos de Twilio para Chile o inténtalo nuevamente.", params.get("CallSid"));
        }
        ctx.status(204);
    }

    // ------------------------------------------------------- cierre automático

    /**
     * Propuestas que el cliente no aceptó a tiempo (24 h; 2 h si es urgente): el cupo se libera
     * y se le ofrece la siguiente hora libre del mismo maestro, con un plazo nuevo.
     * Las visitas agendadas ya no se cierran solas: las cierra el maestro con evidencia y firma.
     */
    void cerrarVencidas() {
        long t = System.currentTimeMillis();
        if (t - ultimoCierre < 30_000) return;
        ultimoCierre = t;
        for (Map<String, Object> f : db.lista("select id from visitas where estado = 'propuesta'"
                + " and vence_confirmacion is not null and vence_confirmacion < now() and confirmacion_cliente <> 'confirmada'")) {
            try {
                Map<String, Object> v = visita((String) f.get("id"));
                db.ejecutar("update visitas set estado = 'cancelada', cancelada_en = now(), resultado = 'vencida' where id = ?", v.get("id"));
                ofrecerSiguiente(v, "No alcanzó a aceptar la visita del " + cuando(v) + " y liberamos el cupo.");
            } catch (RuntimeException e) {
                System.err.println("liberar propuesta vencida falló: " + e.getMessage());
            }
        }
    }

    /** Nueva propuesta con la siguiente hora libre del mismo maestro (o del primero libre). */
    private Map<String, Object> ofrecerSiguiente(Map<String, Object> v, String porque) {
        LocalDateTime desde = Calendario.ahora().plusHours(1);
        List<Map<String, Object>> libres = cal.bloquesLibres((String) v.get("maestroId"), desde, 10);
        Map<String, Object> b = libres.isEmpty() ? cal.primerBloque(desde, List.of()) : libres.get(0);
        if (b == null) {
            avisarTrabajadores("Sin hora para reofrecer", porque + " No quedan bloques libres: asígnala a mano.", (String) v.get("id"));
            return null;
        }
        boolean urgente = Boolean.TRUE.equals(v.get("urgente"));
        String id = insertarVisita((String) v.get("solicitudId"), (String) v.get("viviendaId"), (String) b.get("maestroId"),
                (String) v.get("clienteId"), LocalDate.parse((String) b.get("fecha")), LocalTime.parse((String) b.get("hora")),
                "propuesta", urgente, (String) v.get("direccion"), (String) v.get("unidad"), (String) v.get("telefono"),
                (String) v.get("notas"), "sistema");
        fijarPlazo(id, urgente);
        Map<String, Object> nueva = visita(id);
        avisos.aUsuario((String) v.get("clienteId"), AVISO_CLIENTE, "Le ofrecemos otra hora",
                porque + " Le ofrecemos el " + cuando(nueva) + " con " + nueva.get("maestro") + ". Acéptela en PostLlave dentro de "
                        + (urgente ? PLAZO_URGENTE_HORAS : PLAZO_HORAS) + " horas.", id, null);
        return nueva;
    }

    /**
     * Cierre del maestro: terminada (con foto de la firma del cliente en el talonario y evidencia),
     * o propietario ausente / hay que volver (se ofrece la siguiente hora).
     */
    private void cierre(Context ctx) {
        Usuario u = usuario(ctx);
        Map<String, Object> v = visita(ctx.pathParam("id"));
        boolean suya = "maestro".equals(u.rol()) && u.id().equals(v.get("maestroId"));
        if (!suya && !u.es("inmobiliaria")) throw new Falla(403, "Solo el maestro de la visita o postventa");
        if (!List.of("agendada", "propuesta").contains(v.get("estado"))) throw new Falla(409, "La visita ya está cerrada");
        Map<String, Object> b = cuerpo(ctx);
        String resultado = texto(b, "resultado", true);
        if (!List.of("terminada", "ausente", "reagendar").contains(resultado)) throw new Falla(400, "Resultado inválido");
        String informe = texto(b, "informe", true);
        if (informe.length() < 5 || informe.length() > 2000) throw new Falla(400, "Escribe qué se hizo (5 a 2000 caracteres)");
        List<String> evidencia = new ArrayList<>();
        if (b.get("evidencia") instanceof List<?> l) {
            for (Object o : l) {
                String k = String.valueOf(o);
                if (!k.startsWith("solicitudes/")) throw new Falla(400, "Foto inválida");
                evidencia.add(k);
            }
        }
        if (evidencia.size() > 15) throw new Falla(400, "Máximo 15 fotos");
        String firma = texto(b, "firmaKey", false);
        String json = "[" + String.join(",", evidencia.stream().map(k -> "\"" + k.replace("\"", "") + "\"").toList()) + "]";
        if ("terminada".equals(resultado)) {
            if (firma == null || !firma.startsWith("solicitudes/")) {
                throw new Falla(400, "Falta la foto del talonario firmado por el cliente");
            }
            db.ejecutar("update visitas set estado = 'agendada' where id = ? and estado = 'propuesta'", v.get("id"));
            db.ejecutar("update visitas set resultado = 'terminada', evidencia = ?::jsonb, firma_key = ?, informe = ? where id = ?",
                    json, firma, informe, v.get("id"));
            cerrar(visita((String) v.get("id")), informe, u.id());
            ctx.json(visita((String) v.get("id")));
            return;
        }
        db.ejecutar("update visitas set estado = 'cancelada', cancelada_en = now(), resultado = ?, evidencia = ?::jsonb,"
                + " informe = ? where id = ?", resultado, json, informe, v.get("id"));
        if ("agendada".equals(v.get("estado"))) sincronizarOrden(v);
        String porque = "ausente".equals(resultado) ? "El maestro no encontró a nadie en la visita del " + cuando(v) + "."
                : "El maestro indicó que debe volver: " + informe;
        Map<String, Object> nueva = ofrecerSiguiente(v, porque);
        avisarTrabajadores("Visita " + ("ausente".equals(resultado) ? "sin propietario" : "por reagendar") + " (" + v.get("viviendaCodigo") + ")",
                porque + (nueva != null ? " Nueva propuesta: " + cuando(nueva) + "." : ""), (String) v.get("id"));
        ctx.json(nueva != null ? nueva : visita((String) v.get("id")));
    }

    private void cerrar(Map<String, Object> v, String observaciones, String por) {
        db.ejecutar("update visitas set estado = 'realizada', realizada_en = now(),"
                + " notas = coalesce(?, notas) where id = ? and estado = 'agendada'", observaciones, v.get("id"));
        String resumen = "Respaldo PostLlave: la visita del " + cuando(v) + " con " + v.get("maestro") + " en "
                + v.get("direccion") + ", " + v.get("unidad") + " quedó REALIZADA"
                + ". Postventa debe verificar y cerrar la reparación con una foto del trabajo terminado"
                + ". Código: " + v.get("id") + ".";
        avisos.aUsuario((String) v.get("clienteId"), AVISO_CLIENTE, "Su visita fue registrada", resumen, (String) v.get("id"), null);
        avisarTrabajadores("Visita realizada (" + v.get("viviendaCodigo") + ")", resumen + " Cerrada por: " + por + ".",
                (String) v.get("id"));
    }

    // ------------------------------------------------------------ disponibilidad

    private String maestroEditable(Context ctx) {
        Usuario u = usuario(ctx);
        String id = ctx.pathParam("id");
        if ("maestro".equals(u.rol()) && u.id().equals(id)) return id;
        if (u.es("inmobiliaria", "admin")) return id;
        throw new Falla(403, "Solo el maestro o postventa ven esta agenda");
    }

    @SuppressWarnings("unchecked")
    private void guardarDisponibilidad(Context ctx) {
        String id = maestroEditable(ctx);
        Object lista = cuerpo(ctx).get("bloques");
        if (!(lista instanceof List<?> bloques) || bloques.size() > 40) throw new Falla(400, "Envía la lista de bloques");
        db.tx(() -> {
            db.ejecutar("delete from disponibilidad_maestro where maestro_id = ?", id);
            for (Object o : bloques) {
                Map<String, Object> b = (Map<String, Object>) o;
                int dia = ((Number) b.get("diaSemana")).intValue();
                LocalTime h = LocalTime.parse(String.valueOf(b.get("hora")));
                if (dia < 1 || dia > 5 || !Calendario.BLOQUES.contains(h)) throw new Falla(400, "Bloque inválido");
                db.ejecutar("insert into disponibilidad_maestro (maestro_id, dia_semana, hora) values (?, ?, ?::time)"
                        + " on conflict do nothing", id, dia, h.toString());
            }
            return null;
        });
        ctx.json(db.lista("select dia_semana, to_char(hora, 'HH24:MI') as hora from disponibilidad_maestro where maestro_id = ?"
                + " order by dia_semana, hora", id));
    }

    // -------------------------------------------------------------------- KPIs

    /** Métricas de la inmobiliaria según el rol: postventa ve todo, el cliente sus propiedades. */
    private void kpis(Context ctx) {
        cerrarVencidas();
        Usuario u = usuario(ctx);
        Map<String, Object> r = new LinkedHashMap<>();
        if (u.es("inmobiliaria", "admin")) {
            r.put("alcance", "inmobiliaria");
            r.put("reclamos", db.uno("select count(*) filter (where estado not in ('cerrada','rechazada')) as abiertos,"
                    + " count(*) filter (where urgente and estado not in ('cerrada','rechazada')) as urgentes_abiertos,"
                    + " count(*) filter (where estado = 'cerrada') as cerrados, count(*) as total,"
                    + " count(*) filter (where creada_en > now() - interval '30 days') as ultimos_30_dias from solicitudes"));
            r.put("decisiones", db.uno("select count(*) filter (where estado = 'automatica') as automaticas,"
                    + " count(*) filter (where estado = 'pendiente') as pendientes_revision,"
                    + " round(avg(confianza)::numeric, 2) as confianza_promedio,"
                    + " coalesce(sum(costo_real), 0) as costo_real_total, coalesce(sum(costo_estimado), 0) as costo_estimado_total"
                    + " from decisiones"));
            r.put("tiempoCierreDias", db.uno("select round(avg(extract(epoch from (o.cerrada_en - s.creada_en)) / 86400)::numeric, 1)"
                    + " as promedio from ordenes o join solicitudes s on s.id = o.solicitud_id where o.cerrada_en is not null"));
            r.put("visitas", db.uno("select count(*) filter (where estado = 'propuesta') as propuestas_por_confirmar,"
                    + " count(*) filter (where estado = 'agendada') as agendadas, count(*) filter (where estado = 'realizada') as realizadas,"
                    + " count(*) filter (where estado = 'agendada' and confirmacion_cliente = 'confirmada') as confirmadas_por_cliente"
                    + " from visitas"));
            r.put("ocupacionMaestros", db.lista("select m.nombre, m.especialidad,"
                    + " count(v.id) filter (where v.estado in ('propuesta','agendada') and v.fecha between current_date and current_date + 6)"
                    + " as visitas_proximos_7_dias, count(v.id) filter (where v.estado = 'realizada') as realizadas"
                    + " from usuarios m left join visitas v on v.maestro_id = m.id where m.rol = 'maestro' group by m.id, m.nombre,"
                    + " m.especialidad order by m.nombre"));
            r.put("cobros", db.uno("select count(*) filter (where estado = 'atrasado') as atrasados,"
                    + " coalesce(sum(monto) filter (where estado = 'atrasado'), 0) as monto_atrasado,"
                    + " coalesce(sum(monto) filter (where estado = 'pagado' and date_trunc('month', pagado_en) = date_trunc('month', now())), 0)"
                    + " as recaudado_mes, count(*) filter (where estado = 'pendiente') as pendientes from cobros_estado"));
            r.put("alertasCriticas", db.uno("select count(*) as total from alertas where severidad = 'critica'"));
        } else {
            List<String> mias = Acceso.viviendas(db, u);
            Object arr = Acceso.arreglo(mias);
            r.put("alcance", "mis propiedades");
            r.put("propiedades", mias.size());
            r.put("reclamos", db.uno("select count(*) filter (where estado not in ('cerrada','rechazada')) as abiertos,"
                    + " count(*) filter (where estado = 'cerrada') as cerrados from solicitudes where vivienda_id = any(?::text[])", arr));
            r.put("visitas", db.uno("select count(*) filter (where estado in ('propuesta','agendada')) as proximas,"
                    + " count(*) filter (where estado = 'realizada') as realizadas from visitas where vivienda_id = any(?::text[])", arr));
            r.put("cobros", db.uno("select count(*) filter (where estado = 'atrasado') as atrasados,"
                    + " coalesce(sum(monto) filter (where estado <> 'pagado'), 0) as por_pagar,"
                    + " coalesce(sum(monto) filter (where estado = 'pagado' and tipo = 'arriendo'), 0) as arriendos_cobrados"
                    + " from cobros_estado where vivienda_id = any(?::text[])", arr));
        }
        ctx.json(r);
    }

    static int parseInt(String v, int defecto) {
        try {
            return v == null ? defecto : Integer.parseInt(v);
        } catch (NumberFormatException e) {
            return defecto;
        }
    }
}
