require_relative 'test_helper'

# Herramientas del chat: qué ve cada rol y cómo se comportan sin llamar al modelo.
class ConversacionTest < Minitest::Test
  Config = Struct.new(:modelo, :fallback_servidor, keyword_init: true)

  class ApiChat
    attr_reader :creadas, :pedidas

    def initialize(error: nil)
      @error = error
      @creadas = []
      @pedidas = []
    end

    def vivienda(id)
      @pedidas << id
      raise @error if @error

      { 'id' => id, 'codigo' => 'Torre A - 504', 'proyectoNombre' => 'Los Aromos', 'secreto' => 'no' }
    end

    def garantias(_id) = [{ 'tipo' => 'instalacion', 'vigente' => true }]
    def mantenciones(_id) = []

    def crear_solicitud(descripcion:, disponibilidad:)
      @creadas << { descripcion: descripcion, disponibilidad: disponibilidad }
      { 'id' => 'sol-nueva' }
    end
  end

  class ProcesadorFalso
    def initialize(error: nil) = @error = error

    def procesar(_evento)
      raise @error if @error

      { 'categoria' => 'instalacion', 'cubierta' => true, 'responsable' => 'constructora', 'interno' => 'x' }
    end
  end

  def conversacion(procesador = ProcesadorFalso.new)
    Agro::Conversacion.new(config: Config.new(modelo: 'claude-opus-5-5'), api_url: 'http://api', procesador: procesador)
  end

  def nombres(rol)
    conversacion.send(:herramientas, ApiChat.new, { 'rol' => rol }).map(&:name)
  end

  def test_cada_rol_recibe_solo_sus_herramientas
    assert_includes nombres('cliente'), 'registrar_reclamo'
    refute_includes nombres('cliente'), 'ver_pendientes'
    assert_includes nombres('trabajador'), 'ver_pendientes'
    refute_includes nombres('trabajador'), 'registrar_reclamo'
    assert_equal %w[buscar_manual ver_kpis], nombres('admin')
    refute_includes nombres('cliente'), 'agendar_visita'
    refute_includes nombres('arrendatario'), 'agendar_visita'
    assert_includes nombres('cliente'), 'ver_visitas'
    assert_includes nombres('arrendatario'), 'ver_visitas'
    assert_includes nombres('arrendatario'), 'ver_cobros'
    refute_includes nombres('arrendatario'), 'ver_kpis'
    assert_equal %w[buscar_manual ver_visitas], nombres('maestro')
    assert_includes nombres('trabajador'), 'marcar_urgente'
    refute_includes nombres('cliente'), 'marcar_urgente'
  end

  # Sin id usa la vivienda propia; con id (clientes con varias propiedades) la API valida que sea suya.
  def test_cliente_consulta_su_vivienda_por_defecto
    api = ApiChat.new
    herramienta = Agro::Herramientas::VerVivienda.new(api, { 'viviendaId' => 'viv-504' })
    r = herramienta.execute
    herramienta.execute(vivienda_id: 'viv-pub-1')
    assert_equal %w[viv-504 viv-pub-1], api.pedidas
    refute r[:vivienda].key?('secreto')
  end

  def test_error_de_la_api_vuelve_como_texto_para_el_modelo
    api = ApiChat.new(error: Agro::ApiClient::Error.new('API 403: {"error":"Tu rol no tiene acceso a esta acción"}'))
    r = Agro::Herramientas::VerVivienda.new(api, {}).execute(vivienda_id: 'viv-1')
    assert_equal({ error: 'Tu rol no tiene acceso a esta acción' }, r)
  end

  def test_registrar_reclamo_clasifica_y_registra_la_herramienta_usada
    api = ApiChat.new
    usadas = []
    h = Agro::Herramientas::RegistrarReclamo.new(api, ProcesadorFalso.new)
    h.registro = usadas
    r = h.execute(descripcion: 'Gotea el sifón del lavaplatos')
    assert_equal 'sol-nueva', r[:solicitud]
    assert_equal 'instalacion', r[:decision]['categoria']
    refute r[:decision].key?('interno')
    assert_equal ['registrar_reclamo'], usadas
  end

  def test_si_la_clasificacion_falla_el_reclamo_queda_registrado
    h = Agro::Herramientas::RegistrarReclamo.new(ApiChat.new, ProcesadorFalso.new(error: RuntimeError.new('sin red')))
    r = h.execute(descripcion: 'Gotea el sifón del lavaplatos')
    assert_equal 'sol-nueva', r[:solicitud]
    assert_nil r[:decision]
    assert_match(/manualmente/, r[:nota])
  end
end
