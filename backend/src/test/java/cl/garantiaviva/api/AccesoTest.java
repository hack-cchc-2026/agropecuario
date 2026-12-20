package cl.garantiaviva.api;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AccesoTest {
    final App.Usuario propietario = new App.Usuario("dueno", "Dueño", "dueno@example.test", "cliente", null, "viv-asignada");

    @Test void aceptaViviendaAsignadaAntiguaSinDuenoPeroNuncaLaDeOtraPersona() {
        assertTrue(Acceso.propia(propietario, "viv-asignada", null));
        assertTrue(Acceso.propia(propietario, "otra-vivienda", "dueno"));
        assertFalse(Acceso.propia(propietario, "viv-asignada", "otro-dueno"));
        assertFalse(Acceso.propia(propietario, "vivienda-ajena", null));
    }
}
