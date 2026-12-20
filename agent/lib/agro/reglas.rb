module Agro
  # Reglas duras del negocio. Se calculan en código y el modelo no las puede
  # cambiar: plazos de garantía, cobertura y cuándo decide una persona.
  module Reglas
    CATEGORIAS = %w[terminacion instalacion estructura mantencion_propietario mal_uso].freeze
    CON_GARANTIA = %w[terminacion instalacion estructura].freeze
    # LGUC art. 18: recepción DOM (10/5); inscripción CBR (3).
    PLAZOS_DEFAULT = { 'terminacion' => 3, 'instalacion' => 5, 'estructura' => 10 }.freeze
    CONFIG_DEFAULT = {
      'umbralConfianza' => 0.7,
      'montoMaximoSinAprobacion' => 150_000,
      'diasAvisoGarantia' => 30,
      'plazosGarantiaAnios' => PLAZOS_DEFAULT
    }.freeze

    module_function

    def config_con_defaults(config)
      c = CONFIG_DEFAULT.merge(config || {})
      c['plazosGarantiaAnios'] = PLAZOS_DEFAULT.merge(c['plazosGarantiaAnios'] || {})
      c
    end

    def vencimiento(fecha_recepcion, categoria, plazos = PLAZOS_DEFAULT, fecha_inscripcion: nil)
      return nil unless CON_GARANTIA.include?(categoria)
      inicio = categoria == 'terminacion' ? fecha_inscripcion : fecha_recepcion
      return nil if inicio.to_s.empty?
      Date.iso8601(inicio.to_s) >> (12 * plazos.fetch(categoria))
    rescue Date::Error
      nil
    end

    # => { cubierta: bool, vence: Date|nil }
    def cobertura(categoria:, fecha_recepcion:, fecha_inscripcion: nil, plazos: PLAZOS_DEFAULT, hoy: Date.today)
      vence = vencimiento(fecha_recepcion, categoria, plazos, fecha_inscripcion: fecha_inscripcion)
      { cubierta: !vence.nil? && hoy <= vence, vence: vence, falta_fecha: CON_GARANTIA.include?(categoria) && vence.nil? }
    end

    def garantias(fecha_recepcion, fecha_inscripcion: nil, plazos: PLAZOS_DEFAULT, hoy: Date.today)
      CON_GARANTIA.map do |tipo|
        vence = vencimiento(fecha_recepcion, tipo, plazos, fecha_inscripcion: fecha_inscripcion)
        { 'tipo' => tipo, 'vence' => vence&.iso8601, 'vigente' => vence && hoy <= vence, 'diasRestantes' => vence && (vence - hoy).to_i }
      end
    end

    # Si no está cubierta, paga el propietario; si lo está, se acepta la
    # propuesta del modelo solo cuando es un responsable válido.
    def responsable(cubierta:, sugerido:, proveedores_validos: [])
      return 'propietario' unless cubierta
      return sugerido if sugerido == 'constructora'

      id = sugerido.to_s.delete_prefix('subcontratista:')
      sugerido.to_s.start_with?('subcontratista:') && proveedores_validos.include?(id) ? sugerido : 'constructora'
    end

    # Lista de motivos por los que una persona debe aprobar. Vacía = el agente actúa solo.
    def motivos_aprobacion(categoria:, cubierta:, responsable:, costo_estimado:, confianza:, config:)
      motivos = []
      motivos << 'Falla de estructura: siempre la revisa una persona' if categoria == 'estructura'
      motivos << 'Garantía rechazada o no aplica: lo confirma una persona' unless cubierta
      if cubierta && responsable != 'propietario' && costo_estimado.to_i > config['montoMaximoSinAprobacion'].to_i
        motivos << "Costo estimado #{costo_estimado} CLP sobre el máximo sin aprobación (#{config['montoMaximoSinAprobacion']})"
      end
      if confianza.to_f < config['umbralConfianza'].to_f
        motivos << "Confianza #{confianza.to_f.round(2)} bajo el umbral #{config['umbralConfianza']}"
      end
      motivos
    end

    # Fecha de visita: hoy + días hábiles según urgencia (sin fines de semana).
    def fecha_propuesta(dias_habiles, hoy: Date.today)
      fecha = hoy
      restantes = dias_habiles.to_i.clamp(1, 15)
      while restantes.positive?
        fecha += 1
        restantes -= 1 unless fecha.saturday? || fecha.sunday?
      end
      fecha
    end
  end
end
