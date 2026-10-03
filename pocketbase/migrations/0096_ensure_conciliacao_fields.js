migrate(
  (app) => {
    try {
      // 1. Limpa registros anteriores se houver (apenas registros de teste)
      try {
        app.db().newQuery('DELETE FROM conciliacao_lancamentos').execute()
      } catch (_) {}

      const col = app.findCollectionByNameOrId('conciliacao_lancamentos')
      const lojasCol = app.findCollectionByNameOrId('lojas')

      // Remove indexes antigos se existiam sem coluna real
      try {
        col.removeIndex('idx_conc_lanc_chave')
      } catch (_) {}
      try {
        col.removeIndex('idx_conc_lanc_loja_data')
      } catch (_) {}

      // Adicionar os campos caso não existam
      if (!col.fields.getByName('loja_id')) {
        col.fields.add(
          new RelationField({
            name: 'loja_id',
            collectionId: lojasCol.id,
            required: true,
            maxSelect: 1,
          }),
        )
      }
      if (!col.fields.getByName('data')) {
        col.fields.add(new DateField({ name: 'data', required: true }))
      }
      if (!col.fields.getByName('chave_dedup')) {
        col.fields.add(new TextField({ name: 'chave_dedup' }))
      }
      if (!col.fields.getByName('valores')) {
        col.fields.add(new JSONField({ name: 'valores' }))
      }
      if (!col.fields.getByName('taxas_operadoras')) {
        col.fields.add(new JSONField({ name: 'taxas_operadoras' }))
      }
      if (!col.fields.getByName('ultima_fonte_importada')) {
        col.fields.add(new TextField({ name: 'ultima_fonte_importada' }))
      }
      if (!col.fields.getByName('observacoes')) {
        col.fields.add(new TextField({ name: 'observacoes' }))
      }
      if (!col.fields.getByName('atualizado_por_id')) {
        col.fields.add(
          new RelationField({
            name: 'atualizado_por_id',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          }),
        )
      }
      if (!col.fields.getByName('created')) {
        col.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
      }
      if (!col.fields.getByName('updated')) {
        col.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
      }

      // Salva os campos primeiro para o SQLite criar as colunas físicas
      app.save(col)

      // Agora adiciona os índices com segurança
      try {
        col.addIndex('idx_conc_lanc_chave', true, 'chave_dedup', '')
        col.addIndex('idx_conc_lanc_loja_data', false, 'loja_id, data', '')
        app.save(col)
      } catch (eIdx) {
        console.log('Aviso ao criar índices em conciliacao_lancamentos:', eIdx)
      }

      // Salva log para confirmação
      let p = null
      try {
        p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_CONC_FIELDS')
      } catch (_) {}
      if (p) {
        const nomes = []
        col.fields.forEach((f) => nomes.push(f.name))
        p.set('valor', JSON.stringify(nomes))
        app.save(p)
      }
    } catch (e) {
      console.log('Erro ao garantir campos de conciliacao_lancamentos:', e)
      throw e
    }
  },
  (app) => {},
)
