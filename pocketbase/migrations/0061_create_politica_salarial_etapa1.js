migrate(
  (app) => {
    // 1. rh_beneficios_tipos (Catálogo de Tipos de Benefício / Remuneração)
    const colBeneficios = new Collection({
      name: 'rh_beneficios_tipos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'codigo', type: 'text', required: true },
        { name: 'nome', type: 'text', required: true },
        {
          name: 'tipo_calculo',
          type: 'select',
          values: [
            'fixo_mensal',
            'percentual_faturamento',
            'por_dia_trabalhado',
            'por_loja_gerenciada',
          ],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'incidencia',
          type: 'select',
          values: ['por_dentro', 'por_fora'],
          maxSelect: 1,
          required: true,
        },
        { name: 'descricao', type: 'text' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_rh_benef_tipo_cod ON rh_beneficios_tipos (codigo)'],
    })
    app.save(colBeneficios)

    // 2. rh_sindicatos (Cadastro de Sindicatos por segmento com cláusulas)
    const colSindicatos = new Collection({
      name: 'rh_sindicatos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'cnpj', type: 'text' },
        { name: 'segmento', type: 'text' }, // Ex: Comércio Varejista Taubaté, Alimentação/Refeições Rápidas, etc.
        { name: 'cidade_base', type: 'text' },
        { name: 'data_base', type: 'text' }, // Ex: '1º de Setembro', 'Maio'
        { name: 'vigencia_inicio', type: 'date' },
        { name: 'vigencia_fim', type: 'date' },
        { name: 'piso_salarial_6h', type: 'number' },
        { name: 'piso_salarial_8h', type: 'number' },
        { name: 'cesta_basica_valor', type: 'number' },
        { name: 'cesta_basica_regras', type: 'text' },
        { name: 'vr_diario_obrigatorio', type: 'bool' },
        { name: 'vr_valor_diario', type: 'number' },
        { name: 'vr_diferenciado_dom_fer', type: 'bool' },
        { name: 'vr_valor_dom_fer', type: 'number' },
        { name: 'clausulas_adicionais', type: 'text' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_rh_sind_segmento ON rh_sindicatos (segmento)'],
    })
    app.save(colSindicatos)

    const savedSindicatosCol = app.findCollectionByNameOrId('rh_sindicatos')
    const savedBeneficiosCol = app.findCollectionByNameOrId('rh_beneficios_tipos')
    const lojasCol = app.findCollectionByNameOrId('lojas')

    // 3. rh_politica_loja_perfil (Parâmetros da política por Loja + Perfil)
    const colPoliticaLojaPerfil = new Collection({
      name: 'rh_politica_loja_perfil',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
          required: true,
        },
        {
          name: 'perfil_chave',
          type: 'select',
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
          required: true,
        },
        { name: 'perfil_nome', type: 'text', required: true },
        {
          name: 'sindicato_id',
          type: 'relation',
          collectionId: savedSindicatosCol.id,
          maxSelect: 1,
        },
        { name: 'piso_6h', type: 'number' },
        { name: 'piso_8h', type: 'number' },
        { name: 'percentual_cargo_confianca', type: 'number' }, // padrão 40 (%)
        { name: 'vt_ativo', type: 'bool' },
        { name: 'vt_regra', type: 'text' }, // Ex: 'Dias trabalhados (desconto legal 6%)'
        { name: 'bonus_pe_fixo', type: 'number' }, // Para lojas 04, 09, 10 = R$ 100,00
        { name: 'bonus_pe_regra', type: 'text' }, // 'Fixo R$ 100,00' ou '95% da meta 1'
        { name: 'vigencia_inicio', type: 'date', required: true },
        { name: 'vigencia_fim', type: 'date' },
        { name: 'observacoes_negociar', type: 'text' }, // Itens a negociar / notas RH
        { name: 'itens_negociar', type: 'json' }, // Estrutura livre para itens preenchíveis e editáveis
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_rh_pol_loja_perfil ON rh_politica_loja_perfil (loja_id, perfil_chave)',
        'CREATE INDEX idx_rh_pol_vigencia ON rh_politica_loja_perfil (vigencia_inicio)',
      ],
    })
    app.save(colPoliticaLojaPerfil)

    const savedPoliticaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')

    // 4. rh_politica_beneficios_padrao (Valores e parâmetros padrão de benefícios por política loja+perfil)
    const colPoliticaBeneficios = new Collection({
      name: 'rh_politica_beneficios_padrao',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'politica_id',
          type: 'relation',
          collectionId: savedPoliticaCol.id,
          maxSelect: 1,
          required: true,
          cascadeDelete: true,
        },
        {
          name: 'beneficio_tipo_id',
          type: 'relation',
          collectionId: savedBeneficiosCol.id,
          maxSelect: 1,
          required: true,
        },
        { name: 'valor_padrao', type: 'number' },
        { name: 'percentual_padrao', type: 'number' },
        { name: 'regra_customizada', type: 'text' },
        { name: 'a_negociar', type: 'bool' },
        { name: 'valor_negociado', type: 'text' }, // texto flexível para valores 'a negociar' ou preenchíveis
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_rh_pol_ben_politica ON rh_politica_beneficios_padrao (politica_id)',
        'CREATE INDEX idx_rh_pol_ben_tipo ON rh_politica_beneficios_padrao (beneficio_tipo_id)',
      ],
    })
    app.save(colPoliticaBeneficios)
  },
  (app) => {
    const list = [
      'rh_politica_beneficios_padrao',
      'rh_politica_loja_perfil',
      'rh_sindicatos',
      'rh_beneficios_tipos',
    ]
    for (const name of list) {
      try {
        const c = app.findCollectionByNameOrId(name)
        app.delete(c)
      } catch (_) {}
    }
  },
)
