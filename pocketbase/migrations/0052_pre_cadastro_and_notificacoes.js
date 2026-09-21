/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir coleção de notificações se não existir
    try {
      app.findCollectionByNameOrId('notificacoes')
    } catch (_) {
      const notificacoes = new Collection({
        name: 'notificacoes',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'titulo', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          { name: 'perfil_alvo', type: 'text' },
          { name: 'lida', type: 'bool' },
          { name: 'link', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_notificacoes_lida ON notificacoes (lida)',
          'CREATE INDEX idx_notificacoes_created ON notificacoes (created DESC)',
        ],
      })
      app.save(notificacoes)
    }

    // 2. Adicionar campo token_admissao na coleção lojas se não existir
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      let temToken = false
      try {
        lojasCol.fields.getByName('token_admissao')
        temToken = true
      } catch (_) {
        temToken = false
      }

      if (!temToken) {
        lojasCol.fields.add(
          new TextField({
            name: 'token_admissao',
            required: false,
          }),
        )
        app.save(lojasCol)
      }
    } catch (e) {
      console.log('Erro ao atualizar lojas com token_admissao:', e)
    }

    // 3. Gerar tokens padrão para as lojas existentes que não tiverem token
    try {
      const todasLojas = app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 100, 0)
      for (let i = 0; i < todasLojas.length; i++) {
        const loja = todasLojas[i]
        const atual = loja.getString('token_admissao')
        if (!atual) {
          // Token legível e único baseado no código: ex: lj01, lj02 ou id
          const codLimpo = loja
            .getString('codigo')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
          const tokenPadrao = codLimpo ? `${codLimpo}-${loja.id.substring(0, 4)}` : loja.id
          loja.set('token_admissao', tokenPadrao)
          app.save(loja)
        }
      }
    } catch (e) {
      console.log('Erro ao popular tokens das lojas:', e)
    }

    // 4. Garantir que a situação 'Pré-cadastro pendente de aprovação' exista em rh_situacoes_colaborador
    try {
      let situacaoExiste = false
      try {
        app.findFirstRecordByData(
          'rh_situacoes_colaborador',
          'nome',
          'Pré-cadastro pendente de aprovação',
        )
        situacaoExiste = true
      } catch (_) {
        situacaoExiste = false
      }

      if (!situacaoExiste) {
        const sitCol = app.findCollectionByNameOrId('rh_situacoes_colaborador')
        const rec = new Record(sitCol)
        rec.set('nome', 'Pré-cadastro pendente de aprovação')
        rec.set('ativo', true)
        app.save(rec)
      }
    } catch (e) {
      console.log('Erro ao garantir situacao de pre-cadastro:', e)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('notificacoes')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
