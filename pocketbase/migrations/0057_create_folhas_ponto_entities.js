migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const colabCol = app.findCollectionByNameOrId('colaboradores')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. ponto_loja_horarios (configuração de horários de funcionamento e escalas padrão por loja)
    const pontoLojaHorarios = new Collection({
      name: 'ponto_loja_horarios',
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
          cascadeDelete: true,
        },
        { name: 'escala_tipo', type: 'text', required: true }, // '3x1', '2x1', '6x1'
        { name: 'abre_seg_sab', type: 'text' }, // ex: '10:00'
        { name: 'fecha_seg_sab', type: 'text' }, // ex: '22:00'
        { name: 'abre_dom_fer', type: 'text' }, // ex: '12:30'
        { name: 'fecha_dom_fer', type: 'text' }, // ex: '20:00'
        { name: 'abre_sab', type: 'text' }, // para lojas de rua com sábado específico ex: '08:45'
        { name: 'fecha_sab', type: 'text' }, // ex: '14:00'
        { name: 'abre_sex_sab', type: 'text' }, // para L8 sex/sáb: 10:00
        { name: 'fecha_sex_sab', type: 'text' }, // para L8 sex/sáb: 21:00
        { name: 'descricao_jornada', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_ponto_loja_horario_loja ON ponto_loja_horarios (loja_id)'],
    })
    app.save(pontoLojaHorarios)

    // 2. ponto_campanhas (datas de abertura de domingo/feriado para lojas de rua)
    const pontoCampanhas = new Collection({
      name: 'ponto_campanhas',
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
          cascadeDelete: true,
        },
        { name: 'ano', type: 'number', required: true, onlyInt: true },
        { name: 'data', type: 'date', required: true }, // data YYYY-MM-DD
        { name: 'nome_campanha', type: 'text', required: true }, // ex: 'Natal', 'Páscoa', 'Dia das Mães', 'Dia dos Namorados'
        { name: 'horario_abertura', type: 'text' },
        { name: 'horario_fechamento', type: 'text' },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ponto_campanhas_loja_ano ON ponto_campanhas (loja_id, ano)',
        'CREATE INDEX idx_ponto_campanhas_data ON ponto_campanhas (data)',
      ],
    })
    app.save(pontoCampanhas)

    // 3. ponto_folhas (folha mensal individual)
    const pontoFolhas = new Collection({
      name: 'ponto_folhas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          collectionId: colabCol.id,
          maxSelect: 1,
          required: true,
          cascadeDelete: true,
        },
        {
          name: 'loja_atuante_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
          required: true,
        },
        { name: 'competencia_ano', type: 'number', required: true, onlyInt: true }, // ano de referência do fechamento (ex: 2026)
        { name: 'competencia_mes', type: 'number', required: true, onlyInt: true }, // mês de referência do fechamento (ex: 10 para 26/09 a 25/10)
        { name: 'periodo_inicio', type: 'date', required: true }, // ex: 2026-09-26
        { name: 'periodo_fim', type: 'date', required: true }, // ex: 2026-10-25
        { name: 'titulo', type: 'text', required: true }, // ex: 'Folha de Ponto 26/09 a 25/10'
        {
          name: 'tipo_jornada',
          type: 'select',
          values: ['8h', '6h'],
          maxSelect: 1,
          required: true,
        }, // 8h (44h/sem) ou 6h (36h/sem)
        {
          name: 'status',
          type: 'select',
          values: ['Em preenchimento', 'Conferida'],
          maxSelect: 1,
          required: true,
        },
        { name: 'saldo_normal_minutos', type: 'number', onlyInt: true }, // em minutos (+crédito, -débito)
        { name: 'saldo_feriado_minutos', type: 'number', onlyInt: true }, // em minutos (domingos/feriados trabalhados da escala)
        { name: 'total_horas_trabalhadas_minutos', type: 'number', onlyInt: true },
        { name: 'observacoes', type: 'text' },
        {
          name: 'conferido_por_id',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
        },
        { name: 'conferido_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_ponto_folhas_colab_comp ON ponto_folhas (colaborador_id, competencia_ano, competencia_mes)',
        'CREATE INDEX idx_ponto_folhas_loja ON ponto_folhas (loja_atuante_id)',
        'CREATE INDEX idx_ponto_folhas_status ON ponto_folhas (status)',
      ],
    })
    app.save(pontoFolhas)

    const pontoFolhasCol = app.findCollectionByNameOrId('ponto_folhas')

    // 4. ponto_lancamentos_diarios (linhas da grade diária 26 -> 25)
    const pontoLancamentos = new Collection({
      name: 'ponto_lancamentos_diarios',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'folha_id',
          type: 'relation',
          collectionId: pontoFolhasCol.id,
          maxSelect: 1,
          required: true,
          cascadeDelete: true,
        },
        { name: 'data', type: 'date', required: true }, // YYYY-MM-DD
        { name: 'dia_semana', type: 'text', required: true }, // 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM'
        { name: 'dia_ordem', type: 'number', required: true, onlyInt: true }, // 1 a 31
        { name: 'eh_feriado', type: 'bool' },
        { name: 'nome_feriado', type: 'text' },
        { name: 'eh_folga', type: 'bool' }, // marcada como folga / DSR
        { name: 'entrada', type: 'text' }, // 'HH:mm'
        { name: 'intervalo1_saida', type: 'text' }, // 'HH:mm'
        { name: 'intervalo1_retorno', type: 'text' }, // 'HH:mm'
        { name: 'intervalo2_saida', type: 'text' }, // 'HH:mm' (para almoço dividido em 2 períodos de 30min)
        { name: 'intervalo2_retorno', type: 'text' }, // 'HH:mm'
        { name: 'saida', type: 'text' }, // 'HH:mm'
        { name: 'horas_trabalhadas_minutos', type: 'number', onlyInt: true },
        { name: 'jornada_prevista_minutos', type: 'number', onlyInt: true },
        { name: 'credito_minutos', type: 'number', onlyInt: true },
        { name: 'debito_minutos', type: 'number', onlyInt: true },
        { name: 'saldo_dia_minutos', type: 'number', onlyInt: true },
        { name: 'banco_tipo', type: 'text' }, // 'normal' ou 'feriado'
        { name: 'inconsistencias', type: 'json' }, // lista de alertas/violações encontradas
        { name: 'justificativa', type: 'text' }, // caso haja atestado ou justificativa
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_ponto_lanc_folha_data ON ponto_lancamentos_diarios (folha_id, data)',
        'CREATE INDEX idx_ponto_lanc_folha ON ponto_lancamentos_diarios (folha_id)',
      ],
    })
    app.save(pontoLancamentos)

    // 5. Pre-popular configurações padrão de horários por loja
    const pontoLojaHorariosCol = app.findCollectionByNameOrId('ponto_loja_horarios')
    const todasLojas = app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 100, 0)

    const configsPadraoPorCodigo = {
      'Loja 01': {
        escala_tipo: '3x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '22:00',
        abre_dom_fer: '12:30',
        fecha_dom_fer: '20:00',
        descricao_jornada: 'Shopping seg-sáb 10:00-22:00, dom/fer 12:30-20:00 (Escala 3x1)',
      },
      'Loja 02': {
        escala_tipo: '6x1',
        abre_seg_sab: '08:45',
        fecha_seg_sab: '18:30',
        abre_sab: '08:45',
        fecha_sab: '14:00',
        abre_dom_fer: '',
        fecha_dom_fer: '',
        descricao_jornada: 'Rua seg-sex 08:45-18:30, sáb 08:45-14:00 (Folga domingos/feriados)',
      },
      'Loja 03': {
        escala_tipo: '2x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '22:00',
        abre_dom_fer: '13:00',
        fecha_dom_fer: '20:00',
        descricao_jornada: 'Shopping seg-sáb 10:00-22:00, dom/fer 13:00-20:00 (Escala 2x1)',
      },
      'Loja 04': {
        escala_tipo: '2x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '22:00',
        abre_dom_fer: '13:00',
        fecha_dom_fer: '20:00',
        descricao_jornada: 'Shopping seg-sáb 10:00-22:00, dom/fer 13:00-20:00 (Escala 2x1)',
      },
      'Loja 05': {
        escala_tipo: '2x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '22:00',
        abre_dom_fer: '12:30',
        fecha_dom_fer: '20:30',
        descricao_jornada: 'Shopping seg-sáb 10:00-22:00, dom/fer 12:30-20:30 (Escala 2x1)',
      },
      'Loja 06': {
        escala_tipo: '2x1',
        abre_seg_sab: '09:00',
        fecha_seg_sab: '22:15',
        abre_dom_fer: '11:00',
        fecha_dom_fer: '21:00',
        descricao_jornada: 'Shopping seg-sáb 09:00-22:15, dom/fer 11:00-21:00 (Escala 2x1)',
      },
      'Loja 07': {
        escala_tipo: '6x1',
        abre_seg_sab: '08:45',
        fecha_seg_sab: '18:30',
        abre_sab: '08:45',
        fecha_sab: '14:00',
        abre_dom_fer: '',
        fecha_dom_fer: '',
        descricao_jornada: 'Rua seg-sex 08:45-18:30, sáb 08:45-14:00 (Folga domingos/feriados)',
      },
      'Loja 08': {
        escala_tipo: '6x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '20:00', // seg-qui 10:00-20:00
        abre_sex_sab: '10:00',
        fecha_sex_sab: '21:00', // sex/sáb 10:00-21:00
        abre_dom_fer: '',
        fecha_dom_fer: '',
        descricao_jornada: 'Rua seg-qui 10:00-20:00, sex/sáb 10:00-21:00 (Folga domingos/feriados)',
      },
      'Loja 09': {
        escala_tipo: '6x1',
        abre_seg_sab: '09:00',
        fecha_seg_sab: '18:30',
        abre_sab: '09:00',
        fecha_sab: '13:30',
        abre_dom_fer: '',
        fecha_dom_fer: '',
        descricao_jornada:
          'Rua seg-sex 09:00-18:30, sáb 09:00-13:30 (Folga domingos/feriados, exceto Natal)',
      },
      'Loja 10': {
        escala_tipo: '2x1',
        abre_seg_sab: '10:00',
        fecha_seg_sab: '22:00',
        abre_dom_fer: '13:00',
        fecha_dom_fer: '20:00',
        descricao_jornada: 'Shopping seg-sáb 10:00-22:00, dom/fer 13:00-20:00 (Escala 2x1)',
      },
      'Loja 11': {
        escala_tipo: '6x1',
        abre_seg_sab: '09:00',
        fecha_seg_sab: '18:00',
        abre_sab: '09:00',
        fecha_sab: '14:00',
        abre_dom_fer: '',
        fecha_dom_fer: '',
        descricao_jornada:
          'Rua seg-sex 09:00-18:00, sáb 09:00-14:00 (Folga domingos/feriados, exceto Natal)',
      },
    }

    for (const loja of todasLojas) {
      const cod = loja.getString('codigo')
      const cfg = configsPadraoPorCodigo[cod]
      if (cfg) {
        try {
          const rec = new Record(pontoLojaHorariosCol)
          rec.set('loja_id', loja.id)
          rec.set('escala_tipo', cfg.escala_tipo)
          rec.set('abre_seg_sab', cfg.abre_seg_sab || '')
          rec.set('fecha_seg_sab', cfg.fecha_seg_sab || '')
          rec.set('abre_dom_fer', cfg.abre_dom_fer || '')
          rec.set('fecha_dom_fer', cfg.fecha_dom_fer || '')
          rec.set('abre_sab', cfg.abre_sab || '')
          rec.set('fecha_sab', cfg.fecha_sab || '')
          rec.set('abre_sex_sab', cfg.abre_sex_sab || '')
          rec.set('fecha_sex_sab', cfg.fecha_sex_sab || '')
          rec.set('descricao_jornada', cfg.descricao_jornada || '')
          app.save(rec)
        } catch (e) {
          console.warn('Erro ao popular horario padrao da loja ' + cod, e)
        }
      }
    }
  },
  (app) => {
    const collections = [
      'ponto_lancamentos_diarios',
      'ponto_folhas',
      'ponto_campanhas',
      'ponto_loja_horarios',
    ]
    for (const name of collections) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
