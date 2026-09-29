migrate(
  (app) => {
    // =========================================================================
    // 1. EXPANDIR BONIFICAÇÕES DE 5 PARA 7 METAS EM rh_politica_loja_perfil
    // =========================================================================
    const politicaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')

    for (let i = 6; i <= 7; i++) {
      if (!politicaCol.fields.getByName(`meta_${i}_nome`)) {
        politicaCol.fields.add(new TextField({ name: `meta_${i}_nome` }))
      }
      if (!politicaCol.fields.getByName(`meta_${i}_tipo`)) {
        politicaCol.fields.add(
          new SelectField({
            name: `meta_${i}_tipo`,
            values: ['valor_fixo', 'percentual'],
            maxSelect: 1,
          }),
        )
      }
      if (!politicaCol.fields.getByName(`meta_${i}_valor`)) {
        politicaCol.fields.add(new NumberField({ name: `meta_${i}_valor` }))
      }
      if (!politicaCol.fields.getByName(`meta_${i}_regra`)) {
        politicaCol.fields.add(new TextField({ name: `meta_${i}_regra` }))
      }
    }
    app.save(politicaCol)

    // =========================================================================
    // 2. SINDICATO SINHORES: cesta_basica_valor = 371.80 e vr_valor_diario = 23.50
    // =========================================================================
    try {
      const sinhores = app.findFirstRecordByData('rh_sindicatos', 'nome', 'SINHORES')
      sinhores.set('cesta_basica_valor', 371.8)
      sinhores.set('vr_diario_obrigatorio', true)
      sinhores.set('vr_valor_diario', 23.5)
      sinhores.set(
        'cesta_basica_regras',
        'Cesta básica mensal compulsória R$ 371,80 conforme CCT SINHORES.',
      )
      app.save(sinhores)
    } catch (e) {
      console.warn('Sindicato SINHORES não encontrado para atualização de CCT:', e)
    }

    // =========================================================================
    // 3. CATÁLOGO DE BENEFÍCIOS (rh_beneficios_tipos):
    //    Garantir "Cesta Básica" (fixo_mensal, 371.80) e "VR diário" (por_dia_trabalhado, 23.50)
    // =========================================================================
    const benfTiposCol = app.findCollectionByNameOrId('rh_beneficios_tipos')

    // 3.1 Cesta Básica
    let tipoCestaBasica = null
    try {
      tipoCestaBasica = app.findFirstRecordByData('rh_beneficios_tipos', 'codigo', 'CESTA_BASICA')
    } catch (_) {
      try {
        tipoCestaBasica = app.findFirstRecordByData('rh_beneficios_tipos', 'nome', 'Cesta Básica')
      } catch (_) {}
    }

    if (tipoCestaBasica) {
      tipoCestaBasica.set('codigo', 'CESTA_BASICA')
      tipoCestaBasica.set('nome', 'Cesta Básica')
      tipoCestaBasica.set('tipo_calculo', 'fixo_mensal')
      tipoCestaBasica.set('valor_padrao', 371.8)
      tipoCestaBasica.set('ativo', true)
      app.save(tipoCestaBasica)
    } else {
      tipoCestaBasica = new Record(benfTiposCol)
      tipoCestaBasica.set('codigo', 'CESTA_BASICA')
      tipoCestaBasica.set('nome', 'Cesta Básica')
      tipoCestaBasica.set('incidencia', 'por_fora')
      tipoCestaBasica.set('tipo_calculo', 'fixo_mensal')
      tipoCestaBasica.set('valor_padrao', 371.8)
      tipoCestaBasica.set(
        'descricao',
        'Cesta básica mensal obrigatória conforme convenção coletiva.',
      )
      tipoCestaBasica.set('ativo', true)
      app.save(tipoCestaBasica)
    }

    // 3.2 VR Diário
    let tipoVrDiario = null
    try {
      tipoVrDiario = app.findFirstRecordByData('rh_beneficios_tipos', 'codigo', 'VR_DIARIO')
    } catch (_) {
      try {
        tipoVrDiario = app.findFirstRecordByData('rh_beneficios_tipos', 'nome', 'VR diário')
      } catch (_) {
        try {
          tipoVrDiario = app.findFirstRecordByData('rh_beneficios_tipos', 'nome', 'Vale Refeição')
        } catch (_) {}
      }
    }

    if (tipoVrDiario) {
      tipoVrDiario.set('codigo', 'VR_DIARIO')
      tipoVrDiario.set('nome', 'VR diário')
      tipoVrDiario.set('tipo_calculo', 'por_dia_trabalhado')
      tipoVrDiario.set('valor_padrao', 23.5)
      tipoVrDiario.set('ativo', true)
      app.save(tipoVrDiario)
    } else {
      tipoVrDiario = new Record(benfTiposCol)
      tipoVrDiario.set('codigo', 'VR_DIARIO')
      tipoVrDiario.set('nome', 'VR diário')
      tipoVrDiario.set('incidencia', 'por_fora')
      tipoVrDiario.set('tipo_calculo', 'por_dia_trabalhado')
      tipoVrDiario.set('valor_padrao', 23.5)
      tipoVrDiario.set(
        'descricao',
        'Vale refeição por dia trabalhado (dias de folga não recebem VR) conforme convenção coletiva.',
      )
      tipoVrDiario.set('ativo', true)
      app.save(tipoVrDiario)
    }

    // =========================================================================
    // 4. VINCULAR BENEFÍCIOS OBRIGATÓRIOS NAS POLÍTICAS ATIVAS DAS LOJAS L6 E L11
    // =========================================================================
    // Identificar lojas L06 e L11
    const lojasAlvo = []
    const todasLojas = app.findRecordsByFilter('lojas', '')
    for (const lj of todasLojas) {
      const cod = (lj.getString('codigo') || '').toUpperCase().trim()
      if (cod === 'L06' || cod === 'L6' || cod === '06' || cod === 'L11' || cod === '11') {
        lojasAlvo.push(lj)
      }
    }

    const benfPadraoCol = app.findCollectionByNameOrId('rh_politica_beneficios_padrao')

    for (const loja of lojasAlvo) {
      const politicasDaLoja = app.findRecordsByFilter(
        'rh_politica_loja_perfil',
        `loja_id = '${loja.id}' && ativo = true`,
      )

      for (const pol of politicasDaLoja) {
        // Garantir Cesta Básica na política
        try {
          const recCesta = app.findFirstRecordByData(
            'rh_politica_beneficios_padrao',
            'politica_id',
            pol.id,
            'beneficio_tipo_id',
            tipoCestaBasica.id,
          )
          recCesta.set('tipo_valor', 'moeda')
          recCesta.set('valor_padrao', 371.8)
          recCesta.set('regra_customizada', 'Cesta Básica mensal (CCT SINHORES - Obrigatória)')
          recCesta.set('ativo', true)
          app.save(recCesta)
        } catch (_) {
          const novo = new Record(benfPadraoCol)
          novo.set('politica_id', pol.id)
          novo.set('beneficio_tipo_id', tipoCestaBasica.id)
          novo.set('tipo_valor', 'moeda')
          novo.set('valor_padrao', 371.8)
          novo.set('percentual_padrao', 0)
          novo.set('regra_customizada', 'Cesta Básica mensal (CCT SINHORES - Obrigatória)')
          novo.set('ativo', true)
          app.save(novo)
        }

        // Garantir VR diário na política (por dia trabalhado; folga não recebe)
        try {
          const recVr = app.findFirstRecordByData(
            'rh_politica_beneficios_padrao',
            'politica_id',
            pol.id,
            'beneficio_tipo_id',
            tipoVrDiario.id,
          )
          recVr.set('tipo_valor', 'moeda')
          recVr.set('valor_padrao', 23.5)
          recVr.set(
            'regra_customizada',
            'VR diário R$ 23,50 por dia trabalhado (dias de folga não recebem VR - CCT SINHORES - Obrigatório)',
          )
          recVr.set('ativo', true)
          app.save(recVr)
        } catch (_) {
          const novo = new Record(benfPadraoCol)
          novo.set('politica_id', pol.id)
          novo.set('beneficio_tipo_id', tipoVrDiario.id)
          novo.set('tipo_valor', 'moeda')
          novo.set('valor_padrao', 23.5)
          novo.set('percentual_padrao', 0)
          novo.set(
            'regra_customizada',
            'VR diário R$ 23,50 por dia trabalhado (dias de folga não recebem VR - CCT SINHORES - Obrigatório)',
          )
          novo.set('ativo', true)
          app.save(novo)
        }
      }
    }
  },
  (app) => {
    // Reversão das 2 novas metas em rh_politica_loja_perfil
    try {
      const politicaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')
      for (let i = 6; i <= 7; i++) {
        politicaCol.fields.removeByName(`meta_${i}_nome`)
        politicaCol.fields.removeByName(`meta_${i}_tipo`)
        politicaCol.fields.removeByName(`meta_${i}_valor`)
        politicaCol.fields.removeByName(`meta_${i}_regra`)
      }
      app.save(politicaCol)
    } catch (_) {}
  },
)
