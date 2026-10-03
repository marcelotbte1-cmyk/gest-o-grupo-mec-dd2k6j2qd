/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Expandir coleção fechamentos com campos de auditoria explícita
    const fechCol = app.findCollectionByNameOrId('fechamentos')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    if (!fechCol.fields.getByName('auditado')) {
      fechCol.fields.add(new BoolField({ name: 'auditado' }))
    }
    if (!fechCol.fields.getByName('auditado_em')) {
      fechCol.fields.add(new DateField({ name: 'auditado_em' }))
    }
    if (!fechCol.fields.getByName('auditado_por_id')) {
      fechCol.fields.add(
        new RelationField({
          name: 'auditado_por_id',
          collectionId: usersCol.id,
          maxSelect: 1,
        }),
      )
    }
    if (!fechCol.fields.getByName('auditado_por_nome')) {
      fechCol.fields.add(new TextField({ name: 'auditado_por_nome' }))
    }
    if (!fechCol.fields.getByName('valor_final_auditado')) {
      fechCol.fields.add(new NumberField({ name: 'valor_final_auditado' }))
    }

    app.save(fechCol)

    // 2. Expandir coleção caixinha_movimentos com as colunas da planilha oficial
    const caixinhaCol = app.findCollectionByNameOrId('caixinha_movimentos')

    if (!caixinhaCol.fields.getByName('mes_ref')) {
      caixinhaCol.fields.add(new TextField({ name: 'mes_ref' })) // Ex: "fev.-21", "mar.-21"
    }
    if (!caixinhaCol.fields.getByName('data')) {
      caixinhaCol.fields.add(new DateField({ name: 'data' })) // Data do movimento
    }
    if (!caixinhaCol.fields.getByName('credito')) {
      caixinhaCol.fields.add(new NumberField({ name: 'credito' }))
    }
    if (!caixinhaCol.fields.getByName('debito')) {
      caixinhaCol.fields.add(new NumberField({ name: 'debito' }))
    }
    if (!caixinhaCol.fields.getByName('numero_recibo_debito')) {
      caixinhaCol.fields.add(new TextField({ name: 'numero_recibo_debito' }))
    }
    if (!caixinhaCol.fields.getByName('saldo_corrente')) {
      caixinhaCol.fields.add(new NumberField({ name: 'saldo_corrente' }))
    }
    if (!caixinhaCol.fields.getByName('chave_dedup')) {
      caixinhaCol.fields.add(new TextField({ name: 'chave_dedup' }))
    }

    // Permite valores de tipo: Entrada | Saída | Saldo Inicial
    const tipoField = caixinhaCol.fields.getByName('tipo')
    if (tipoField && tipoField.type === 'select') {
      tipoField.values = ['Entrada', 'Saída', 'Saldo Inicial']
    }

    app.save(caixinhaCol)

    // Adiciona índices em caixinha_movimentos para pesquisa e upsert por loja+data+descrição
    try {
      caixinhaCol.addIndex('idx_caixinha_loja_data', false, 'loja_id, data', '')
      caixinhaCol.addIndex('idx_caixinha_chave_dedup', false, 'chave_dedup', '')
      app.save(caixinhaCol)
    } catch (idxErr) {
      console.log('Aviso ao criar índices em caixinha_movimentos:', idxErr)
    }
  },
  (app) => {
    // Reversão
    try {
      const fechCol = app.findCollectionByNameOrId('fechamentos')
      fechCol.fields.removeByName('auditado')
      fechCol.fields.removeByName('auditado_em')
      fechCol.fields.removeByName('auditado_por_id')
      fechCol.fields.removeByName('auditado_por_nome')
      fechCol.fields.removeByName('valor_final_auditado')
      app.save(fechCol)
    } catch (_) {}

    try {
      const caixinhaCol = app.findCollectionByNameOrId('caixinha_movimentos')
      caixinhaCol.fields.removeByName('mes_ref')
      caixinhaCol.fields.removeByName('data')
      caixinhaCol.fields.removeByName('credito')
      caixinhaCol.fields.removeByName('debito')
      caixinhaCol.fields.removeByName('numero_recibo_debito')
      caixinhaCol.fields.removeByName('saldo_corrente')
      caixinhaCol.fields.removeByName('chave_dedup')
      app.save(caixinhaCol)
    } catch (_) {}
  },
)
