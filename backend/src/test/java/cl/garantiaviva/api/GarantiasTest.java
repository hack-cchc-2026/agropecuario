package cl.garantiaviva.api;

import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class GarantiasTest {
    @Test void unaPropuestaSinFechaNoPuedeRechazarsePorAprobarUnaCoberturaDesconocida() {
        var e = assertThrows(App.Falla.class, () -> App.validarFechaDecision(Map.of("categoria", "terminacion", "cubierta", false)));
        assertEquals(409, e.estado);
        assertDoesNotThrow(() -> App.validarFechaDecision(Map.of("categoria", "terminacion", "cubierta", false, "venceGarantia", "2020-01-01")));
    }

    @Test void separaLasFechasLegalesYNoInventaUnaInscripcion() {
        var plazos = Map.<String, Object>of("terminacion", 3, "instalacion", 5, "estructura", 10);
        var conFecha = App.garantias("2024-01-01", "2025-06-01", plazos);
        assertEquals("2028-06-01", conFecha.stream().filter(g -> g.get("tipo").equals("terminacion")).findFirst().orElseThrow().get("vence"));
        assertEquals("2029-01-01", conFecha.stream().filter(g -> g.get("tipo").equals("instalacion")).findFirst().orElseThrow().get("vence"));
        var sinFecha = App.garantias("2024-01-01", null, plazos).getFirst();
        assertEquals(false, sinFecha.get("conocida"));
        assertNull(sinFecha.get("vigente"));
        assertNull(sinFecha.get("vence"));
    }
}
