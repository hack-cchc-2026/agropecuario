require_relative 'test_helper'

class ProcesadorTest < Minitest::Test
  HOY = -> { Date.new(2026, 12, 18) }

  def propuesta(**cambios)
    {
      'categoria' => 'instalacion', 'responsableSugerido' => 'subcontratista:prov-2', 'urgenciaDias' => 1,
      'motivo' => 'Filtración en grifería.', 'cita' => { 'documento' => 'manual-propietario', 'pagina' => 14, 'texto' => 'Grifería' },
      'costoEstimado' => 35_000, 'confianza' => 0.92, 'modelo' => 'claude-opus-5-5'
    }.merge(cambios.transform_keys(&:to_s))
  end

  def test_caso_simple_crea_orden_sin_aprobacion
    api = ApiFalsa.new
    d = Agro::Procesador.new(api: api, clasificador: ClasificadorFijo.new(propuesta), hoy: HOY).procesar('solicitudId' => 'sol-1')

    assert d['cubierta']
    assert_equal '2029-03-01', d['venceGarantia']
    refute d['requiereAprobacion']
    assert_equal '2026-12-21', d['fechaPropuesta']
    assert_equal 1, api.ordenes.size
    assert_equal 'subcontratista:prov-2', api.ordenes.first['responsable']
  end

  def test_modelo_no_puede_saltarse_la_garantia_vencida
    api = ApiFalsa.new
    api.vivienda_actual = api.vivienda_actual.merge('fechaRecepcion' => '2022-08-20', 'fechaInscripcion' => '2022-09-01')
    d = Agro::Procesador.new(api: api, clasificador: ClasificadorFijo.new(propuesta(categoria: 'terminacion', confianza: 0.99)), hoy: HOY)
                        .procesar('solicitudId' => 'sol-1')

    refute d['cubierta']
    assert_equal 'propietario', d['responsable']
    assert d['requiereAprobacion']
    assert_nil d['fechaPropuesta']
    assert_empty api.ordenes
  end

  def test_mensaje_repetido_no_duplica
    api = ApiFalsa.new
    api.solicitud_actual = api.solicitud_actual.merge('decisionId' => 'dec-9')
    assert_nil Agro::Procesador.new(api: api, clasificador: ClasificadorFijo.new(propuesta), hoy: HOY).procesar('solicitudId' => 'sol-1')
    assert_empty api.decisiones
  end

  def test_si_el_modelo_falla_queda_para_revision_humana
    api = ApiFalsa.new
    falla = ClasificadorFijo.new(error: Agro::Clasificador::SinRespuesta.new('el modelo rechazó la solicitud'))
    d = Agro::Procesador.new(api: api, clasificador: falla, hoy: HOY).procesar('solicitudId' => 'sol-1')

    assert d['requiereAprobacion']
    assert_equal 0.0, d['confianza']
    assert_match(/revisión manual/, d['motivosAprobacion'].first)
    assert_empty api.ordenes
  end
end

class RevisionDiariaTest < Minitest::Test
  def test_alertas_de_garantia_mantencion_y_sensor
    api = ApiFalsa.new
    api.vivienda_actual = api.vivienda_actual.merge(
      'fechaRecepcion' => '2024-01-15',
      'fechaInscripcion' => '2024-01-15',
      'equipos' => [{ 'tipo' => 'calefont', 'marca' => 'Splendid', 'instaladoEn' => '2024-01-05', 'mantencionCadaMeses' => 12 }]
    )
    def api.lecturas_fuera_de_rango
      (1..3).map { |d| { 'viviendaId' => 'viv-1', 'tipo' => 'humedad', 'valor' => 84, 'unidad' => '%', 'umbral' => 70, 'medidaEn' => "2026-12-1#{d}T08:00:00Z" } }
    end

    alertas = Agro::RevisionDiaria.new(api: api, hoy: -> { Date.new(2026, 12, 20) }).ejecutar
    tipos = alertas.map { |a| a['tipo'] }

    assert_includes tipos, 'garantia_por_vencer'
    assert_includes tipos, 'mantencion_proxima'
    assert_equal 'critica', alertas.find { |a| a['tipo'] == 'sensor_fuera_de_rango' }['severidad']
    assert_equal alertas, api.alertas
  end
end
