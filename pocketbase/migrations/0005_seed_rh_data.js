migrate(
  (app) => {
    const cargosCol = app.findCollectionByNameOrId('cargos')
    const paramsCol = app.findCollectionByNameOrId('parametros_rh')
    const colabCol = app.findCollectionByNameOrId('colaboradores')
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Cargos padrão do Grupo MeC
    const cargosPadrao = [
      'Gerente de Loja',
      'Subgerente',
      'Vendedor(a)',
      'Operador(a) de Caixa',
      'Atendente de Loja',
      'Auxiliar de Loja',
      'Estoquista',
      'Líder de Equipe',
      'Cafeteria / Atendente Pingo Doce',
      'Auxiliar Administrativo',
    ]

    for (const nomeCargo of cargosPadrao) {
      try {
        app.findFirstRecordByData('cargos', 'nome', nomeCargo)
      } catch (_) {
        const rec = new Record(cargosCol)
        rec.set('nome', nomeCargo)
        rec.set('ativo', true)
        app.save(rec)
      }
    }

    // 2. Parâmetros RH editáveis
    const parametrosIniciais = [
      {
        chave: 'ferias_meses_aquisitivo',
        valor: '12',
        descricao: 'Período aquisitivo de férias em meses',
      },
      {
        chave: 'ferias_meses_concessao',
        valor: '12',
        descricao: 'Período concessivo limite de férias em meses',
      },
      {
        chave: 'ferias_dias_padrao',
        valor: '30',
        descricao: 'Quantidade padrão de dias de férias por período',
      },
      {
        chave: 'ferias_alerta_dias_limite',
        valor: '60',
        descricao: 'Dias de antecedência para alertar período concessivo a vencer',
      },
      {
        chave: 'folga_credito_padrao_domingo',
        valor: '1',
        descricao: 'Quantidade padrão de folgas creditadas por trabalho em domingo/feriado',
      },
    ]

    for (const p of parametrosIniciais) {
      try {
        app.findFirstRecordByData('parametros_rh', 'chave', p.chave)
      } catch (_) {
        const r = new Record(paramsCol)
        r.set('chave', p.chave)
        r.set('valor', p.valor)
        r.set('descricao', p.descricao)
        app.save(r)
      }
    }
  },
  (app) => {
    // Reversão
  },
)
