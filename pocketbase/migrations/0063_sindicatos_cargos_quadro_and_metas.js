migrate(
  (app) => {
    // 1. Pré-cadastrar os 2 sindicatos: SINCOVAT e SINHORES via migração
    const sindicatosCol = app.findCollectionByNameOrId('rh_sindicatos')

    // 1.1 SINCOVAT (Sindicato do Comércio Varejista de Taubaté e Região)
    try {
      app.findFirstRecordByData('rh_sindicatos', 'nome', 'SINCOVAT')
    } catch (_) {
      const rec = new Record(sindicatosCol)
      rec.set('nome', 'SINCOVAT')
      rec.set('segmento', 'Comércio Varejista de Taubaté e Região')
      rec.set('cidade_base', 'Taubaté/SP')
      rec.set('data_base', '1º de Setembro')
      rec.set(
        'clausulas_adicionais',
        'Sindicato do Comércio Varejista de Taubaté e Região — aplicável às lojas do comércio em geral.',
      )
      rec.set('ativo', true)
      app.save(rec)
    }

    // 1.2 SINHORES (Sindicato de Hotéis, Restaurantes, Bares e Similares)
    try {
      app.findFirstRecordByData('rh_sindicatos', 'nome', 'SINHORES')
    } catch (_) {
      const rec = new Record(sindicatosCol)
      rec.set('nome', 'SINHORES')
      rec.set('segmento', 'Hotéis, Restaurantes, Bares e Similares')
      rec.set('cidade_base', 'Taubaté/SP')
      rec.set('data_base', '1º de Maio')
      rec.set(
        'clausulas_adicionais',
        'Sindicato de Hotéis, Restaurantes, Bares e Similares — aplicável a cafeterias, docerias, alimentação e serviços afins.',
      )
      rec.set('ativo', true)
      app.save(rec)
    }

    // 2. Adicionar campos de configuração de até 5 metas sequenciais e modo de bônus (R$ ou %) em rh_politica_loja_perfil
    const politicaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')

    // Bônus PE tipo (moeda ou percentual)
    if (!politicaCol.fields.getByName('bonus_pe_tipo')) {
      politicaCol.fields.add(
        new SelectField({
          name: 'bonus_pe_tipo',
          values: ['valor_fixo', 'percentual'],
          maxSelect: 1,
        }),
      )
    }

    // Configuração estruturada das até 5 metas sequenciais (ex: PE, M1, M2, M3, Meta Premium)
    // Permite nomes customizados, tipo de cálculo (R$ ou %) e valores por meta
    if (!politicaCol.fields.getByName('metas_sequenciais')) {
      politicaCol.fields.add(
        new JSONField({
          name: 'metas_sequenciais',
          maxSize: 1048576,
        }),
      )
    }

    // Campos diretos das 5 metas para filtros e visualização rápida caso necessário
    for (let i = 1; i <= 5; i++) {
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

    // Campos de holerite / parte fixa obrigatória
    if (!politicaCol.fields.getByName('referencia_inss')) {
      politicaCol.fields.add(new TextField({ name: 'referencia_inss' }))
    }
    if (!politicaCol.fields.getByName('referencia_fgts')) {
      politicaCol.fields.add(new TextField({ name: 'referencia_fgts' }))
    }
    if (!politicaCol.fields.getByName('referencia_dsr')) {
      politicaCol.fields.add(new TextField({ name: 'referencia_dsr' }))
    }
    if (!politicaCol.fields.getByName('referencia_salario_familia')) {
      politicaCol.fields.add(new TextField({ name: 'referencia_salario_familia' }))
    }
    if (!politicaCol.fields.getByName('vt_desconto_percentual')) {
      politicaCol.fields.add(new NumberField({ name: 'vt_desconto_percentual' })) // padrão legal 6%
    }

    app.save(politicaCol)

    // 3. Atualizar rh_politica_beneficios_padrao para suportar tipo_valor ('moeda' ou 'percentual')
    const benfCol = app.findCollectionByNameOrId('rh_politica_beneficios_padrao')
    if (!benfCol.fields.getByName('tipo_valor')) {
      benfCol.fields.add(
        new SelectField({
          name: 'tipo_valor',
          values: ['moeda', 'percentual'],
          maxSelect: 1,
        }),
      )
    }
    app.save(benfCol)

    // 4. ALINHAR CARGOS AOS PERFIS DO QUADRO
    // Usuário: "alterar as opções de cargo no cadastro de colaboradores para as mesmas opções de Perfil / Função do Quadro"
    // (funcionário, gerente, confeiteira, supervisor 1, supervisor 2, áreas do escritório: Financeiro, Comercial, Marketing, Logística/Manutenção, Compras/TI, Aux. Escritório)
    const cargosCol = app.findCollectionByNameOrId('cargos')

    // Adicionar campo perfil_politica_chave em cargos para vinculação direta e herança
    if (!cargosCol.fields.getByName('perfil_politica_chave')) {
      cargosCol.fields.add(
        new SelectField({
          name: 'perfil_politica_chave',
          values: [
            'funcionario',
            'gerente',
            'confeiteira',
            'supervisor_1',
            'supervisor_2',
            'area_financeiro',
            'area_comercial',
            'area_marketing',
            'area_logistica_manutencao',
            'area_compras_ti',
            'area_aux_escritorio',
          ],
          maxSelect: 1,
        }),
      )
      app.save(cargosCol)
    }

    // Lista canônica de cargos alinhada estritamente aos perfis do Quadro
    const perfisAlinhamento = [
      { chave: 'funcionario', nome: 'Funcionário' },
      { chave: 'gerente', nome: 'Gerente' },
      { chave: 'confeiteira', nome: 'Confeiteira' },
      { chave: 'supervisor_1', nome: 'Supervisor 1' },
      { chave: 'supervisor_2', nome: 'Supervisor 2' },
      { chave: 'area_financeiro', nome: 'Financeiro' },
      { chave: 'area_comercial', nome: 'Comercial' },
      { chave: 'area_marketing', nome: 'Marketing' },
      { chave: 'area_logistica_manutencao', nome: 'Logística / Manutenção' },
      { chave: 'area_compras_ti', nome: 'Compras / TI' },
      { chave: 'area_aux_escritorio', nome: 'Aux. Escritório' },
    ]

    for (const p of perfisAlinhamento) {
      try {
        const existente = app.findFirstRecordByData('cargos', 'nome', p.nome)
        existente.set('perfil_politica_chave', p.chave)
        existente.set('ativo', true)
        app.save(existente)
      } catch (_) {
        const rec = new Record(cargosCol)
        rec.set('nome', p.nome)
        rec.set('perfil_politica_chave', p.chave)
        rec.set('ativo', true)
        app.save(rec)
      }
    }

    // Mapear cargos legados que já estavam atribuídos a colaboradores para o perfil correspondente
    // Ex: "Atendente", "Vendedor", "Atendente de Loja" -> "funcionario"
    // "Aux de Cozinha", "Cozinha" -> "confeiteira"
    // "Administrativo" -> "area_aux_escritorio"
    const legadosMap = [
      { padrao: 'Atendente', chave: 'funcionario' },
      { padrao: 'Atendente de Loja', chave: 'funcionario' },
      { padrao: 'Vendedor', chave: 'funcionario' },
      { padrao: 'Vendedor(a)', chave: 'funcionario' },
      { padrao: 'Operador(a) de Caixa', chave: 'funcionario' },
      { padrao: 'Aux de Loja', chave: 'funcionario' },
      { padrao: 'Cozinha', chave: 'confeiteira' },
      { padrao: 'Aux de Cozinha', chave: 'confeiteira' },
      { padrao: 'Subgerente', chave: 'gerente' },
      { padrao: 'Líder de Equipe', chave: 'gerente' },
      { padrao: 'Administrativo', chave: 'area_aux_escritorio' },
      { padrao: 'Retaguarda', chave: 'area_aux_escritorio' },
    ]

    for (const leg of legadosMap) {
      try {
        const rec = app.findFirstRecordByData('cargos', 'nome', leg.padrao)
        if (!rec.getString('perfil_politica_chave')) {
          rec.set('perfil_politica_chave', leg.chave)
          app.save(rec)
        }
      } catch (_) {}
    }
  },
  (app) => {
    // Reverter modificações caso down seja invocado
    try {
      const sindicatosCol = app.findCollectionByNameOrId('rh_sindicatos')
      try {
        const s1 = app.findFirstRecordByData('rh_sindicatos', 'nome', 'SINCOVAT')
        app.delete(s1)
      } catch (_) {}
      try {
        const s2 = app.findFirstRecordByData('rh_sindicatos', 'nome', 'SINHORES')
        app.delete(s2)
      } catch (_) {}
    } catch (_) {}
  },
)
