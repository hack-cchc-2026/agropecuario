require 'net/http'
require 'uri'

module Agro
  # Cliente de la API Java (backend/). El agente se identifica
  # con X-Agent-Token; la API solo le permite las rutas del agente.
  class ApiClient
    class Error < StandardError; end

    # token: X-Agent-Token del agente. bearer: token del usuario (chat), para
    # que la API aplique los permisos de su rol.
    def initialize(base_url:, token: nil, bearer: nil)
      @base = URI(base_url)
      @token = token
      @bearer = bearer
    end

    def solicitud(id) = get("/api/solicitudes/#{id}")
    def vivienda(id) = get("/api/viviendas/#{id}")
    def viviendas = get('/api/viviendas')
    def buscar_manual(q, vivienda_id: nil, limite: 4) = get('/api/manual/buscar', q: q, viviendaId: vivienda_id, limite: limite)
    def correcciones(limite: 8) = get('/api/decisiones/correcciones', limite: limite)
    def proveedores = get('/api/proveedores')
    def config_agente = get('/api/agente/config')
    def lecturas_fuera_de_rango = get('/api/sensores/lecturas', fueraDeRango: true)
    def solicitudes(estado: nil) = get('/api/solicitudes', estado: estado)
    def crear_solicitud(cuerpo) = post('/api/solicitudes', cuerpo.compact)
    def garantias(vivienda_id) = get("/api/viviendas/#{vivienda_id}/garantias")
    def mantenciones(vivienda_id) = get("/api/viviendas/#{vivienda_id}/mantenciones")
    def decisiones(estado: nil) = get('/api/decisiones', estado: estado)
    def alertas = get('/api/alertas')
    def ordenes(estado: nil) = get('/api/ordenes', estado: estado)
    def guardar_decision(decision) = post('/api/decisiones', decision)
    def crear_orden(orden) = post('/api/ordenes', orden)
    def registrar_alertas(alertas) = post('/api/alertas', alertas)
    def kpis = get('/api/kpis')
    def visitas(estado: nil) = get('/api/visitas', estado: estado)
    def propiedades = get('/api/propiedades')
    def cobros(estado: nil) = get('/api/cobros', estado: estado)
    def marcar_urgente(solicitud_id, motivo) = post("/api/solicitudes/#{solicitud_id}/urgente", { motivo: motivo })

    private

    def get(path, params = {})
      uri = @base.dup
      uri.path = path.split('/').map { |p| URI.encode_www_form_component(p) }.join('/')
      q = params.compact
      uri.query = URI.encode_www_form(q) unless q.empty?
      enviar(Net::HTTP::Get.new(uri), uri)
    end

    def post(path, body)
      uri = @base.dup
      uri.path = path
      req = Net::HTTP::Post.new(uri)
      req.body = JSON.generate(body)
      enviar(req, uri)
    end

    def enviar(req, uri)
      req['Content-Type'] = 'application/json'
      req['Accept'] = 'application/json'
      if @bearer
        req['Authorization'] = "Bearer #{@bearer}"
      else
        req['X-Agent-Token'] = @token
      end
      res = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https', open_timeout: 5, read_timeout: 30) do |http|
        http.request(req)
      end
      raise Error, "#{req.method} #{uri.path} -> #{res.code}: #{res.body.to_s[0, 300]}" unless res.is_a?(Net::HTTPSuccess)

      res.body.to_s.empty? ? nil : JSON.parse(res.body)
    end
  end
end
