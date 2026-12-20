package cl.garantiaviva.api;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import io.javalin.Javalin;
import io.javalin.http.Context;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static cl.garantiaviva.api.App.Falla;
import static cl.garantiaviva.api.App.Usuario;
import static cl.garantiaviva.api.App.cuerpo;
import static cl.garantiaviva.api.App.exigir;
import static cl.garantiaviva.api.App.rol;
import static cl.garantiaviva.api.App.texto;

/**
 * Login con correo y contraseña. El hash (bcrypt) vive en Supabase y se compara
 * dentro de la base (pgcrypto): la contraseña nunca se guarda ni se registra en claro.
 * El admin crea las cuentas de maestros y trabajadores; los clientes se registran solos.
 */
final class Cuentas {
    static final String SQL_USUARIO = "select id, nombre, email, rol, empresa_id, vivienda_id, telefono, especialidad from usuarios";
    private static final Set<String> CREABLES = Set.of("trabajador", "cliente", "maestro", "arrendatario", "admin");

    private static final SecureRandom AZAR = new SecureRandom();
    private final Db db;
    private final Algorithm firma;
    private Avisos avisos;

    Cuentas(Db db, Algorithm firma) {
        this.db = db;
        this.firma = firma;
    }

    void usarAvisos(Avisos avisos) {
        this.avisos = avisos;
    }

    void registrar(Javalin app) {
        app.post("/api/cuentas/entrar", this::entrar);
        app.post("/api/cuentas/recuperar", this::recuperar);
        app.post("/api/cuentas/restablecer", this::restablecer);
        app.post("/api/cuentas/registro", this::registro);
        app.post("/api/usuarios", this::crear);
        app.patch("/api/usuarios/{id}", this::editar);
    }

    String token(Map<String, Object> u) {
        return JWT.create()
                .withIssuer("garantia-viva")
                .withSubject((String) u.get("id"))
                .withClaim("nombre", (String) u.get("nombre"))
                .withClaim("email", (String) u.get("email"))
                .withClaim("rol", (String) u.get("rol"))
                .withClaim("empresaId", (String) u.get("empresaId"))
                .withClaim("viviendaId", (String) u.get("viviendaId"))
                .withExpiresAt(Date.from(Instant.now().plus(8, ChronoUnit.HOURS)))
                .sign(firma);
    }

    Map<String, Object> sesion(String id) {
        Map<String, Object> u = db.uno(SQL_USUARIO + " where id = ?", id);
        if (u == null) throw new Falla(404, "Usuario no encontrado");
        return Map.of("token", token(u), "usuario", u);
    }

    void fijarClave(String id, String clave) {
        validarClave(clave);
        db.uno("select 1 as ok from (select fijar_clave(?, ?)) x", id, clave);
    }

    private static void validarClave(String clave) {
        if (clave == null || clave.length() < 8 || clave.length() > 72) {
            throw new Falla(400, "La contraseña debe tener entre 8 y 72 caracteres");
        }
    }

    private void entrar(Context ctx) throws InterruptedException {
        Map<String, Object> b = cuerpo(ctx);
        exigir(b, "email", "clave");
        String email = texto(b, "email", true);
        String clave = texto(b, "clave", true);
        Map<String, Object> r = db.uno("select verificar_clave(?, ?) as id", email, clave);
        if (r == null || r.get("id") == null) {
            Thread.sleep(400); // frena intentos por fuerza bruta
            throw new Falla(401, "Correo o contraseña incorrectos");
        }
        ctx.json(sesion((String) r.get("id")));
    }

    /**
     * PostLlave es de la inmobiliaria: nadie se crea la cuenta solo. La inmobiliaria la
     * crea con la vivienda asignada y la persona recibe un correo para elegir su contraseña.
     */
    private void registro(Context ctx) {
        throw new Falla(403, "Las cuentas las entrega tu inmobiliaria. Pídele el acceso y te llegará un correo para crear tu contraseña.");
    }

    @SuppressWarnings("unused")
    private void registroAbierto(Context ctx) {
        Map<String, Object> b = cuerpo(ctx);
        exigir(b, "nombre", "email", "clave");
        String nombre = texto(b, "nombre", true);
        String email = texto(b, "email", true).toLowerCase();
        String telefono = texto(b, "telefono", false);
        String clave = texto(b, "clave", true);
        validarDatos(nombre, email, telefono);
        validarClave(clave);
        if (db.uno("select 1 as ok from usuarios where lower(email) = ?", email) != null) throw new Falla(409, "Ese correo ya está registrado");
        String id = db.tx(() -> {
            String nuevo = (String) db.uno("insert into usuarios (id, nombre, email, rol, telefono) values (nuevo_id('usr'), ?, ?, 'cliente', ?)"
                    + " returning id", nombre, email, telefono).get("id");
            fijarClave(nuevo, clave);
            return nuevo;
        });
        ctx.status(201).json(sesion(id));
    }

    private static void validarDatos(String nombre, String email, String telefono) {
        if (nombre.length() > 120) throw new Falla(400, "Nombre demasiado largo");
        if (!email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+") || email.length() > 160) throw new Falla(400, "Correo inválido");
        if (telefono != null && !telefono.replaceAll("[^0-9]", "").matches("\\d{8,12}")) throw new Falla(400, "Teléfono inválido");
    }

    /** El admin crea cuentas (por ejemplo, el login de cada maestro). */
    private void crear(Context ctx) {
        Usuario actor = rol(ctx, "admin", "superadmin");
        Map<String, Object> b = cuerpo(ctx);
        exigir(b, "rol", "nombre", "email");
        String nombre = texto(b, "nombre", true);
        String email = texto(b, "email", true).toLowerCase();
        String rolNuevo = texto(b, "rol", true);
        String telefono = texto(b, "telefono", false);
        String especialidad = texto(b, "especialidad", false);
        String clave = texto(b, "clave", false);
        String viviendaId = texto(b, "viviendaId", false);
        if ("cliente".equals(rolNuevo)) exigir(b, "viviendaId");
        if (viviendaId != null && db.uno("select 1 as ok from viviendas where id = ?", viviendaId) == null) {
            throw new Falla(400, "Esa vivienda no existe", List.of("viviendaId"));
        }
        if (!CREABLES.contains(rolNuevo)) throw new Falla(400, "Rol inválido");
        if ("admin".equals(rolNuevo) && !actor.es("superadmin")) throw new Falla(403, "Solo el superadmin crea admins");
        validarDatos(nombre, email, telefono);
        if (clave != null) validarClave(clave);
        if ("maestro".equals(rolNuevo) && db.uno("select count(*) as n from usuarios where rol = 'maestro' and activo")
                .get("n") instanceof Number n && n.intValue() >= 3) {
            throw new Falla(409, "La inmobiliaria trabaja con 3 maestros: desactiva uno antes de crear otro");
        }
        if (db.uno("select 1 as ok from usuarios where lower(email) = ?", email) != null) throw new Falla(409, "Ese correo ya está registrado");
        String id = db.tx(() -> {
            String nuevo = (String) db.uno("insert into usuarios (id, nombre, email, rol, telefono, especialidad, vivienda_id)"
                    + " values (nuevo_id('usr'), ?, ?, ?, ?, ?, ?) returning id", nombre, email, rolNuevo, telefono, especialidad, viviendaId).get("id");
            if ("cliente".equals(rolNuevo)) asignarVivienda(nuevo, viviendaId);
            if (clave != null) fijarClave(nuevo, clave);
            if ("maestro".equals(rolNuevo)) {
                db.ejecutar("insert into disponibilidad_maestro (maestro_id, dia_semana, hora) select ?, d, h::time"
                        + " from generate_series(1, 5) d, unnest(array['09:00','11:00','13:00','15:00']) h", nuevo);
            }
            return nuevo;
        });
        // Sin contraseña: la persona recibe la invitación y la elige ella (vence en 3 días)
        Map<String, Object> resultado = db.uno(SQL_USUARIO + " where id = ?", id);
        if (clave == null && avisos != null) resultado.put("avisoInvitacion", invitar(id));
        ctx.status(201).json(resultado);
    }

    /** Editar correo (solo admin), teléfono, nombre, especialidad, estado o contraseña. Cada persona puede editar sus propios datos. */
    private void editar(Context ctx) {
        Usuario actor = App.usuario(ctx);
        String id = ctx.pathParam("id");
        boolean admin = actor.es("admin", "superadmin");
        if (!admin && !actor.id().equals(id)) throw new Falla(403, "Solo puedes editar tus datos");
        Map<String, Object> b = cuerpo(ctx);
        if (db.uno("select 1 as ok from usuarios where id = ?", id) == null) throw new Falla(404, "Usuario no encontrado");
        if (b.containsKey("telefono")) {
            String t = texto(b, "telefono", false);
            if (t != null && !t.replaceAll("[^0-9]", "").matches("\\d{8,12}")) throw new Falla(400, "Teléfono inválido");
            db.ejecutar("update usuarios set telefono = ? where id = ?", t, id);
        }
        if (b.containsKey("nombre")) {
            String n = texto(b, "nombre", true);
            if (n.length() > 120) throw new Falla(400, "Nombre demasiado largo");
            db.ejecutar("update usuarios set nombre = ? where id = ?", n, id);
        }
        if (admin && b.containsKey("email")) {
            String e = texto(b, "email", true).toLowerCase();
            if (!e.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+") || e.length() > 160) throw new Falla(400, "Correo inválido");
            if (db.uno("select 1 as ok from usuarios where lower(email) = ? and id <> ?", e, id) != null) {
                throw new Falla(409, "Ese correo ya está registrado");
            }
            db.ejecutar("update usuarios set email = ? where id = ?", e, id);
        }
        if (admin && b.containsKey("especialidad")) {
            db.ejecutar("update usuarios set especialidad = ? where id = ?", texto(b, "especialidad", false), id);
        }
        if (admin && b.get("activo") instanceof Boolean a) {
            if (id.equals(actor.id())) throw new Falla(400, "No puedes desactivarte");
            db.ejecutar("update usuarios set activo = ? where id = ?", a, id);
        }
        if (admin && b.containsKey("viviendaId")) {
            String v = texto(b, "viviendaId", false);
            if (v != null && db.uno("select 1 as ok from viviendas where id = ?", v) == null) {
                throw new Falla(400, "Esa vivienda no existe", List.of("viviendaId"));
            }
            if ("cliente".equals(db.uno("select rol from usuarios where id = ?", id).get("rol"))) asignarVivienda(id, v);
            else db.ejecutar("update usuarios set vivienda_id = ? where id = ?", v, id);
        }
        if (b.containsKey("clave")) fijarClave(id, texto(b, "clave", true));
        Map<String, Object> resultado = db.uno(SQL_USUARIO + " where id = ?", id);
        if (admin && Boolean.TRUE.equals(b.get("invitar")) && avisos != null) resultado.put("avisoInvitacion", invitar(id));
        ctx.json(resultado);
    }

    Map<String, Object> invitar(String id) {
        Map<String, Object> u = db.uno("select email, nombre from usuarios where id = ?", id);
        return avisos.invitacion(id, (String) u.get("email"), (String) u.get("nombre"), emitirEnlace(id, "3 days"));
    }

    private void asignarVivienda(String id, String viviendaId) {
        db.tx(() -> {
            // Una reasignación autorizada por administración no deja accesos antiguos.
            if (viviendaId != null) {
                db.ejecutar("update usuarios set vivienda_id = null where vivienda_id = ? and id <> ? and rol = 'cliente'", viviendaId, id);
                db.ejecutar("update viviendas set propietario_id = ?, propietario = (select nombre from usuarios where id = ?) where id = ?", id, id, viviendaId);
            }
            db.ejecutar("update usuarios set vivienda_id = ? where id = ?", viviendaId, id);
            return null;
        });
    }

    /**
     * Pide un enlace para crear una contraseña nueva. Responde lo mismo exista o no la
     * cuenta, para no revelar qué correos están registrados. El token solo viaja en el
     * correo: en la base queda su hash y vence en 30 minutos.
     */
    private void recuperar(Context ctx) throws InterruptedException {
        Map<String, Object> b = cuerpo(ctx);
        exigir(b, "email");
        String email = texto(b, "email", true).toLowerCase();
        Map<String, Object> u = db.uno("select id, email from usuarios where lower(email) = ? and activo", email);
        if (u != null) {
            String id = (String) u.get("id");
            String token = emitirEnlace(id, "30 minutes");
            if (avisos != null) avisos.enlaceRecuperacion(id, (String) u.get("email"), token);
        } else {
            Thread.sleep(300); // mismo tiempo de respuesta aproximado exista o no la cuenta
        }
        ctx.json(Map.of("ok", true, "mensaje", "Si el correo está registrado, te enviamos un enlace para crear una contraseña nueva."));
    }

    private void restablecer(Context ctx) {
        Map<String, Object> b = cuerpo(ctx);
        exigir(b, "token", "clave");
        String token = texto(b, "token", true);
        String clave = texto(b, "clave", true);
        validarClave(clave);
        Map<String, Object> r = db.uno("select usuario_id from recuperaciones_clave where token_hash = ? and not usada and vence > now()",
                hash(token));
        if (r == null) throw new Falla(400, "El enlace venció o ya se usó. Pide uno nuevo desde «¿Olvidaste tu contraseña?».");
        String id = (String) r.get("usuarioId");
        db.tx(() -> {
            db.ejecutar("update recuperaciones_clave set usada = true where usuario_id = ?", id);
            fijarClave(id, clave);
            return null;
        });
        ctx.json(sesion(id));
    }

    /** Token de un solo uso para crear contraseña. En la base queda solo su hash. */
    private String emitirEnlace(String usuarioId, String vigencia) {
        byte[] bytes = new byte[32];
        AZAR.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        db.ejecutar("update recuperaciones_clave set usada = true where usuario_id = ? and not usada", usuarioId);
        db.ejecutar("insert into recuperaciones_clave (token_hash, usuario_id, vence) values (?, ?, now() + ?::interval)",
                hash(token), usuarioId, vigencia);
        return token;
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
