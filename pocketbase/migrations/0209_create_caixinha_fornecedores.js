// 0209 — CAIXINHA: coleção caixinha_fornecedores (cadastro global de pré-descrições)
// Cria a coleção com auditoria padrão e semeia os 36 valores exatos da lista fixa
// DESCRICOES_CAIXINHA_PADRAO (preservando os textos e a ordem original via campo ordem).
// Cadastro GLOBAL: todas as lojas usam a mesma lista. Leitura para qualquer usuário
// autenticado; escrita (criar/editar/excluir) para Admin/Financeiro/Auxiliar financeiro.
migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('caixinha_fornecedores')
    } catch (e) {
      col = null
    }

    if (!col) {
      col = new Collection({
        name: 'caixinha_fornecedores',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro')",
        updateRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro')",
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro')",
        fields: [
          { name: 'descricao', type: 'text', required: true, min: 2, max: 80 },
          {
            name: 'ativo',
            type: 'bool',
            required: false,
          },
          { name: 'ordem', type: 'number', required: false, onlyInt: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_caixinha_forn_descricao ON caixinha_fornecedores (descricao)',
          'CREATE INDEX idx_caixinha_forn_ativo ON caixinha_fornecedores (ativo)',
        ],
      })
      app.save(col)
    }

    // SEMEIA os 36 valores exatos da lista fixa (idempotente — pula os que já existem)
    const valores = [
      'Água não vendável',
      'Água vendável',
      'Alimentação Funcionário',
      'Aquamix',
      'Bonificação Eventual',
      'Brindes',
      'Cartório',
      'Combustível',
      'Compras São Paulo',
      'Coquetel',
      'Correio',
      'Costureira',
      'Devolução Clientes',
      'Dobra Funcionários',
      'Entrada',
      'Moedas',
      'Estacionamento',
      'Exame Médico Funcionários',
      'Frutas Fondue',
      'Gráfica',
      'Lavanderia',
      'Manutenção Loja',
      'Material de Escritório',
      'Material de Informática',
      'Material de Limpeza',
      'Material Descartável',
      'Transporte',
      'MKT',
      'Pagamento de Fixo',
      'Pagamento de Temporário',
      'Pedágio',
      'Produtos Cafeteria',
      'Uber/99 entregas',
      'Uniformes',
      'Vale Transporte',
      'Viagem SP',
      'VR Domingo / Feriado',
    ]
    const colSeed = app.findCollectionByNameOrId('caixinha_fornecedores')
    for (let i = 0; i < valores.length; i++) {
      const desc = valores[i]
      let existente = null
      try {
        existente = app.findFirstRecordByFilter('caixinha_fornecedores', 'descricao = {:desc}', {
          desc: desc,
        })
      } catch (e) {
        existente = null
      }
      if (existente) continue
      const rec = new Record(colSeed)
      rec.set('descricao', desc)
      rec.set('ativo', true)
      rec.set('ordem', i + 1)
      app.save(rec)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('caixinha_fornecedores')
      app.delete(col)
    } catch (e) {}
  },
)
