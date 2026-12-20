module Agro
  # Flujo de una incidencia.creada:
  #   1. reúne contexto desde la API (solicitud, vivienda, manual, proveedores, correcciones)
  #   2. pide al modelo la clasificación (Clasificador)
  #   3. aplica las reglas duras (cobertura, responsable, aprobación)
  #   4. guarda la decisión y, si no requiere aprobación, crea la orden
  class Procesador
    def initialize(api:, clasificador:, hoy: -> { Date.today })
      @api = api
      @clasificador = clasificador
      @hoy = hoy
    end

    def procesar(mensaje)
      sol = @api.solicitud(mensaje.fetch('solicitudId'))
      if sol['decisionId']
        Agro.logger.info("Solicitud #{sol['id']} ya tiene decisión #{sol['decisionId']}; se omite (mensaje repetido)")
        return nil
      end

      config = Reglas.config_con_defaults(@api.config_agente)
      vivienda = @api.vivienda(sol['viviendaId'])
      proveedores = @api.proveedores
      contexto = {
        instrucciones: config['instrucciones'].to_s,
        solicitud: sol,
        vivienda: vivienda,
        garantias: Reglas.garantias(vivienda['fechaRecepcion'], fecha_inscripcion: vivienda['fechaInscripcion'] || vivienda.dig('ficha', 'fechaInscripcion'), plazos: config['plazosGarantiaAnios'], hoy: hoy),
        manual: @api.buscar_manual(sol['descripcion'], vivienda_id: vivienda['id']),
        proveedores: proveedores,
        correcciones: @api.correcciones
      }

      propuesta = clasificar(contexto)
      decision = aplicar_reglas(sol, vivienda, propuesta, proveedores, config)
      guardada = @api.guardar_decision(decision)
      Agro.logger.info("Decisión #{guardada&.dig('id')} para #{sol['id']}: #{decision['categoria']}, " \
                       "aprobación=#{decision['requiereAprobacion']} (#{decision['motivosAprobacion'].join('; ')})")

      marcar_urgente(sol, propuesta)

      unless decision['requiereAprobacion']
        @api.crear_orden(
          'solicitudId' => sol['id'], 'decisionId' => guardada['id'],
          'responsable' => decision['responsable'], 'fechaPropuesta' => decision['fechaPropuesta']
        )
      end
      decision
    end

    def aplicar_reglas(sol, vivienda, propuesta, proveedores, config)
      categoria = propuesta['categoria']
      cob = Reglas.cobertura(categoria: categoria, fecha_recepcion: vivienda['fechaRecepcion'],
                             fecha_inscripcion: vivienda['fechaInscripcion'] || vivienda.dig('ficha', 'fechaInscripcion'),
                             plazos: config['plazosGarantiaAnios'], hoy: hoy)
      responsable = Reglas.responsable(
        cubierta: cob[:cubierta], sugerido: propuesta['responsableSugerido'],
        proveedores_validos: proveedores.map { |p| p['id'] }
      )
      confianza = propuesta['confianza'].to_f.clamp(0.0, 1.0)
      motivos = Reglas.motivos_aprobacion(
        categoria: categoria, cubierta: cob[:cubierta], responsable: responsable,
        costo_estimado: propuesta['costoEstimado'], confianza: confianza, config: config
      )
      motivos.unshift('Falta la fecha legal de inicio de garantía: revisar documentos antes de decidir la cobertura') if cob[:falta_fecha]
      motivos.unshift(propuesta['errorAgente']) if propuesta['errorAgente']

      {
        'solicitudId' => sol['id'],
        'categoria' => categoria,
        'cubierta' => cob[:cubierta],
        'venceGarantia' => cob[:vence]&.iso8601,
        'responsable' => responsable,
        'fechaPropuesta' => cob[:cubierta] ? Reglas.fecha_propuesta(propuesta['urgenciaDias'] || 3, hoy: hoy).iso8601 : nil,
        'requiereAprobacion' => !motivos.empty?,
        'motivosAprobacion' => motivos,
        'motivo' => propuesta['motivo'],
        'cita' => propuesta['cita'],
        'costoEstimado' => propuesta['costoEstimado'],
        'confianza' => confianza,
        'modelo' => propuesta['modelo'],
        'prioridad' => prioridad(categoria, propuesta),
        # Lo cubierto por garantía siempre se visita; lo demás puede resolverse con instrucciones
        'requiereVisita' => cob[:cubierta] || propuesta['requiereVisita'] != false,
        'respuestaCliente' => propuesta['respuestaCliente']
      }
    end

    private

    def hoy = @hoy.call

    # Regla sobre el triaje del modelo: riesgo (1 día) siempre urgente; estructura nunca menos que alta.
    def prioridad(categoria, propuesta)
      p = %w[urgente alta media baja].include?(propuesta['prioridad']) ? propuesta['prioridad'] : 'media'
      p = 'urgente' if propuesta['urgenciaDias'].to_i == 1
      p = 'alta' if categoria == 'estructura' && %w[media baja].include?(p)
      p
    end

    # El agente también detecta urgencias (urgencia 1 día = riesgo). La regla de palabras
    # ya corre en la API al crear el reclamo; esto cubre lo que la regla no ve.
    def marcar_urgente(sol, propuesta)
      return if sol['urgente'] || propuesta['urgenciaDias'].to_i != 1 || !@api.respond_to?(:marcar_urgente)

      @api.marcar_urgente(sol['id'], "El agente detectó riesgo: #{propuesta['motivo']}".slice(0, 300))
    rescue StandardError => e
      Agro.logger.warn("No se pudo marcar urgente #{sol['id']}: #{e.message}")
    end

    # Si el modelo falla o rechaza, la solicitud no se pierde: queda para
    # revisión humana con confianza 0.
    def clasificar(contexto)
      @clasificador.clasificar(contexto)
    rescue Clasificador::SinRespuesta => e
      Agro.logger.warn("Clasificación sin respuesta: #{e.message}")
      {
        'categoria' => 'terminacion', 'responsableSugerido' => 'constructora', 'urgenciaDias' => 3,
        'motivo' => "El agente no pudo clasificar esta solicitud (#{e.message}). Requiere revisión manual.",
        'cita' => nil, 'costoEstimado' => nil, 'confianza' => 0.0, 'modelo' => 'ninguno',
        'errorAgente' => 'El agente no pudo clasificar: revisión manual'
      }
    end
  end
end
