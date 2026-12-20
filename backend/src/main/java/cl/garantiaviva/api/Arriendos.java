package cl.garantiaviva.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.javalin.Javalin;
import io.javalin.http.Context;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static cl.garantiaviva.api.App.Falla;
import static cl.garantiaviva.api.App.Usuario;
import static cl.garantiaviva.api.App.cuerpo;
import static cl.garantiaviva.api.App.rol;
import static cl.garantiaviva.api.App.texto;
import static cl.garantiaviva.api.App.usuario;

/**
 * Zona del cliente con varias propiedades: arrendatarios, arriendo en UF (valor del
 * día desde la API pública del Banco Central vía mindicador.cl) y cuentas de luz,
 * agua, gas y gastos comunes. El arrendatario paga desde su login; los recordatorios
 * salen por WhatsApp y correo.
 */
final class Arriendos {
    private static final List<String> TIPOS = List.of("arriendo", "gastos_comunes", "luz", "agua", "gas");
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final Db db;
    private final ObjectMapper json;
    private final Avisos avisos;
    private final String mpToken;
    private final Cuentas cuentas;

    Arriendos(Db db, ObjectMapper json, Avisos avisos, Cuentas cuentas, Map<String, String> env) {
        this.db = db;
        this.json = json;
        this.avisos = avisos;
        this.cuentas = cuentas;
        this.mpToken = env.get("MERCADOPAGO_ACCESS_TOKEN");
    }

    boolean mercadoPagoListo() {
        return mpToken != null && !mpToken.isBlank();
    }

    void registrar(Javalin app) {
        app.get("/api/propiedades", this::propiedades);
        app.post("/api/propiedades/{id}/arrendatario", this::agregarArrendatario);
        app.post("/api/propiedades/{id}/arrendatario/terminar", this::terminarArriendo);
        app.get("/api/cobros", this::cobros);
        app.post("/api/cobros/{id}/pagar", this::pagar);
        app.post("/api/cobros/{id}/pagar-prueba", this::pagarPrueba);
        app.post("/api/cobros/{id}/verificar", this::verificar);
        app.post("/api/cobros/recordatorios", ctx -> {
            rol(ctx, "inmobiliaria", "propietario");
            ctx.json(Map.of("enviados", recordatorios()));
        });
        app.post("/api/cobros/generar-mes", ctx -> {
            rol(ctx, "inmobiliaria");
            ctx.json(Map.of("creados", generarMes(YearMonth.now(Calendario.CHILE))));
        });
        // Mercado Pago avisa los pagos aquí (sin sesión: se consulta el pago a Mercado Pago)
        app.post("/api/pagos/mercadopago", this::webhook);
        app.get("/api/pagos/estado", ctx -> ctx.json(Map.of("pasarela", mercadoPagoListo() ? "mercadopago" : "prueba")));
    }

    // ------------------------------------------------------------- consultas

    private List<String> visibles(Usuario u) {
        if (u.es("inmobiliaria", "admin")) {
            List<String> todas = new ArrayList<>();
            for (Map<String, Object> f : db.lista("select id from viviendas order by id")) todas.add((String) f.get("id"));
            return todas;
        }
        return Acceso.viviendas(db, u);
    }

    private void propiedades(Context ctx) {
        Usuario u = usuario(ctx);
        String arr = Acceso.arreglo(visibles(u));
        List<Map<String, Object>> props = db.lista("select v.id, v.codigo, v.proyecto_nombre, v.direccion, v.comuna, v.region, v.rol_sii,"
                + " v.m2, v.fuente, v.fecha_recepcion, v.propietario_id, p.nombre as propietario, a.id as arriendo_id, a.monto_uf,"
                + " a.dia_pago, a.inicio, ar.id as arrendatario_id, ar.nombre as arrendatario, ar.email as arrendatario_email,"
                + " ar.telefono as arrendatario_telefono"
                + " from viviendas v left join usuarios p on p.id = v.propietario_id"
                + " left join arriendos a on a.vivienda_id = v.id and a.activo left join usuarios ar on ar.id = a.arrendatario_id"
                + " where v.id = any(?::text[]) order by v.fuente nulls first, v.codigo", arr);
        List<Map<String, Object>> cobros = db.lista("select id, vivienda_id, tipo, to_char(periodo, 'YYYY-MM') as periodo, monto, vence,"
                + " estado, pagado_en from cobros_estado where vivienda_id = any(?::text[])"
                + " and (periodo >= date_trunc('month', current_date) - interval '2 months' or estado <> 'pagado')"
                + " order by periodo desc, tipo", arr);
        boolean verContacto = u.es("propietario", "inmobiliaria", "admin");
        for (Map<String, Object> p : props) {
            List<Map<String, Object>> deEsta = new ArrayList<>();
            int atrasados = 0, pendientes = 0;
            for (Map<String, Object> c : cobros) {
                if (!p.get("id").equals(c.get("viviendaId"))) continue;
                deEsta.add(c);
                if ("atrasado".equals(c.get("estado"))) atrasados++;
                if ("pendiente".equals(c.get("estado"))) pendientes++;
            }
            p.put("cobros", deEsta);
            p.put("resumen", Map.of("atrasados", atrasados, "pendientes", pendientes,
                    "estado", atrasados > 0 ? "atrasado" : (pendientes > 0 ? "pendiente" : "al_dia")));
            if (!verContacto) {
                p.remove("arrendatarioEmail");
                p.remove("arrendatarioTelefono");
            }
        }
        Map<String, Object> uf = uf();
        ctx.json(Map.of("propiedades", props, "uf", uf == null ? Map.of() : uf));
    }

    private void cobros(Context ctx) {
        Usuario u = usuario(ctx);
        String arr = Acceso.arreglo(visibles(u));
        String vivienda = ctx.queryParam("viviendaId");
        String estado = ctx.queryParam("estado");
        String soloMios = "arrendatario".equals(u.rol()) ? u.id() : null;
        ctx.json(db.lista("select c.id, c.vivienda_id, c.vivienda_codigo, c.tipo, to_char(c.periodo, 'YYYY-MM') as periodo, c.monto, c.vence,"
                + " c.estado, c.pagado_en, c.medio_pago from cobros_estado c where c.vivienda_id = any(?::text[])"
                + " and (?::text is null or c.vivienda_id = ?) and (?::text is null or c.estado = ?)"
                + " and (?::text is null or c.arrendatario_id = ? or c.tipo <> 'arriendo')"
                + " order by case c.estado when 'atrasado' then 0 when 'pendiente' then 1 else 2 end, c.vence",
                arr, vivienda, vivienda, estado, estado, soloMios, soloMios));
    }

    Map<String, Object> uf() {
        return db.uno("select fecha, valor, fuente from indicadores where codigo = 'uf' order by fecha desc limit 1");
    }

    // ----------------------------------------------------------- arrendatarios

    private Map<String, Object> propiaDelCliente(Context ctx, String viviendaId) {
        Usuario u = rol(ctx, "propietario", "inmobiliaria");
        Map<String, Object> v = db.uno("select id, codigo, propietario_id from viviendas where id = ?", viviendaId);
        if (v == null) throw new Falla(404, "Propiedad no encontrada");
        if (!u.es("inmobiliaria") && !Acceso.propia(u, viviendaId, v.get("propietarioId"))) throw new Falla(403, "No tienes permiso para administrar esta vivienda");
        return v;
    }

    private void agregarArrendatario(Context ctx) {
        Map<String, Object> v = propiaDelCliente(ctx, ctx.pathParam("id"));
        Map<String, Object> b = cuerpo(ctx);
        String nombre = texto(b, "nombre", true);
        String email = texto(b, "email", true).toLowerCase();
        String telefono = texto(b, "telefono", false);
        String clave = texto(b, "clave", false);
        if (telefono != null && !telefono.replaceAll("[^0-9]", "").matches("\\d{8,12}")) throw new Falla(400, "Ingresa un teléfono, no un correo", List.of("telefono"));
        double montoUf = App.numero(b, "montoUf");
        int dia = b.get("diaPago") instanceof Number n ? n.intValue() : 5;
        if (nombre.length() > 120 || !email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw new Falla(400, "Nombre o correo inválido");
        if (montoUf <= 0 || montoUf > 500) throw new Falla(400, "El arriendo debe estar entre 0 y 500 UF");
        if (dia < 1 || dia > 28) throw new Falla(400, "Día de pago entre 1 y 28");

        Map<String, Object> alta = db.tx(() -> {
            Map<String, Object> existente = db.uno("select id, rol from usuarios where lower(email) = ?", email);
            String uid;
            if (existente != null) {
                if (!"arrendatario".equals(existente.get("rol"))) throw new Falla(409, "Ese correo ya tiene otra cuenta");
                uid = (String) existente.get("id");
            } else {
                uid = (String) db.uno("insert into usuarios (id, nombre, email, rol, telefono) values (nuevo_id('usr'), ?, ?, 'arrendatario', ?)"
                        + " returning id", nombre, email, telefono).get("id");
            }
            if (clave != null) cuentas.fijarClave(uid, clave);
            db.ejecutar("update arriendos set activo = false where vivienda_id = ? and activo", v.get("id"));
            String id = (String) db.uno("insert into arriendos (vivienda_id, arrendatario_id, monto_uf, dia_pago, inicio)"
                    + " values (?, ?, ?, ?, current_date) returning id", v.get("id"), uid, montoUf, dia).get("id");
            db.ejecutar("update viviendas set arrendatario = ? where id = ?", nombre, v.get("id"));
            generarCobros((String) v.get("id"), YearMonth.now(Calendario.CHILE));
            return Map.<String, Object>of("id", id, "nuevaCuenta", existente == null);
        });
        Map<String, Object> a = db.uno("select a.id, a.monto_uf, a.dia_pago, u.id as arrendatario_id, u.nombre from arriendos a"
                + " join usuarios u on u.id = a.arrendatario_id where a.id = ?", alta.get("id"));
        if (clave == null && Boolean.TRUE.equals(alta.get("nuevaCuenta"))) a.put("avisoInvitacion", cuentas.invitar((String) a.get("arrendatarioId")));
        avisos.aUsuario((String) a.get("arrendatarioId"), List.of("whatsapp", "email"), "Bienvenido a PostLlave",
                "Quedó registrado como arrendatario de " + v.get("codigo") + ". Arriendo de " + montoUf
                        + " UF con pago el día " + dia + " de cada mes. Puede pagar desde su cuenta.", null, null);
        ctx.status(201).json(a);
    }

    private void terminarArriendo(Context ctx) {
        Map<String, Object> v = propiaDelCliente(ctx, ctx.pathParam("id"));
        db.ejecutar("update arriendos set activo = false where vivienda_id = ? and activo", v.get("id"));
        db.ejecutar("update viviendas set arrendatario = null where id = ?", v.get("id"));
        ctx.json(Map.of("ok", true));
    }

    // ----------------------------------------------------------------- cobros

    /**
     * Cobros de un mes para una vivienda. El arriendo se cobra en pesos al valor UF
     * del día. Luz, agua, gas y gastos comunes son estimaciones por m² (en una
     * integración real llegarían de cada empresa de servicios).
     */
    int generarCobros(String viviendaId, YearMonth mes) {
        Map<String, Object> v = db.uno("select v.id, coalesce(v.m2, 60) as m2, a.id as arriendo_id, a.monto_uf, a.dia_pago"
                + " from viviendas v left join arriendos a on a.vivienda_id = v.id and a.activo where v.id = ?", viviendaId);
        if (v == null) return 0;
        int m2 = ((Number) v.get("m2")).intValue();
        int semilla = Math.abs((viviendaId + mes).hashCode());
        double variacion = 0.85 + (semilla % 30) / 100.0;
        Map<String, Integer> montos = new LinkedHashMap<>();
        if (v.get("arriendoId") != null) {
            Map<String, Object> uf = uf();
            if (uf == null) throw new Falla(503, "Falta el valor UF: importa los datos públicos primero");
            montos.put("arriendo", (int) Math.round(((Number) v.get("montoUf")).doubleValue() * ((Number) uf.get("valor")).doubleValue()));
        }
        montos.put("gastos_comunes", redondear(m2 * 1450 * variacion));
        montos.put("luz", redondear(m2 * 3.1 * 210 * variacion));     // ~3,1 kWh/m² al mes a ~$210/kWh
        montos.put("agua", redondear(m2 * 0.22 * 1300 * variacion));  // ~0,22 m³/m² al mes a ~$1.300/m³
        montos.put("gas", redondear(m2 * 0.35 * 1900 * variacion));   // ~0,35 m³/m² al mes a ~$1.900/m³
        int dia = v.get("diaPago") == null ? 5 : ((Number) v.get("diaPago")).intValue();
        int creados = 0;
        for (var e : montos.entrySet()) {
            LocalDate vence = "arriendo".equals(e.getKey()) ? mes.atDay(dia) : mes.atDay(Math.min(20, mes.lengthOfMonth()));
            creados += db.ejecutar("insert into cobros (vivienda_id, arriendo_id, tipo, periodo, monto, vence) values (?, ?, ?, ?::date, ?, ?::date)"
                    + " on conflict (vivienda_id, tipo, periodo) do nothing", viviendaId,
                    "arriendo".equals(e.getKey()) ? v.get("arriendoId") : null, e.getKey(), mes.atDay(1).toString(), e.getValue(),
                    vence.toString());
        }
        return creados;
    }

    int generarMes(YearMonth mes) {
        int n = 0;
        for (Map<String, Object> v : db.lista("select vivienda_id from arriendos where activo")) {
            n += generarCobros((String) v.get("viviendaId"), mes);
        }
        return n;
    }

    private static int redondear(double monto) {
        return (int) (Math.round(monto / 10.0) * 10);
    }

    private Map<String, Object> cobroPagable(Context ctx, String id) {
        Usuario u = rol(ctx, "arrendatario", "propietario", "inmobiliaria");
        Map<String, Object> c = db.uno("select * from cobros_estado where id = ?", id);
        if (c == null) throw new Falla(404, "Cobro no encontrado");
        boolean puede = u.es("inmobiliaria") || u.id().equals(c.get("arrendatarioId"))
                || ("arrendatario".equals(u.rol()) && Acceso.viviendas(db, u).contains(c.get("viviendaId")))
                || u.id().equals(c.get("propietarioId"));
        if (!puede) throw new Falla(404, "Cobro no encontrado");
        if ("pagado".equals(c.get("estado"))) throw new Falla(409, "Ese cobro ya está pagado");
        return c;
    }

    /** Inicia el pago: Checkout de Mercado Pago (sandbox) o la pasarela de prueba interna. */
    private void pagar(Context ctx) throws Exception {
        Map<String, Object> c = cobroPagable(ctx, ctx.pathParam("id"));
        String titulo = nombreTipo((String) c.get("tipo")) + " " + c.get("periodo").toString().substring(0, 7) + " · " + c.get("viviendaCodigo");
        if (!mercadoPagoListo()) {
            ctx.json(Map.of("pasarela", "prueba", "url", "/pago-prueba/" + c.get("id"), "titulo", titulo, "monto", c.get("monto")));
            return;
        }
        String base = avisos.urlPublica();
        Map<String, Object> pref = new LinkedHashMap<>();
        pref.put("items", List.of(Map.of("title", titulo, "quantity", 1, "unit_price", c.get("monto"), "currency_id", "CLP")));
        pref.put("external_reference", c.get("id"));
        pref.put("back_urls", Map.of("success", base + "/pagos/resultado?cobro=" + c.get("id"),
                "failure", base + "/pagos/resultado?cobro=" + c.get("id"), "pending", base + "/pagos/resultado?cobro=" + c.get("id")));
        pref.put("auto_return", "approved");
        pref.put("notification_url", base + "/api/pagos/mercadopago");
        HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.mercadopago.com/checkout/preferences"))
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + mpToken)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(pref)))
                .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() / 100 != 2) throw new Falla(502, "Mercado Pago respondió " + res.statusCode());
        Map<?, ?> r = json.readValue(res.body(), Map.class);
        Object url = r.get("sandbox_init_point") != null ? r.get("sandbox_init_point") : r.get("init_point");
        ctx.json(Map.of("pasarela", "mercadopago", "url", url, "titulo", titulo, "monto", c.get("monto")));
    }

    /** Pasarela de prueba: solo existe cuando no hay Mercado Pago configurado. */
    private void pagarPrueba(Context ctx) {
        if (mercadoPagoListo()) throw new Falla(409, "Con Mercado Pago configurado se paga por Mercado Pago");
        Map<String, Object> c = cobroPagable(ctx, ctx.pathParam("id"));
        marcarPagado((String) c.get("id"), "pasarela_prueba", "PRUEBA-" + System.currentTimeMillis());
        ctx.json(db.uno("select id, estado, pagado_en, medio_pago from cobros_estado where id = ?", c.get("id")));
    }

    /** Al volver de Mercado Pago se verifica el pago con su API (no se confía en la URL). */
    private void verificar(Context ctx) throws Exception {
        usuario(ctx);
        String pago = ctx.queryParam("payment_id");
        if (pago == null || !pago.matches("\\d{1,20}")) throw new Falla(400, "Falta payment_id");
        ctx.json(Map.of("estado", procesarPago(pago)));
    }

    private void webhook(Context ctx) throws Exception {
        String id = ctx.queryParam("data.id");
        if (id == null) {
            try {
                Object data = cuerpo(ctx).get("data");
                if (data instanceof Map<?, ?> d && d.get("id") != null) id = String.valueOf(d.get("id"));
            } catch (Falla ignorar) {
                // cuerpo vacío o no JSON
            }
        }
        if (id != null && id.matches("\\d{1,20}") && mercadoPagoListo()) procesarPago(id);
        ctx.status(200).result("ok");
    }

    private String procesarPago(String pagoId) throws Exception {
        if (!mercadoPagoListo()) throw new Falla(409, "Mercado Pago no está configurado");
        HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.mercadopago.com/v1/payments/" + pagoId))
                .timeout(Duration.ofSeconds(15)).header("Authorization", "Bearer " + mpToken).GET().build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() / 100 != 2) throw new Falla(502, "Mercado Pago respondió " + res.statusCode());
        Map<?, ?> p = json.readValue(res.body(), Map.class);
        String estado = String.valueOf(p.get("status"));
        Object ref = p.get("external_reference");
        if ("approved".equals(estado) && ref != null) marcarPagado(String.valueOf(ref), "mercadopago", pagoId);
        return estado;
    }

    private void marcarPagado(String cobroId, String medio, String ref) {
        int n = db.ejecutar("update cobros set pagado_en = now(), medio_pago = ?, ref_pago = ? where id = ? and pagado_en is null",
                medio, ref, cobroId);
        if (n == 0) return;
        Map<String, Object> c = db.uno("select * from cobros_estado where id = ?", cobroId);
        String texto = "Recibimos el pago de " + nombreTipo((String) c.get("tipo")) + " de " + c.get("viviendaCodigo")
                + " por $" + String.format("%,d", ((Number) c.get("monto")).intValue()).replace(',', '.') + ". Comprobante: " + ref + ".";
        String pagador = c.get("arrendatarioId") != null ? (String) c.get("arrendatarioId") : (String) c.get("propietarioId");
        avisos.aUsuario(pagador, List.of("email"), "Comprobante de pago", texto, null, cobroId);
        if (c.get("propietarioId") != null && !c.get("propietarioId").equals(pagador)) {
            avisos.aUsuario((String) c.get("propietarioId"), List.of("whatsapp"), "Pago recibido", texto, null, cobroId);
        }
    }

    // ---------------------------------------------------------- recordatorios

    /** Avisa cobros que vencen en 3 días o están atrasados. Uno por cobro cada 20 horas. */
    int recordatorios() {
        int n = 0;
        for (Map<String, Object> c : db.lista("select c.* from cobros_estado c where c.estado <> 'pagado'"
                + " and c.vence <= current_date + 3 and not exists (select 1 from notificaciones x where x.cobro_id = c.id"
                + " and x.asunto like 'Recordatorio%' and x.creada_en > now() - interval '20 hours') order by c.vence limit 50")) {
            String destino = c.get("arrendatarioId") != null ? (String) c.get("arrendatarioId") : (String) c.get("propietarioId");
            if (destino == null) continue;
            boolean atrasado = "atrasado".equals(c.get("estado"));
            String texto = (atrasado ? "Tiene ATRASADO" : "Vence pronto") + " el pago de "
                    + nombreTipo((String) c.get("tipo")) + " de " + c.get("viviendaCodigo") + " por $"
                    + String.format("%,d", ((Number) c.get("monto")).intValue()).replace(',', '.') + " (vence " + c.get("vence")
                    + "). Puede pagarlo desde su cuenta.";
            avisos.aUsuario(destino, List.of("whatsapp", "email"), atrasado ? "Recordatorio: pago atrasado" : "Recordatorio de pago",
                    texto, null, (String) c.get("id"));
            n++;
        }
        return n;
    }

    static String nombreTipo(String tipo) {
        return switch (tipo) {
            case "arriendo" -> "Arriendo";
            case "gastos_comunes" -> "Gastos comunes";
            case "luz" -> "Luz";
            case "agua" -> "Agua";
            case "gas" -> "Gas";
            default -> tipo;
        };
    }

    static List<String> tipos() {
        return TIPOS;
    }
}
