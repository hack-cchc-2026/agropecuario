module Agro
  # Revisión diaria (POST /revision, la llama la API Java):
  # garantías por vencer, mantenciones de equipos que se acercan y sensores
  # fuera de rango. Todo determinista: no llama al modelo.
  class RevisionDiaria
    DIAS_MANTENCION = 30
    DIAS_SENSOR_CRITICO = 3

    def initialize(api:, hoy: -> { Date.today })
      @api = api
      @hoy = hoy
    end

    def ejecutar
      config = Reglas.config_con_defaults(@api.config_agente)
      viviendas = @api.viviendas
      alertas = viviendas.flat_map { |v| garantias_por_vencer(v, config) + mantenciones_proximas(v) }
      alertas += sensores(@api.lecturas_fuera_de_rango)
      @api.registrar_alertas(alertas) unless alertas.empty?
      Agro.logger.info("Revisión diaria: #{alertas.size} alertas en #{viviendas.size} viviendas")
      alertas
    end

    def garantias_por_vencer(vivienda, config)
      Reglas.garantias(vivienda['fechaRecepcion'], fecha_inscripcion: vivienda['fechaInscripcion'] || vivienda.dig('ficha', 'fechaInscripcion'), plazos: config['plazosGarantiaAnios'], hoy: hoy)
            .select { |g| g['vigente'] && g['diasRestantes'] <= config['diasAvisoGarantia'] }
            .map do |g|
              alerta(vivienda['id'], 'garantia_por_vencer', 'advertencia', g['vence'],
                     "La garantía de #{g['tipo']} vence el #{g['vence']} (en #{g['diasRestantes']} días). " \
                     'Avisar al propietario para que reporte fallas pendientes.')
            end
    end

    def mantenciones_proximas(vivienda)
      (vivienda['equipos'] || []).filter_map do |e|
        next unless e['instaladoEn'] && e['mantencionCadaMeses']

        proxima = Date.iso8601(e['instaladoEn'])
        proxima >>= e['mantencionCadaMeses'] while proxima < hoy
        next if (proxima - hoy).to_i > DIAS_MANTENCION

        alerta(vivienda['id'], 'mantencion_proxima', 'info', proxima.iso8601,
               "Mantención de #{e['tipo']} #{e['marca']} corresponde el #{proxima.iso8601}.")
      end
    end

    # Varias lecturas fuera de rango del mismo sensor en días distintos = crítica
    def sensores(lecturas)
      lecturas.group_by { |l| [l['viviendaId'], l['tipo']] }.map do |(vivienda_id, tipo), ls|
        dias = ls.map { |l| l['medidaEn'].to_s[0, 10] }.uniq.size
        ultima = ls.max_by { |l| l['medidaEn'].to_s }
        severidad = dias >= DIAS_SENSOR_CRITICO ? 'critica' : 'advertencia'
        alerta(vivienda_id, 'sensor_fuera_de_rango', severidad, hoy.iso8601,
               "#{tipo.tr('_', ' ').capitalize} en #{ultima['valor']}#{ultima['unidad']} " \
               "(umbral #{ultima['umbral']}), fuera de rango #{dias} día(s). Revisar posible filtración o ventilación.")
      end
    end

    private

    def hoy = @hoy.call

    def alerta(vivienda_id, tipo, severidad, fecha, mensaje)
      { 'viviendaId' => vivienda_id, 'tipo' => tipo, 'severidad' => severidad, 'fecha' => fecha, 'mensaje' => mensaje }
    end
  end
end
