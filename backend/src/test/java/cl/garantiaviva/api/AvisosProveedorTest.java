package cl.garantiaviva.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.net.*;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.Flow;
import javax.net.ssl.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Contrato HTTP de los proveedores; jamás usa red ni credenciales reales. */
class AvisosProveedorTest {
    final AtomicReference<Object[]> registro = new AtomicReference<>();
    final HttpFalso http = new HttpFalso();
    final Map<String, String> env = Map.of("TWILIO_ACCOUNT_SID", "cuenta-prueba", "TWILIO_AUTH_TOKEN", "token-prueba",
            "TWILIO_FROM_NUMBER", "+56 9 1111 1111", "URL_PUBLICA", "https://postllave.example.test/",
            "RESEND_API_KEY", "clave-prueba", "CORREO_DESDE", "PostLlave <avisos@example.test>");

    Avisos avisos(Map<String, String> config) {
        return new Avisos((sql, p) -> { registro.set(p); return new LinkedHashMap<>(Map.of("id", "aviso-1")); }, new ObjectMapper(), config, http);
    }

    @Test void unaLlamadaRealEnviaTwimlYRegistraLaAceptacionSinConfirmarLaVisita() {
        http.respuesta = "{\"sid\":\"CA-prueba\"}";
        assertEquals("aviso-1", avisos(env).llamarConfirmacion(Map.of("id", "vis-1", "clienteId", "dueno"), "9 2222 2222", "Revisar caño & ventana"));
        assertTrue(http.peticion.uri().getPath().endsWith("/Calls.json"));
        assertEquals("POST", http.peticion.method());
        String cuerpo = URLDecoder.decode(http.cuerpo, StandardCharsets.UTF_8);
        assertTrue(cuerpo.contains("To=+56922222222"));
        assertTrue(cuerpo.contains("From=+56911111111"));
        assertTrue(cuerpo.contains("Gather numDigits=\"1\""));
        assertTrue(cuerpo.contains("Presione 1 para confirmar"));
        assertTrue(cuerpo.contains("Presione 2"));
        assertTrue(cuerpo.contains("caño &amp; ventana"));
        assertTrue(cuerpo.contains("https://postllave.example.test/api/twilio/voz?visita=vis-1"));
        assertTrue(cuerpo.contains("StatusCallback=https://postllave.example.test/api/twilio/estado"));
        assertEquals("enviada", registro.get()[3]);
        assertEquals("CA-prueba", registro.get()[4]);
    }

    @Test void rechazoDeTwilioNuncaSeDisfrazaDeSimulacion() {
        http.codigo = 400;
        http.respuesta = "{\"message\":\"Destino no verificado\"}";
        avisos(env).llamarConfirmacion(Map.of("id", "vis-1", "clienteId", "dueno"), "922222222", "Visita");
        assertEquals("fallida", registro.get()[3]);
        assertTrue(registro.get()[5].toString().contains("Twilio 400"));
        assertNull(registro.get()[4]);
        assertEquals(1, http.envios);
    }

    @Test void correoDeAccesoUsaElDestinatarioYNoGuardaElEnlaceEnLaBitacora() {
        http.respuesta = "{\"id\":\"correo-1\"}";
        var r = avisos(env).invitacion("dueno", "dueno@example.test", "Dueño", "enlace-de-prueba");
        assertEquals("enviada", r.get("estado"));
        assertEquals("https://api.resend.com/emails", http.peticion.uri().toString());
        assertTrue(http.cuerpo.contains("dueno@example.test"));
        assertTrue(http.cuerpo.contains("restablecer?token=enlace-de-prueba"));
        assertFalse(Arrays.toString(registro.get()).contains("enlace-de-prueba"));
    }

    @Test void direccionDemoNoGeneraEnvioYUnRechazoDeResendEsVisible() {
        var a = avisos(env);
        assertEquals("simulada", a.invitacion("dueno", "cliente@demo.cl", "Dueño", "enlace").get("estado"));
        assertEquals(0, http.envios);
        http.codigo = 403;
        http.respuesta = "{\"name\":\"validation_error\"}";
        var r = a.invitacion("dueno", "dueno@example.test", "Dueño", "enlace");
        assertEquals("fallida", r.get("estado"));
        assertTrue(r.get("detalle").toString().contains("CORREO_DESDE"));
        assertEquals("fallida", registro.get()[2]);
    }

    @Test void sinConfiguracionQuedaSimuladaConMotivoExplicito() {
        var r = avisos(Map.of()).invitacion("dueno", "dueno@example.test", "Dueño", "enlace");
        assertEquals("simulada", r.get("estado"));
        assertTrue(r.get("detalle").toString().contains("RESEND_API_KEY"));
        assertEquals(0, http.envios);
    }

    static final class HttpFalso extends HttpClient {
        int codigo = 201;
        int envios;
        String respuesta = "{}";
        String cuerpo;
        HttpRequest peticion;

        @Override @SuppressWarnings("unchecked")
        public <T> HttpResponse<T> send(HttpRequest req, HttpResponse.BodyHandler<T> handler) throws java.io.IOException, InterruptedException {
            envios++; peticion = req;
            var salida = new ByteArrayOutputStream();
            var terminado = new CompletableFuture<Void>();
            req.bodyPublisher().orElseThrow().subscribe(new Flow.Subscriber<ByteBuffer>() {
                public void onSubscribe(Flow.Subscription s) { s.request(Long.MAX_VALUE); }
                public void onNext(ByteBuffer b) { var bytes = new byte[b.remaining()]; b.get(bytes); salida.writeBytes(bytes); }
                public void onError(Throwable e) { terminado.completeExceptionally(e); }
                public void onComplete() { terminado.complete(null); }
            });
            terminado.join(); cuerpo = salida.toString(StandardCharsets.UTF_8);
            return new HttpResponse<T>() {
                public int statusCode() { return codigo; }
                public HttpRequest request() { return req; }
                public Optional<HttpResponse<T>> previousResponse() { return Optional.empty(); }
                public HttpHeaders headers() { return HttpHeaders.of(Map.of(), (a, b) -> true); }
                public T body() { return (T) respuesta; }
                public Optional<SSLSession> sslSession() { return Optional.empty(); }
                public URI uri() { return req.uri(); }
                public Version version() { return Version.HTTP_1_1; }
            };
        }
        public Optional<CookieHandler> cookieHandler() { return Optional.empty(); }
        public Optional<Duration> connectTimeout() { return Optional.empty(); }
        public Redirect followRedirects() { return Redirect.NEVER; }
        public Optional<ProxySelector> proxy() { return Optional.empty(); }
        public SSLContext sslContext() { return null; }
        public SSLParameters sslParameters() { return new SSLParameters(); }
        public Optional<Authenticator> authenticator() { return Optional.empty(); }
        public Version version() { return Version.HTTP_1_1; }
        public Optional<Executor> executor() { return Optional.empty(); }
        public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest r, HttpResponse.BodyHandler<T> h) { throw new UnsupportedOperationException(); }
        public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest r, HttpResponse.BodyHandler<T> h, HttpResponse.PushPromiseHandler<T> p) { throw new UnsupportedOperationException(); }
    }
}
