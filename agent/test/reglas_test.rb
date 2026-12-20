require_relative 'test_helper'

class ReglasTest < Minitest::Test
  R = Agro::Reglas
  CONFIG = R.config_con_defaults({})

  def test_terminacion_cubierta_hasta_tres_anios
    r = R.cobertura(categoria: 'terminacion', fecha_recepcion: '2023-01-01', fecha_inscripcion: '2024-03-01', hoy: Date.new(2027, 3, 1))
    assert r[:cubierta]
    assert_equal Date.new(2027, 3, 1), r[:vence]
    refute R.cobertura(categoria: 'terminacion', fecha_recepcion: '2023-01-01', fecha_inscripcion: '2024-03-01', hoy: Date.new(2027, 3, 2))[:cubierta]
  end

  def test_no_inventa_inscripcion_ni_rechaza_automaticamente_sin_fecha
    r = R.cobertura(categoria: 'terminacion', fecha_recepcion: '2024-03-01')
    assert_nil r[:vence]
    assert r[:falta_fecha]
    g = R.garantias('2024-03-01').find { |x| x['tipo'] == 'terminacion' }
    assert_nil g['vigente']
    assert_nil g['diasRestantes']
  end

  def test_instalacion_cinco_y_estructura_diez
    assert_equal Date.new(2029, 3, 1), R.vencimiento('2024-03-01', 'instalacion')
    assert_equal Date.new(2034, 3, 1), R.vencimiento('2024-03-01', 'estructura')
  end

  def test_plazos_configurables
    assert_equal Date.new(2030, 3, 1), R.vencimiento('2024-03-01', 'estructura', { 'estructura' => 6 })
  end

  def test_mantencion_y_mal_uso_nunca_cubiertas
    %w[mantencion_propietario mal_uso].each do |c|
      r = R.cobertura(categoria: c, fecha_recepcion: '2026-01-01', hoy: Date.new(2026, 2, 1))
      refute r[:cubierta]
      assert_nil r[:vence]
    end
  end

  def test_responsable_no_cubierta_es_propietario
    assert_equal 'propietario', R.responsable(cubierta: false, sugerido: 'constructora')
  end

  def test_responsable_subcontratista_desconocido_vuelve_a_constructora
    assert_equal 'subcontratista:prov-2', R.responsable(cubierta: true, sugerido: 'subcontratista:prov-2', proveedores_validos: ['prov-2'])
    assert_equal 'constructora', R.responsable(cubierta: true, sugerido: 'subcontratista:inventado', proveedores_validos: ['prov-2'])
    assert_equal 'constructora', R.responsable(cubierta: true, sugerido: 'propietario')
  end

  def test_estructura_siempre_requiere_aprobacion
    m = R.motivos_aprobacion(categoria: 'estructura', cubierta: true, responsable: 'constructora',
                             costo_estimado: 0, confianza: 0.99, config: CONFIG)
    assert_equal 1, m.size
    assert_match(/estructura/i, m.first)
  end

  def test_rechazo_de_garantia_requiere_aprobacion
    m = R.motivos_aprobacion(categoria: 'terminacion', cubierta: false, responsable: 'propietario',
                             costo_estimado: nil, confianza: 0.95, config: CONFIG)
    assert_match(/rechazada/, m.join)
  end

  def test_costo_alto_y_confianza_baja
    m = R.motivos_aprobacion(categoria: 'instalacion', cubierta: true, responsable: 'constructora',
                             costo_estimado: 400_000, confianza: 0.5, config: CONFIG)
    assert_equal 2, m.size
  end

  def test_caso_simple_no_requiere_aprobacion
    m = R.motivos_aprobacion(categoria: 'instalacion', cubierta: true, responsable: 'subcontratista:prov-2',
                             costo_estimado: 35_000, confianza: 0.9, config: CONFIG)
    assert_empty m
  end

  def test_fecha_propuesta_salta_fin_de_semana
    viernes = Date.new(2026, 12, 18)
    assert_equal Date.new(2026, 12, 21), R.fecha_propuesta(1, hoy: viernes)
    assert_equal Date.new(2026, 12, 23), R.fecha_propuesta(3, hoy: viernes)
  end
end
