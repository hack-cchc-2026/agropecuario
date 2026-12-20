package cl.garantiaviva.api;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.Javalin;
import io.javalin.http.Context;
import io.javalin.http.HttpStatus;
import io.javalin.json.JavalinJackson;

import java.net.http.HttpResponse;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.YearMonth;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * API de PostLlave. Todas las rutas viven bajo /api.
 * Autenticación: Bearer JWT (sesiones de demostración firmadas por esta API) o
 * X-Agent-Token para el agente Ruby.
 */
public final class App {

    /** Roles de negocio (superadmin, admin, trabajador, cliente) y los permisos históricos que heredan. */
    private static final Map<String, Set<String>> EQUIVALENTES = Map.of(
            "trabajador", Set.of("inmobiliaria", "constructora", "agente"),
            "cliente", Set.of("propietario"));

    record Usuario(String id, String nombre, String email, String rol, String empresaId, String viviendaId) {
        boolean es(String... roles) {
            if ("superadmin".equals(rol)) return true;
            for (String r : roles) {
                if (r.equals(rol) || EQUIVALENTES.getOrDefault(rol, Set.of()).contains(r)) return true;
            }
            return false;
        }
    }

    static final class Falla extends RuntimeException {
        final int estado;
        final List<String> campos;

        Falla(int estado, String mensaje) {
            this(estado, mensaje, List.of());
        }

        Falla(int estado, String mensaje, List<String> campos) {
            super(mensaje);
            this.estado = estado;
            this.campos = campos;
        }
    }

    /** Nombre legible de cada campo: es lo que ve la persona en el aviso de datos faltantes. */
    static final Map<String, String> NOMBRE_CAMPO = Map.ofEntries(
            Map.entry("email", "Correo"), Map.entry("clave", "Contraseña"), Map.entry("nombre", "Nombre"),
            Map.entry("telefono", "Teléfono"), Map.entry("descripcion", "Descripción del problema"), Map.entry("rol", "Qué hace"),
            Map.entry("direccion", "Dirección"), Map.entry("unidad", "Casa o departamento"), Map.entry("fecha", "Fecha"),
            Map.entry("hora", "Hora"), Map.entry("maestroId", "Maestro"), Map.entry("motivo", "Motivo"),
            Map.entry("montoUf", "Monto en UF"), Map.entry("token", "Enlace de recuperación"), Map.entry("categoria", "Categoría"),
            Map.entry("responsable", "Responsable"), Map.entry("viviendaId", "Vivienda"));

    static String nombreCampo(String campo) {
        return NOMBRE_CAMPO.getOrDefault(campo, campo);
    }

    /** Revisa todos los campos obligatorios de una vez y avisa cuáles faltan. */
    static void exigir(Map<String, Object> b, String... campos) {
        List<String> faltan = new ArrayList<>();
        for (String c : campos) {
            Object v = b.get(c);
            if (v == null || (v instanceof String s && s.isBlank())) faltan.add(c);
        }
        if (faltan.isEmpty()) return;
        List<String> nombres = faltan.stream().map(App::nombreCampo).toList();
        String lista = nombres.size() == 1 ? nombres.get(0)
                : String.join(", ", nombres.subList(0, nombres.size() - 1)) + " y " + nombres.get(nombres.size() - 1);
        throw new Falla(400, (faltan.size() == 1 ? "Falta completar: " : "Faltan por completar: ") + lista, faltan);
    }

    private static final Set<String> DECISION_FINAL = Set.of("automatica", "aprobada", "corregida");
    private static final Set<String> CATEGORIAS = Set.of("terminacion", "instalacion", "estructura", "mantencion_propietario", "mal_uso");
    private static final Set<String> ESTADOS_ORDEN = Set.of("asignada", "agendada", "en_ejecucion", "cerrada");

    private final Db db;
    private final Servicios srv;
    private final Algorithm firma;
    private final String agentToken;
    private final boolean demoAbierto;
    private final Cuentas cuentas;
    private Agenda agenda;
    private DatosPublicos datos;
    private Arriendos arriendos;
    private final String cronSecret = System.getenv("CRON_SECRET");

    App(Db db, Servicios srv, String jwtSecret, String agentToken, boolean demoAbierto) {
        this.db = db;
        this.srv = srv;
        this.firma = Algorithm.HMAC256(jwtSecret);
        this.agentToken = agentToken;
        this.demoAbierto = demoAbierto;
        this.cuentas = new Cuentas(db, firma);
    }

    public static void main(String[] args) {
        Map<String, String> env = System.getenv();
        ObjectMapper json = new ObjectMapper();
        Db db = new Db(requerida(env, "DATABASE_URL"), requerida(env, "DB_USER"), requerida(env, "DB_PASSWORD"), json);
        String agentToken = requerida(env, "AGENT_API_TOKEN");
        Servicios srv = new Servicios(json, env.get("SUPABASE_URL"), env.get("SUPABASE_SERVICE_ROLE_KEY"),
                env.getOrDefault("AGENTE_URL", env.get("AGENTE_INTERNAL_URL")), agentToken);
        App app = new App(db, srv, requerida(env, "JWT_SECRET"), agentToken,
                "true".equals(env.getOrDefault("DEMO_ABIERTO", "true")));
        app.servidor(json).start(Integer.parseInt(env.getOrDefault("PORT", "8080")));
    }

    private static String requerida(Map<String, String> env, String nombre) {
        String v = env.get(nombre);
        if (v == null || v.isBlank()) throw new IllegalStateException("Falta la variable de entorno " + nombre);
        return v;
    }

    Javalin servidor(ObjectMapper json) {
        Javalin app = Javalin.create(c -> {
            c.jsonMapper(new JavalinJackson(json, false));
            c.showJavalinBanner = false;
            c.http.defaultContentType = "application/json";
        });

        app.exception(Falla.class, (e, ctx) -> ctx.status(e.estado).json(e.campos.isEmpty()
                ? Map.of("error", e.getMessage()) : Map.of("error", e.getMessage(), "campos", e.campos)));
        app.exception(Exception.class, (e, ctx) -> {
            e.printStackTrace();
            ctx.status(500).json(Map.of("error", "Error interno"));
        });
        app.error(404, ctx -> {
            if (ctx.result() == null) ctx.json(Map.of("error", "Ruta no encontrada"));
        });

        app.before("/api/*", this::autenticar);

        Map<String, String> env = System.getenv();
        Calendario cal = new Calendario(db);
        Avisos avisos = new Avisos(db, json, env);
        cuentas.usarAvisos(avisos);
        arriendos = new Arriendos(db, json, avisos, cuentas, env);
        agenda = new Agenda(db, cal, avisos);
        datos = new DatosPublicos(db, json, arriendos, env);
        cuentas.registrar(app);
        agenda.registrar(app);
        arriendos.registrar(app);
        datos.registrar(app);
        // Al partir: si faltan los datos públicos o la demo armada, se cargan en segundo plano
        Thread.ofVirtual().start(() -> {
            try {
                datos.asegurarDatos();
                if (db.uno("select 1 as ok from viviendas where id = 'viv-pub-1'") == null) datos.armarDemo();
            } catch (RuntimeException e) {
                System.err.println("Carga inicial de datos públicos: " + e.getMessage());
            }
        });

        app.get("/api/salud", ctx -> ctx.json(Map.of("ok", true)));

        // --- Demostración: sesiones por rol, sin contraseñas ---
        app.post("/api/demo/sesion", this::sesionDemo);
        app.post("/api/demo/reiniciar", ctx -> {
            soloDemo();
            db.uno("select 1 as ok from (select reiniciar_demo()) x");
            datos.armarDemo();
            ctx.json(Map.of("ok", true));
        });

        // --- Viviendas ---
        app.get("/api/viviendas", this::viviendas);
        app.get("/api/viviendas/{id}", ctx -> ctx.json(vivienda(ctx, ctx.pathParam("id"))));
        app.get("/api/viviendas/{id}/garantias", ctx -> {
            Map<String, Object> v = vivienda(ctx, ctx.pathParam("id"));
            ctx.json(garantias((String) v.get("fechaRecepcion"), (String) v.get("fechaInscripcion"), plazos()));
        });
        app.patch("/api/viviendas/{id}/fechas", ctx -> {
            rol(ctx, "admin", "inmobiliaria");
            Map<String, Object> v = vivienda(ctx, ctx.pathParam("id"));
            String fecha = texto(cuerpo(ctx), "fechaInscripcion", true);
            try {
                if (LocalDate.parse(fecha).isAfter(LocalDate.now(Calendario.CHILE))) throw new IllegalArgumentException();
            } catch (RuntimeException e) {
                throw new Falla(400, "Ingresa la fecha de inscripción del CBR, no una fecha futura", List.of("fechaInscripcion"));
            }
            db.ejecutar("update viviendas set ficha = jsonb_set(coalesce(ficha, '{}'::jsonb), '{fechaInscripcion}', to_jsonb(?::text)) where id = ?", fecha, v.get("id"));
            ctx.json(vivienda(ctx, (String) v.get("id")));
        });
        app.get("/api/viviendas/{id}/mantenciones", ctx -> {
            vivienda(ctx, ctx.pathParam("id"));
            ctx.json(db.lista("select id, tarea, responsable, fecha, hecha from mantenciones where vivienda_id = ? order by fecha",
                    ctx.pathParam("id")));
        });

        // --- Solicitudes ---
        app.get("/api/solicitudes", this::solicitudes);
        app.post("/api/solicitudes", this::crearSolicitud);
        app.get("/api/solicitudes/{id}", ctx -> ctx.json(detalleSolicitud(ctx, ctx.pathParam("id"))));
        app.post("/api/solicitudes/{id}/analizar", this::analizar);
        // El agente (o postventa) marca urgente lo que la regla de palabras no detectó
        app.post("/api/solicitudes/{id}/urgente", ctx -> {
            rol(ctx, "inmobiliaria", "agente");
            Map<String, Object> s = db.uno("select id, urgente from solicitudes where id = ?", ctx.pathParam("id"));
            if (s == null) throw new Falla(404, "Solicitud no encontrada");
            if (Boolean.TRUE.equals(s.get("urgente"))) {
                ctx.json(Map.of("urgente", true, "mensaje", "Ya estaba marcada como urgente"));
                return;
            }
            String motivo = texto(cuerpo(ctx), "motivo", true);
            ctx.json(agenda.proponerUrgente((String) s.get("id"), motivo.length() > 300 ? motivo.substring(0, 300) : motivo));
        });

        app.post("/api/archivos/url-subida", this::urlSubida);
        app.post("/api/solicitudes/{id}/revisada", ctx -> {
            rol(ctx, "inmobiliaria");
            db.ejecutar("update solicitudes set revisada_en = coalesce(revisada_en, now()) where id = ?", ctx.pathParam("id"));
            ctx.json(Map.of("ok", true));
        });
        app.get("/api/visitas/{id}/fotos", ctx -> {
            Usuario u = usuario(ctx);
            Map<String, Object> v = db.uno("select maestro_id, cliente_id, evidencia, firma_key from visitas where id = ?", ctx.pathParam("id"));
            if (v == null) throw new Falla(404, "Visita no encontrada");
            boolean puede = u.es("inmobiliaria", "admin") || u.id().equals(v.get("maestroId")) || u.id().equals(v.get("clienteId"));
            if (!puede) throw new Falla(403, "No puedes ver las fotos de esta visita");
            List<Map<String, Object>> fotos = new ArrayList<>();
            if (v.get("firmaKey") instanceof String k) fotos.add(Map.of("key", k, "url", String.valueOf(srv.urlLectura(k))));
            if (v.get("evidencia") instanceof List<?> l) {
                for (Object o : l) {
                    String k = String.valueOf(o);
                    fotos.add(Map.of("key", k, "url", String.valueOf(srv.urlLectura(k))));
                }
            }
            ctx.json(fotos);
        });
        app.get("/api/manual/buscar", this::buscarManual);

        // --- Decisiones del agente ---
        app.get("/api/decisiones", ctx -> {
            rol(ctx, "inmobiliaria", "agente");
            String estado = ctx.queryParam("estado");
            ctx.json(db.lista(SQL_DECISION + " where (?::text is null or d.estado = ?) order by d.creada_en desc", estado, estado));
        });
        app.post("/api/decisiones", this::guardarDecision);
        app.get("/api/decisiones/correcciones", ctx -> {
            rol(ctx, "inmobiliaria", "agente");
            int limite = limite(ctx.queryParam("limite"), 20);
            ctx.json(db.lista("select descripcion_solicitud, decision_original, categoria, cubierta, responsable, fecha_propuesta, motivo, creada_en"
                    + " from correcciones order by creada_en desc limit ?", limite));
        });
        app.post("/api/decisiones/{id}/aprobar", this::aprobar);
        app.post("/api/decisiones/{id}/corregir", this::corregir);
        app.post("/api/decisiones/{id}/rechazar", this::rechazar);

        // --- Órdenes de trabajo ---
        app.get("/api/ordenes", this::ordenes);
        app.post("/api/ordenes", ctx -> {
            rol(ctx, "agente", "inmobiliaria");
            Map<String, Object> b = cuerpo(ctx);
            String id = db.tx(() -> crearOrden(texto(b, "solicitudId", true), texto(b, "decisionId", false),
                    texto(b, "responsable", true), texto(b, "fechaPropuesta", false)));
            ctx.status(201).json(orden(id));
        });
        app.patch("/api/ordenes/{id}", this::actualizarOrden);

        // --- Mantenimiento predictivo ---
        app.get("/api/alertas", this::alertas);
        app.post("/api/alertas", this::registrarAlertas);
        app.get("/api/sensores/lecturas", this::lecturas);

        app.get("/api/proveedores", ctx -> {
            rol(ctx, "inmobiliaria", "constructora", "proveedor", "agente");
            ctx.json(db.lista(SQL_PROVEEDORES));
        });

        app.get("/api/agente/config", ctx -> {
            rol(ctx, "inmobiliaria", "constructora", "proveedor", "agente");
            ctx.json(config());
        });
        app.put("/api/agente/config", this::guardarConfig);
        app.put("/api/agente/instrucciones", this::guardarInstrucciones);
        app.get("/api/usuarios", ctx -> {
            rol(ctx, "admin", "superadmin");
            ctx.json(db.lista("select id, nombre, email, rol, empresa_id, vivienda_id, telefono, especialidad, activo,"
                    + " clave_hash is not null as con_clave from usuarios order by rol, nombre"));
        });
        app.put("/api/usuarios/{id}/rol", this::cambiarRol);
        app.post("/api/agente/chat", this::chat);

        // --- Finanzas: quién paga, gasto de la inmobiliaria y expediente ---
        app.get("/api/finanzas", ctx -> {
            rol(ctx, "inmobiliaria");
            String pagador = ctx.queryParam("pagador");
            ctx.json(db.lista("select * from finanzas_reclamos where (?::text is null or pagador = ?) order by creada_en desc",
                    pagador, pagador));
        });
        app.get("/api/finanzas/{solicitudId}", this::expediente);
        app.patch("/api/finanzas/{decisionId}", this::actualizarFinanzas);
        app.post("/api/agente/revision", ctx -> {
            rol(ctx, "inmobiliaria");
            ctx.json(llamarAgente("/revision", Map.of(), Duration.ofSeconds(60)));
        });
        // Tareas programadas (Vercel Schedules en vercel.json). Las llama el programador de Vercel
        // con el encabezado Authorization: Bearer CRON_SECRET; también se pueden correr a mano.
        app.post("/api/tareas/{tarea}", this::tareaProgramada);

        return app;
    }

    // ----------------------------------------------------- tareas programadas

    /**
     * diaria (8:00 de Chile): actualiza feriados y UF, genera los cobros del mes, envía recordatorios
     * de pago y corre la revisión de mantenimiento del agente.
     * visitas (cada hora hábil): cierra las visitas cuya hora terminó y envía el respaldo.
     * Cada paso es idempotente y un fallo no detiene a los demás.
     */
    private void tareaProgramada(Context ctx) {
        String tarea = ctx.pathParam("tarea");
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("tarea", tarea);
        r.put("inicio", Calendario.ahora().toString());
        switch (tarea) {
            case "diaria" -> {
                r.put("datosPublicos", paso(() -> datos.importarTodo()));
                r.put("cobrosCreados", paso(() -> arriendos.generarMes(YearMonth.now(Calendario.CHILE))));
                r.put("recordatorios", paso(() -> arriendos.recordatorios()));
                r.put("visitasCerradas", paso(() -> { agenda.cerrarVencidas(); return "ok"; }));
                r.put("revisionMantenimiento", paso(() -> llamarAgente("/revision", Map.of(), Duration.ofSeconds(60))));
            }
            case "visitas" -> r.put("visitasCerradas", paso(() -> { agenda.cerrarVencidas(); return "ok"; }));
            default -> throw new Falla(404, "Tarea desconocida: " + tarea);
        }
        System.out.println("tarea programada " + tarea + ": " + r);
        ctx.json(r);
    }

    private static Object paso(java.util.function.Supplier<Object> f) {
        try {
            return f.get();
        } catch (RuntimeException e) {
            return Map.of("error", String.valueOf(e.getMessage()));
        }
    }

    // ------------------------------------------------------------------ auth

    private void autenticar(Context ctx) {
        String path = ctx.path();
        if (path.equals("/api/salud") || path.startsWith("/api/demo/") || path.equals("/api/cuentas/entrar")
                || path.equals("/api/cuentas/registro") || path.equals("/api/cuentas/recuperar")
                || path.equals("/api/cuentas/restablecer") || path.startsWith("/api/twilio/") || path.equals("/api/pagos/mercadopago")) return;
        if (path.startsWith("/api/tareas/")) {
            // Sin CRON_SECRET configurado las tareas no se pueden llamar desde afuera
            String auth = ctx.header("Authorization");
            if (cronSecret == null || cronSecret.length() < 16 || auth == null || !iguales(auth, "Bearer " + cronSecret)) {
                throw new Falla(401, "Tarea programada no autorizada");
            }
            ctx.attribute("u", new Usuario("programador", "Programador de tareas", null, "agente", null, null));
            return;
        }

        String agente = ctx.header("X-Agent-Token");
        if (agente != null) {
            if (!iguales(agente, agentToken)) throw new Falla(401, "Token de agente inválido");
            ctx.attribute("u", new Usuario("agente", "Agente PostLlave", null, "agente", null, null));
            return;
        }
        String auth = ctx.header("Authorization");
        if (auth == null || !auth.startsWith("Bearer ")) throw new Falla(401, "Falta el token");
        try {
            DecodedJWT t = JWT.require(firma).withIssuer("garantia-viva").build().verify(auth.substring(7));
            ctx.attribute("u", new Usuario(t.getSubject(), t.getClaim("nombre").asString(), t.getClaim("email").asString(),
                    t.getClaim("rol").asString(), t.getClaim("empresaId").asString(), t.getClaim("viviendaId").asString()));
        } catch (Exception e) {
            throw new Falla(401, "Token inválido o vencido");
        }
    }

    private static boolean iguales(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    void soloDemo() {
        if (!demoAbierto) throw new Falla(403, "El modo demostración está desactivado");
    }

    private void sesionDemo(Context ctx) {
        soloDemo();
        String id = texto(cuerpo(ctx), "usuarioId", true);
        if (!id.startsWith("u-")) throw new Falla(404, "Usuario de demostración no encontrado");
        ctx.json(cuentas.sesion(id));
    }

    static Usuario usuario(Context ctx) {
        return ctx.attribute("u");
    }

    static Usuario rol(Context ctx, String... roles) {
        Usuario u = usuario(ctx);
        if (!u.es(roles)) throw new Falla(403, "Tu rol no tiene acceso a esta acción");
        return u;
    }

    // ------------------------------------------------------------- viviendas

    private static final String SQL_VIVIENDA = "select id, proyecto_id, proyecto_nombre, codigo, direccion, fecha_recepcion,"
            + " propietario, arrendatario, equipos, propietario_id, comuna, region, rol_sii, m2, fuente, ficha, ficha->>'fechaInscripcion' as fecha_inscripcion from viviendas";

    private void viviendas(Context ctx) {
        Usuario u = usuario(ctx);
        String proyecto = ctx.queryParam("proyectoId");
        if (Acceso.restringido(u)) {
            ctx.json(db.lista(SQL_VIVIENDA + " where id = any(?::text[]) order by codigo", Acceso.arreglo(Acceso.viviendas(db, u))));
        } else {
            ctx.json(db.lista(SQL_VIVIENDA + " where (?::text is null or proyecto_id = ?) order by proyecto_nombre, codigo", proyecto, proyecto));
        }
    }

    private Map<String, Object> vivienda(Context ctx, String id) {
        Usuario u = usuario(ctx);
        if (Acceso.restringido(u) && !Acceso.viviendas(db, u).contains(id)) throw new Falla(404, "Vivienda no encontrada");
        Map<String, Object> v = db.uno(SQL_VIVIENDA + " where id = ?", id);
        if (v == null) throw new Falla(404, "Vivienda no encontrada");
        return v;
    }

    static List<Map<String, Object>> garantias(String fechaRecepcion, String fechaInscripcion, Map<String, Object> plazos) {
        LocalDate hoy = LocalDate.now(Calendario.CHILE);
        List<Map<String, Object>> r = new ArrayList<>();
        var orden = new ArrayList<>(plazos.entrySet());
        orden.sort((a, b) -> Double.compare(((Number) a.getValue()).doubleValue(), ((Number) b.getValue()).doubleValue()));
        for (var e : orden) {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("tipo", e.getKey());
            g.put("anios", e.getValue());
            String inicio = "terminacion".equals(e.getKey()) ? fechaInscripcion : fechaRecepcion;
            LocalDate desde = null;
            try { if (inicio != null) desde = LocalDate.parse(inicio); } catch (RuntimeException ignorada) { /* No inventar fechas. */ }
            g.put("conocida", desde != null);
            if (desde == null) {
                g.put("vigente", null);
                g.put("vence", null);
                g.put("diasRestantes", null);
                r.add(g);
                continue;
            }
            LocalDate vence = desde.plusYears(((Number) e.getValue()).longValue());
            long dias = ChronoUnit.DAYS.between(hoy, vence);
            g.put("inicio", desde.toString());
            g.put("vence", vence.toString());
            g.put("vigente", dias >= 0);
            g.put("diasRestantes", dias);
            r.add(g);
        }
        return r;
    }

    // ----------------------------------------------------------- solicitudes

    // Una sola escala en toda la plataforma (semáforo + prioridad), derivada del triaje del agente:
    // urgente → crítica/alta · alta → moderada/alta · media → moderada/media · baja → leve/baja.
    // Un reclamo marcado urgente por la regla de palabras es crítico aunque el agente aún no lo vea.
    // Decisiones antiguas sin prioridad: se deduce de la categoría (estructura/instalación pesan más)
    static final String PRIO = "coalesce(d.prioridad, case d.categoria when 'estructura' then 'alta'"
            + " when 'instalacion' then 'media' when 'terminacion' then 'baja' when 'mantencion_propietario' then 'baja' end)";
    static final String TRIAJE = " case when s.urgente or " + PRIO + " = 'urgente' then 'urgente'"
            + "      when " + PRIO + " in ('alta','media') then 'moderada' when " + PRIO + " = 'baja' then 'leve' end as criticidad,"
            + " case when s.urgente or " + PRIO + " in ('urgente','alta') then 'alta' else " + PRIO + " end as prioridad,";

    private static final ObjectMapper JSON = new ObjectMapper();

    private static final String SQL_SOLICITUD = "select s.id, s.vivienda_id, v.codigo as vivienda_codigo, s.descripcion, s.foto_key,"
            + " s.disponibilidad, s.estado, s.creada_en, s.decision_id, s.orden_id, v.proyecto_nombre, s.urgente, s.motivo_urgencia,"
            + " d.responsable, d.categoria, d.estado as estado_decision, d.requiere_visita, d.cubierta," + TRIAJE
            + " v.direccion as vivienda_direccion, v.propietario_id, s.propuesta_visita, s.revisada_en,"
            + " case when d.estado in ('automatica','aprobada','corregida') and d.respuesta_cliente is not null then jsonb_build_object("
            + "   'resumen', d.respuesta_cliente, 'puedeResolverSolo', not d.requiere_visita, 'requiereEmergencia', false) end as guia_manual,"
            + " case when d.estado in ('automatica','aprobada','corregida') then jsonb_build_object("
            + "   'categoria', d.categoria, 'cubierta', d.cubierta, 'venceGarantia', d.vence_garantia,"
            + "   'fechaPropuesta', d.fecha_propuesta, 'motivo', d.motivo, 'cita', d.cita) end as resumen"
            + " from solicitudes s join viviendas v on v.id = s.vivienda_id left join decisiones d on d.id = s.decision_id";

    private void solicitudes(Context ctx) {
        Usuario u = usuario(ctx);
        String estado = ctx.queryParam("estado");
        String vivienda = ctx.queryParam("viviendaId");
        String mias = Acceso.restringido(u) ? Acceso.arreglo(Acceso.viviendas(db, u)) : null;
        ctx.json(db.lista(SQL_SOLICITUD + " where (?::text is null or s.estado = ?) and (?::text is null or s.vivienda_id = ?)"
                + " and (?::text[] is null or s.vivienda_id = any(?::text[]))"
                + " order by s.urgente desc, s.creada_en desc", estado, estado, vivienda, vivienda, mias, mias));
    }

    private Map<String, Object> solicitud(Context ctx, String id) {
        Usuario u = usuario(ctx);
        Map<String, Object> s = db.uno(SQL_SOLICITUD + " where s.id = ?", id);
        if (s == null || (Acceso.restringido(u) && !Acceso.viviendas(db, u).contains(s.get("viviendaId")))) {
            throw new Falla(404, "Solicitud no encontrada");
        }
        return s;
    }

    /** Detalle con evidencia: foto del reporte y, si existe, la orden con su foto de cierre. */
    private Map<String, Object> detalleSolicitud(Context ctx, String id) {
        Map<String, Object> s = new LinkedHashMap<>(solicitud(ctx, id));
        Object key = s.get("fotoKey");
        s.put("fotoUrl", key == null ? null : srv.urlLectura((String) key));
        if (s.get("ordenId") != null) {
            Map<String, Object> o = db.uno("select id, responsable, estado, fecha_propuesta, fecha_visita, diagnostico, observaciones,"
                    + " foto_cierre_key, cerrada_en from ordenes where id = ?", s.get("ordenId"));
            if (o != null) {
                Object cierre = o.remove("fotoCierreKey");
                o.put("fotoCierreUrl", cierre == null ? null : srv.urlLectura((String) cierre));
                s.put("orden", o);
            }
        }
        return s;
    }

    private void crearSolicitud(Context ctx) {
        Usuario u = rol(ctx, "propietario", "inmobiliaria", "arrendatario");
        Map<String, Object> b = cuerpo(ctx);
        String vivienda = texto(b, "viviendaId", false);
        if (Acceso.restringido(u)) {
            List<String> mias = Acceso.viviendas(db, u);
            if (mias.isEmpty()) throw new Falla(400, "No tienes viviendas registradas");
            if (vivienda == null) vivienda = mias.get(0);
            if (!mias.contains(vivienda)) throw new Falla(403, "Esa vivienda no es tuya");
        } else if (vivienda == null) {
            throw new Falla(400, "Falta viviendaId");
        }
        String descripcion = texto(b, "descripcion", true);
        if (descripcion.length() < 10) throw new Falla(400, "Describe la falla con al menos 10 caracteres");
        if (descripcion.length() > 4000) throw new Falla(400, "La descripción es demasiado larga");
        if (db.uno("select 1 as ok from viviendas where id = ?", vivienda) == null) throw new Falla(400, "Vivienda desconocida");
        String fotoKey = texto(b, "fotoKey", false);
        if (fotoKey != null && !fotoKey.startsWith("solicitudes/")) throw new Falla(400, "fotoKey inválida");
        Map<String, Object> s = db.uno("insert into solicitudes (vivienda_id, descripcion, foto_key, disponibilidad) values (?, ?, ?, ?)"
                + " returning id", vivienda, descripcion, fotoKey, texto(b, "disponibilidad", false));
        String id = (String) s.get("id");
        // Regla en código: palabras de urgencia ("se rompió", "fuga", "sin agua"...). El agente también puede marcarla.
        String motivo = Urgencia.motivo(descripcion);
        Map<String, Object> urgencia = null;
        if (motivo == null) {
            // El agente le muestra al cliente una ventana posible; postventa confirma la hora exacta
            try {
                Map<String, Object> ventana = agenda.ventanaPropuesta(descripcion);
                if (ventana != null) {
                    db.ejecutar("update solicitudes set propuesta_visita = ?::jsonb where id = ?", JSON.writeValueAsString(ventana), id);
                }
            } catch (Exception e) {
                System.err.println("No se pudo calcular la ventana de visita: " + e.getMessage());
            }
        }
        if (motivo != null) {
            try {
                urgencia = agenda.proponerUrgente(id, motivo);
            } catch (RuntimeException e) {
                System.err.println("No se pudo proponer la visita urgente: " + e.getMessage());
            }
        }
        Map<String, Object> r = new LinkedHashMap<>(solicitud(ctx, id));
        if (urgencia != null) r.put("urgencia", urgencia);
        ctx.status(201).json(r);
    }

    /** Pide la decisión al agente y espera. El frontend lo llama tras crear la solicitud. */
    private void analizar(Context ctx) {
        Usuario u = rol(ctx, "propietario", "inmobiliaria", "arrendatario");
        Map<String, Object> s = solicitud(ctx, ctx.pathParam("id"));
        if (s.get("decisionId") != null) {
            ctx.json(Map.of("estado", s.get("estado"), "mensaje", "La solicitud ya tiene decisión"));
            return;
        }
        db.ejecutar("update solicitudes set estado = 'en_analisis' where id = ? and decision_id is null", s.get("id"));
        try {
            ctx.json(llamarAgente("/procesar", Map.of("solicitudId", s.get("id")), Duration.ofSeconds(240)));
        } catch (Falla f) {
            // Si el agente no responde, la solicitud queda para revisión manual de postventa
            db.ejecutar("update solicitudes set estado = 'recibida' where id = ? and decision_id is null", s.get("id"));
            throw f;
        }
    }

    private Object llamarAgente(String path, Object cuerpo, Duration espera) {
        if (!srv.agenteListo()) throw new Falla(503, "El agente no está configurado");
        try {
            HttpResponse<String> r = srv.agente(path, cuerpo, espera);
            if (r.statusCode() / 100 != 2) throw new Falla(502, "El agente respondió " + r.statusCode());
            return r.body().isBlank() ? Map.of("ok", true) : new ObjectMapper().readValue(r.body(), Object.class);
        } catch (Falla f) {
            throw f;
        } catch (Exception e) {
            System.err.println("Fallo al llamar al agente " + path + ": " + e);
            throw new Falla(502, "No se pudo contactar al agente");
        }
    }

    private void urlSubida(Context ctx) throws Exception {
        rol(ctx, "propietario", "inmobiliaria", "constructora", "proveedor", "maestro", "arrendatario");
        if (!srv.almacenamientoListo()) throw new Falla(503, "El almacenamiento de fotos no está configurado");
        Map<String, Object> b = cuerpo(ctx);
        String tipo = texto(b, "tipo", true);
        if (!Set.of("image/jpeg", "image/png", "image/webp", "image/heic").contains(tipo)) throw new Falla(400, "Solo imágenes");
        String nombre = texto(b, "nombre", true).replaceAll("[^A-Za-z0-9._-]", "_");
        if (nombre.length() > 80) nombre = nombre.substring(nombre.length() - 80);
        String key = "solicitudes/" + UUID.randomUUID() + "/" + nombre;
        ctx.json(Map.of("url", srv.urlSubida(key), "key", key));
    }

    private void buscarManual(Context ctx) {
        String q = ctx.queryParam("q");
        if (q == null || q.isBlank()) {
            ctx.json(List.of());
            return;
        }
        // Búsqueda de texto completo en español: cualquier palabra de la consulta suma
        ctx.json(db.lista("with c as (select to_tsquery('spanish', coalesce(nullif((select string_agg(quote_literal(l), ' | ')"
                + "   from unnest(tsvector_to_array(to_tsvector('spanish', ?))) l), ''), 'zzzz')) as q),"
                + " r as (select documento, pagina, texto, ts_rank(busqueda, c.q) as rango from fragmentos_manual, c where busqueda @@ c.q)"
                + " select documento, pagina, texto, round((rango / nullif(max(rango) over (), 0))::numeric, 2) as similitud"
                + " from r order by rango desc limit ?", q, limite(ctx.queryParam("limite"), 5)));
    }

    // ------------------------------------------------------------ decisiones

    private static final Set<Object> PRIORIDADES = Set.of("urgente", "alta", "media", "baja");

    private static final String SQL_DECISION = "select d.id, d.solicitud_id, d.estado, d.creada_en, s.descripcion as descripcion_solicitud,"
            + " v.codigo as vivienda_codigo, d.categoria, d.cubierta, d.vence_garantia, d.responsable, d.fecha_propuesta,"
            + " d.requiere_aprobacion, d.motivos_aprobacion, d.motivo, d.cita, d.costo_estimado, d.confianza, d.modelo,"
            + " d.requiere_visita, d.respuesta_cliente, s.urgente," + TRIAJE
            + " case when d.respuesta_cliente is not null then jsonb_build_object('resumen', d.respuesta_cliente,"
            + "      'puedeResolverSolo', not d.requiere_visita, 'requiereEmergencia', false) end as guia_manual"
            + " from decisiones d join solicitudes s on s.id = d.solicitud_id join viviendas v on v.id = s.vivienda_id";

    private Map<String, Object> decision(String id) {
        Map<String, Object> d = db.uno(SQL_DECISION + " where d.id = ?", id);
        if (d == null) throw new Falla(404, "Decisión no encontrada");
        return d;
    }

    private void guardarDecision(Context ctx) {
        rol(ctx, "agente");
        Map<String, Object> b = cuerpo(ctx);
        String solicitudId = texto(b, "solicitudId", true);
        String categoria = texto(b, "categoria", true);
        if (!CATEGORIAS.contains(categoria)) throw new Falla(400, "Categoría inválida");
        boolean requiere = Boolean.TRUE.equals(b.get("requiereAprobacion"));
        String id = db.tx(() -> {
            Map<String, Object> s = db.uno("select decision_id from solicitudes where id = ? for update", solicitudId);
            if (s == null) throw new Falla(404, "Solicitud no encontrada");
            if (s.get("decisionId") != null) return (String) s.get("decisionId"); // mensaje repetido
            Map<String, Object> d = db.uno("insert into decisiones (solicitud_id, estado, categoria, cubierta, vence_garantia, responsable,"
                            + " fecha_propuesta, requiere_aprobacion, motivos_aprobacion, motivo, cita, costo_estimado, confianza, modelo,"
                            + " prioridad, requiere_visita, respuesta_cliente)"
                            + " values (?, ?, ?, ?, ?::date, ?, ?::date, ?, ?::jsonb, ?, ?::jsonb, ?, ?, ?, ?, ?, ?) returning id",
                    solicitudId, requiere ? "pendiente" : "automatica", categoria, Boolean.TRUE.equals(b.get("cubierta")),
                    texto(b, "venceGarantia", false), texto(b, "responsable", true), texto(b, "fechaPropuesta", false), requiere,
                    b.getOrDefault("motivosAprobacion", List.of()), texto(b, "motivo", true),
                    b.get("cita") instanceof Map<?, ?> cita ? cita : null,
                    b.get("costoEstimado") instanceof Number n ? n.intValue() : null,
                    b.get("confianza") instanceof Number n ? n.doubleValue() : 0.0,
                    b.getOrDefault("modelo", "desconocido"),
                    PRIORIDADES.contains(b.get("prioridad")) ? b.get("prioridad") : null,
                    !Boolean.FALSE.equals(b.get("requiereVisita")),
                    texto(b, "respuestaCliente", false));
            String nuevo = (String) d.get("id");
            db.ejecutar("update solicitudes set decision_id = ?, estado = ? where id = ?",
                    nuevo, requiere ? "pendiente_aprobacion" : "en_analisis", solicitudId);
            return nuevo;
        });
        ctx.status(201).json(decision(id));
    }

    private Map<String, Object> pendiente(String id) {
        Map<String, Object> d = decision(id);
        if (!"pendiente".equals(d.get("estado"))) throw new Falla(409, "La decisión ya fue resuelta");
        return d;
    }

    private void cerrarDecision(Map<String, Object> d) {
        if (Boolean.TRUE.equals(d.get("cubierta"))) {
            crearOrden((String) d.get("solicitudId"), (String) d.get("id"), (String) d.get("responsable"), (String) d.get("fechaPropuesta"));
        } else {
            db.ejecutar("update solicitudes set estado = 'rechazada' where id = ?", d.get("solicitudId"));
        }
    }

    private void aprobar(Context ctx) {
        rol(ctx, "inmobiliaria");
        String id = ctx.pathParam("id");
        db.tx(() -> {
            Map<String, Object> d = pendiente(id);
            validarFechaDecision(d);
            db.ejecutar("update decisiones set estado = 'aprobada' where id = ?", id);
            cerrarDecision(d);
            return null;
        });
        ctx.json(decision(id));
    }

    static void validarFechaDecision(Map<String, Object> d) {
        if (Set.of("terminacion", "instalacion", "estructura").contains(d.get("categoria")) && d.get("venceGarantia") == null) {
            throw new Falla(409, "Esta propuesta no pudo calcular la garantía. Completa la fecha y corrige la cobertura de la propuesta antes de aprobarla.");
        }
    }

    private void corregir(Context ctx) {
        rol(ctx, "inmobiliaria");
        String id = ctx.pathParam("id");
        Map<String, Object> b = cuerpo(ctx);
        String motivo = texto(b, "motivo", true);
        String categoria = texto(b, "categoria", false);
        if (categoria != null && !CATEGORIAS.contains(categoria)) throw new Falla(400, "Categoría inválida");
        db.tx(() -> {
            Map<String, Object> original = pendiente(id);
            Boolean cubierta = b.get("cubierta") instanceof Boolean x ? x : null;
            db.ejecutar("update decisiones set estado = 'corregida', categoria = coalesce(?, categoria), cubierta = coalesce(?, cubierta),"
                            + " responsable = coalesce(?, responsable), fecha_propuesta = coalesce(?::date, fecha_propuesta), motivo = ? where id = ?",
                    categoria, cubierta, texto(b, "responsable", false), texto(b, "fechaPropuesta", false),
                    "Corregido por postventa: " + motivo, id);
            // El agente aprende de estas correcciones (se las pasa como ejemplos)
            db.ejecutar("insert into correcciones (decision_id, descripcion_solicitud, decision_original, categoria, cubierta, responsable,"
                            + " fecha_propuesta, motivo) values (?, ?, ?::jsonb, ?, ?, ?, ?::date, ?)",
                    id, original.get("descripcionSolicitud"), original, categoria, cubierta, texto(b, "responsable", false),
                    texto(b, "fechaPropuesta", false), motivo);
            cerrarDecision(decision(id));
            return null;
        });
        ctx.json(decision(id));
    }

    private void rechazar(Context ctx) {
        rol(ctx, "inmobiliaria");
        String id = ctx.pathParam("id");
        db.tx(() -> {
            Map<String, Object> d = pendiente(id);
            db.ejecutar("update decisiones set estado = 'rechazada' where id = ?", id);
            // Vuelve a postventa para gestión manual
            db.ejecutar("update solicitudes set estado = 'recibida' where id = ?", d.get("solicitudId"));
            return null;
        });
        ctx.json(decision(id));
    }

    // --------------------------------------------------------------- órdenes

    private static final String SQL_ORDEN = "select o.id, o.solicitud_id, o.decision_id, o.vivienda_codigo, o.descripcion, o.categoria,"
            + " o.diagnostico, o.responsable, o.estado, o.fecha_propuesta, o.fecha_visita, o.foto_cierre_key, o.observaciones,"
            + " s.foto_key as foto_solicitud from ordenes o left join solicitudes s on s.id = o.solicitud_id";

    private Map<String, Object> conFoto(Map<String, Object> o) {
        Object key = o.remove("fotoSolicitud");
        o.put("fotoUrl", key == null ? null : srv.urlLectura((String) key));
        return o;
    }

    private Map<String, Object> orden(String id) {
        Map<String, Object> o = db.uno(SQL_ORDEN + " where o.id = ?", id);
        if (o == null) throw new Falla(404, "Orden no encontrada");
        return conFoto(o);
    }

    /** Responsable que ve cada rol: postventa todo, la constructora lo suyo, cada subcontratista lo suyo. */
    private static String filtroResponsable(Usuario u) {
        if (u.es("inmobiliaria", "agente")) return null;
        if (u.es("constructora")) return "constructora";
        if (u.es("proveedor")) return "subcontratista:" + u.empresaId();
        throw new Falla(403, "Tu rol no tiene acceso a órdenes");
    }

    private static final String VISITA_INICIADA = "(select v.fecha + v.hora from visitas v where v.solicitud_id = o.solicitud_id"
            + " and v.estado in ('agendada', 'realizada') and v.fecha = o.fecha_visita"
            + " order by case when v.estado = 'agendada' then 0 else 1 end, v.creada_en desc, v.id desc limit 1) <= ?::timestamp";

    private void ordenes(Context ctx) {
        String resp = filtroResponsable(usuario(ctx));
        String estado = ctx.queryParam("estado");
        boolean paraCierre = "true".equals(ctx.queryParam("paraCierre"));
        String sql = SQL_ORDEN + " where (?::text is null or o.responsable = ?) and (?::text is null or o.estado = ?)";
        String ordenar = " order by o.fecha_propuesta";
        List<Map<String, Object>> l = paraCierre
                ? db.lista(sql + " and " + VISITA_INICIADA + ordenar, resp, resp, estado, estado, Calendario.ahora().toString())
                : db.lista(sql + ordenar, resp, resp, estado, estado);
        l.forEach(this::conFoto);
        ctx.json(l);
    }

    String crearOrden(String solicitudId, String decisionId, String responsable, String fechaPropuesta) {
        Map<String, Object> s = db.uno("select s.id, s.orden_id, s.descripcion, v.codigo from solicitudes s join viviendas v on v.id = s.vivienda_id"
                + " where s.id = ? for update of s", solicitudId);
        if (s == null) throw new Falla(404, "Solicitud no encontrada");
        if (s.get("ordenId") != null) return (String) s.get("ordenId"); // ya existe: idempotente
        Map<String, Object> d = decisionId == null ? null : db.uno("select categoria, motivo, fecha_propuesta from decisiones where id = ?", decisionId);
        String fecha = fechaPropuesta != null ? fechaPropuesta
                : d != null && d.get("fechaPropuesta") != null ? (String) d.get("fechaPropuesta") : LocalDate.now().plusDays(3).toString();
        Map<String, Object> visita = db.uno("select fecha from visitas where solicitud_id = ? and estado in ('agendada','realizada')"
                + " order by case when estado = 'agendada' then 0 else 1 end, creada_en desc, id desc limit 1", solicitudId);
        String estado = visita == null ? "asignada" : "agendada";
        Map<String, Object> o = db.uno("insert into ordenes (solicitud_id, decision_id, vivienda_codigo, descripcion, categoria, diagnostico,"
                        + " responsable, fecha_propuesta, estado, fecha_visita) values (?, ?, ?, ?, ?, ?, ?, ?::date, ?, ?::date) returning id",
                solicitudId, decisionId, s.get("codigo"), s.get("descripcion"),
                d == null ? null : d.get("categoria"), d == null ? null : d.get("motivo"), responsable, fecha,
                estado, visita == null ? null : visita.get("fecha"));
        String id = (String) o.get("id");
        db.ejecutar("update solicitudes set estado = ?, orden_id = ? where id = ?", estado, id, solicitudId);
        return id;
    }

    private void actualizarOrden(Context ctx) {
        String resp = filtroResponsable(usuario(ctx));
        String id = ctx.pathParam("id");
        Map<String, Object> b = cuerpo(ctx);
        String estado = texto(b, "estado", false);
        if (estado != null && !ESTADOS_ORDEN.contains(estado)) throw new Falla(400, "Estado inválido");
        String fotoCierre = texto(b, "fotoCierreKey", false);
        if ("cerrada".equals(estado) && fotoCierre == null) throw new Falla(400, "Adjunta una foto del trabajo terminado", List.of("fotoCierreKey"));
        if (fotoCierre != null && !fotoCierre.startsWith("solicitudes/")) throw new Falla(400, "fotoCierreKey inválida");
        db.tx(() -> {
            // Igual que crearOrden y Agenda: solicitud antes de orden, para evitar ciclos.
            db.uno("select s.id from solicitudes s join ordenes o on o.solicitud_id = s.id"
                    + " where o.id = ? and (?::text is null or o.responsable = ?) for update of s", id, resp, resp);
            Map<String, Object> o = db.uno("select id, solicitud_id, responsable from ordenes where id = ? for update", id);
            if (o == null || (resp != null && !resp.equals(o.get("responsable")))) throw new Falla(404, "Orden no encontrada");
            if ("cerrada".equals(estado) && db.uno("select id from ordenes o where id = ? and o.estado = 'agendada' and " + VISITA_INICIADA,
                    id, Calendario.ahora().toString()) == null) {
                throw new Falla(409, "Solo se cierran órdenes cuya visita agendada ya empezó");
            }
            db.ejecutar("update ordenes set estado = coalesce(?, estado), fecha_visita = coalesce(?::date, fecha_visita),"
                            + " foto_cierre_key = coalesce(?, foto_cierre_key), observaciones = coalesce(?, observaciones),"
                            + " cerrada_en = case when ? = 'cerrada' then now() else cerrada_en end where id = ?",
                    estado, texto(b, "fechaVisita", false), fotoCierre, texto(b, "observaciones", false), estado, id);
            if ("agendada".equals(estado) || "cerrada".equals(estado)) {
                db.ejecutar("update solicitudes set estado = ? where id = ?", estado, o.get("solicitudId"));
            }
            return null;
        });
        ctx.json(orden(id));
    }

    // ------------------------------------------------- predictivo y catálogo

    private void alertas(Context ctx) {
        Usuario u = usuario(ctx);
        String vivienda = ctx.queryParam("viviendaId");
        if (u.es("propietario")) vivienda = u.viviendaId();
        ctx.json(db.lista("select a.id, a.vivienda_id, v.codigo as vivienda_codigo, a.tipo, a.mensaje, a.severidad, a.fecha, a.creada_en"
                + " from alertas a join viviendas v on v.id = a.vivienda_id where (?::text is null or a.vivienda_id = ?)"
                + " order by case a.severidad when 'critica' then 0 when 'advertencia' then 1 else 2 end, a.creada_en desc", vivienda, vivienda));
    }

    @SuppressWarnings("unchecked")
    private void registrarAlertas(Context ctx) {
        rol(ctx, "agente");
        List<Map<String, Object>> lista = ctx.bodyAsClass(List.class);
        int nuevas = db.tx(() -> {
            int n = 0;
            for (Map<String, Object> a : lista) {
                n += db.ejecutar("insert into alertas (vivienda_id, tipo, severidad, fecha, mensaje) values (?, ?, ?, ?::date, ?)"
                                + " on conflict (vivienda_id, tipo, fecha) do nothing",
                        texto(a, "viviendaId", true), texto(a, "tipo", true), texto(a, "severidad", true),
                        texto(a, "fecha", false), texto(a, "mensaje", true));
            }
            return n;
        });
        ctx.status(201).json(Map.of("recibidas", lista.size(), "nuevas", nuevas));
    }

    private void lecturas(Context ctx) {
        Usuario u = usuario(ctx);
        String vivienda = u.es("propietario") ? u.viviendaId() : ctx.queryParam("viviendaId");
        String fuera = ctx.queryParam("fueraDeRango");
        Boolean f = fuera == null ? null : Boolean.valueOf(fuera);
        ctx.json(db.lista("select vivienda_id, tipo, valor, unidad, umbral, fuera_de_rango, medida_en from lecturas_sensor"
                        + " where (?::text is null or vivienda_id = ?) and (?::boolean is null or fuera_de_rango = ?)"
                        + " and (?::timestamptz is null or medida_en >= ?::timestamptz) order by medida_en",
                vivienda, vivienda, f, f, ctx.queryParam("desde"), ctx.queryParam("desde")));
    }

    private static final String SQL_PROVEEDORES = "select p.id, p.nombre, p.tipo, p.especialidad, p.reaperturas,"
            + " (select count(*) from ordenes o where o.estado <> 'cerrada' and o.responsable = r.clave)::int as ordenes_abiertas,"
            + " (select round(avg(extract(epoch from o.cerrada_en - o.creada_en) / 86400)::numeric, 1) from ordenes o"
            + "   where o.estado = 'cerrada' and o.responsable = r.clave) as dias_promedio_cierre"
            + " from proveedores p cross join lateral (select case when p.tipo = 'constructora' then 'constructora'"
            + "   else 'subcontratista:' || p.id end as clave) r order by p.nombre";

    @SuppressWarnings("unchecked")
    private Map<String, Object> config() {
        Map<String, Object> c = db.uno("select datos from config_agente where id = 1");
        return c == null ? Map.of() : (Map<String, Object>) c.get("datos");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> plazos() {
        Object p = config().get("plazosGarantiaAnios");
        return p instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of("terminacion", 3, "instalacion", 5, "estructura", 10);
    }

    private void guardarConfig(Context ctx) {
        rol(ctx, "inmobiliaria");
        Map<String, Object> b = cuerpo(ctx);
        double umbral = numero(b, "umbralConfianza");
        if (umbral < 0 || umbral > 1) throw new Falla(400, "umbralConfianza va de 0 a 1");
        if (numero(b, "montoMaximoSinAprobacion") < 0 || numero(b, "diasAvisoGarantia") < 0) throw new Falla(400, "Valores negativos");
        if (!(b.get("plazosGarantiaAnios") instanceof Map<?, ?> p) || p.size() != 3) throw new Falla(400, "Faltan los plazos de garantía");
        Map<String, Object> limpio = new LinkedHashMap<>();
        limpio.put("umbralConfianza", umbral);
        limpio.put("montoMaximoSinAprobacion", (long) numero(b, "montoMaximoSinAprobacion"));
        limpio.put("diasAvisoGarantia", (long) numero(b, "diasAvisoGarantia"));
        Map<String, Object> plazos = new LinkedHashMap<>();
        for (String k : List.of("terminacion", "instalacion", "estructura")) {
            if (!(p.get(k) instanceof Number n) || n.intValue() < 1) throw new Falla(400, "Plazo inválido: " + k);
            plazos.put(k, n.intValue());
        }
        limpio.put("plazosGarantiaAnios", plazos);
        limpio.put("instrucciones", config().getOrDefault("instrucciones", ""));
        db.ejecutar("insert into config_agente (id, datos) values (1, ?::jsonb) on conflict (id) do update set datos = excluded.datos", limpio);
        ctx.json(config());
    }

    private static final Set<String> ROLES_NEGOCIO = Set.of("superadmin", "admin", "trabajador", "cliente", "maestro", "arrendatario");

    /** El superadmin escribe el prompt con el que el agente se comporta. */
    private void guardarInstrucciones(Context ctx) {
        rol(ctx, "superadmin");
        String texto = texto(cuerpo(ctx), "texto", false);
        if (texto != null && texto.length() > 8000) throw new Falla(400, "Las instrucciones no pueden superar 8000 caracteres");
        Map<String, Object> datos = new LinkedHashMap<>(config());
        datos.put("instrucciones", texto == null ? "" : texto.trim());
        db.ejecutar("insert into config_agente (id, datos) values (1, ?::jsonb) on conflict (id) do update set datos = excluded.datos", datos);
        ctx.json(Map.of("instrucciones", datos.get("instrucciones")));
    }

    private static final Set<String> PAGADORES = Set.of("inmobiliaria", "constructora", "subcontratista", "propietario");
    private static final Set<String> ESTADOS_GASTO = Set.of("por_aprobar", "aprobado", "enviado", "pagado");

    /** Expediente de pago: todo lo que finanzas necesita para un reclamo, con la evidencia. */
    private void expediente(Context ctx) {
        rol(ctx, "inmobiliaria");
        Map<String, Object> f = db.uno("select * from finanzas_reclamos where solicitud_id = ?", ctx.pathParam("solicitudId"));
        if (f == null) throw new Falla(404, "Reclamo sin decisión");
        Map<String, Object> e = new LinkedHashMap<>(f);
        e.put("solicitud", detalleSolicitud(ctx, (String) f.get("solicitudId")));
        ctx.json(e);
    }

    /** Postventa fija quién paga, registra el costo real y avanza el estado del gasto. */
    private void actualizarFinanzas(Context ctx) {
        Usuario u = rol(ctx, "inmobiliaria");
        String id = ctx.pathParam("decisionId");
        Map<String, Object> b = cuerpo(ctx);
        if (db.uno("select 1 as ok from decisiones where id = ?", id) == null) throw new Falla(404, "Decisión no encontrada");
        if (b.containsKey("pagadorManual")) {
            String p = texto(b, "pagadorManual", false);
            if (p != null && !p.isBlank() && !PAGADORES.contains(p)) throw new Falla(400, "Pagador inválido");
            db.ejecutar("update decisiones set pagador_manual = ? where id = ?", p == null || p.isBlank() ? null : p, id);
        }
        if (b.containsKey("costoReal")) {
            Object c = b.get("costoReal");
            Integer costo = c == null || String.valueOf(c).isBlank() ? null : Integer.valueOf(String.valueOf(c).replaceAll("[^0-9]", ""));
            if (costo != null && costo > 100_000_000) throw new Falla(400, "Costo fuera de rango");
            db.ejecutar("update decisiones set costo_real = ? where id = ?", costo, id);
        }
        if (b.containsKey("gastoEstado")) {
            String g = texto(b, "gastoEstado", true);
            if (!ESTADOS_GASTO.contains(g)) throw new Falla(400, "Estado de gasto inválido");
            db.ejecutar("update decisiones set gasto_estado = ? where id = ?", g, id);
        }
        if (b.containsKey("nota")) {
            String n = texto(b, "nota", false);
            if (n != null && n.length() > 1000) throw new Falla(400, "Nota demasiado larga");
            db.ejecutar("update decisiones set nota_finanzas = ? where id = ?", n, id);
        }
        System.out.println("finanzas: " + u.id() + " actualizó " + id);
        ctx.json(db.uno("select * from finanzas_reclamos where decision_id = ?", id));
    }

    /**
     * Chat con el agente. Se reenvía el token del propio usuario: las herramientas
     * del agente llaman a esta API con él, así que ven solo lo que su rol permite.
     */
    @SuppressWarnings("unchecked")
    private void chat(Context ctx) {
        Usuario u = usuario(ctx);
        if ("agente".equals(u.rol())) throw new Falla(403, "El agente no conversa consigo mismo");
        Object m = cuerpo(ctx).get("mensajes");
        if (!(m instanceof List<?> lista) || lista.isEmpty() || lista.size() > 40) {
            throw new Falla(400, "Envía entre 1 y 40 mensajes");
        }
        List<Map<String, Object>> mensajes = new ArrayList<>();
        for (Object o : lista) {
            if (!(o instanceof Map<?, ?> x)) throw new Falla(400, "Mensaje inválido");
            String rolMsg = String.valueOf(x.get("rol"));
            String texto = String.valueOf(x.get("texto"));
            if (!Set.of("usuario", "agente").contains(rolMsg) || texto.isBlank() || texto.length() > 4000) {
                throw new Falla(400, "Mensaje inválido");
            }
            mensajes.add(Map.of("rol", rolMsg, "texto", texto));
        }
        Map<String, Object> usuario = new LinkedHashMap<>();
        usuario.put("id", u.id());
        usuario.put("nombre", u.nombre());
        usuario.put("rol", u.rol());
        if (u.viviendaId() != null) usuario.put("viviendaId", u.viviendaId());
        Map<String, Object> envio = new LinkedHashMap<>();
        envio.put("usuario", usuario);
        envio.put("token", ctx.header("Authorization").substring(7));
        envio.put("mensajes", mensajes);
        envio.put("instrucciones", String.valueOf(config().getOrDefault("instrucciones", "")));
        ctx.json(llamarAgente("/chat", envio, Duration.ofSeconds(120)));
    }

    /** El admin asigna roles. Solo el superadmin puede crear otro superadmin. */
    private void cambiarRol(Context ctx) {
        Usuario actor = rol(ctx, "admin", "superadmin");
        String id = ctx.pathParam("id");
        String nuevo = texto(cuerpo(ctx), "rol", true);
        if (!ROLES_NEGOCIO.contains(nuevo)) throw new Falla(400, "Rol inválido");
        if (nuevo.equals("superadmin") && !actor.es("superadmin")) throw new Falla(403, "Solo el superadmin asigna superadmin");
        if (id.equals(actor.id())) throw new Falla(400, "No puedes cambiar tu propio rol");
        int n = db.ejecutar("update usuarios set rol = ? where id = ?", nuevo, id);
        if (n == 0) throw new Falla(404, "Usuario no encontrado");
        ctx.json(db.uno("select id, nombre, email, rol, empresa_id, vivienda_id from usuarios where id = ?", id));
    }

    // ------------------------------------------------------------- utilidades

    @SuppressWarnings("unchecked")
    static Map<String, Object> cuerpo(Context ctx) {
        try {
            Map<String, Object> b = ctx.body().isBlank() ? Map.of() : ctx.bodyAsClass(Map.class);
            return b == null ? Map.of() : b;
        } catch (Exception e) {
            throw new Falla(400, "JSON inválido");
        }
    }

    static String texto(Map<String, Object> b, String campo, boolean requerido) {
        Object v = b.get(campo);
        if (v == null || (v instanceof String s && s.isBlank())) {
            if (requerido) throw new Falla(400, "Falta completar: " + nombreCampo(campo), List.of(campo));
            return null;
        }
        return v.toString().trim();
    }

    static double numero(Map<String, Object> b, String campo) {
        if (b.get(campo) instanceof Number n) return n.doubleValue();
        throw new Falla(400, "Falta completar: " + nombreCampo(campo), List.of(campo));
    }

    private static int limite(String v, int defecto) {
        try {
            return v == null ? defecto : Math.max(1, Math.min(50, Integer.parseInt(v)));
        } catch (NumberFormatException e) {
            return defecto;
        }
    }

    static HttpStatus estado(int codigo) {
        return HttpStatus.forStatus(codigo);
    }
}
