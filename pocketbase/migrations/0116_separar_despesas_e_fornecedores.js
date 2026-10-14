migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('despesas_lancamentos')

      // 1. Tornar grupo_id e descricao_id opcionais (required = false)
      // pois lançamentos de Fornecedor (CMV) não utilizam grupo e descrição de despesas.
      const grupoField = col.fields.getByName('grupo_id')
      if (grupoField) {
        grupoField.required = false
      }

      const descField = col.fields.getByName('descricao_id')
      if (descField) {
        descField.required = false
      }

      // 2. Adicionar campo 'tipo' (select 'despesa' | 'fornecedor')
      if (!col.fields.getByName('tipo')) {
        col.fields.add(
          new SelectField({
            name: 'tipo',
            required: false,
            values: ['despesa', 'fornecedor'],
            maxSelect: 1,
          }),
        )
      }

      // 3. Adicionar índice para busca rápida por tipo e competência/loja
      col.addIndex('idx_desp_lanc_tipo', false, 'tipo', '')
      col.addIndex('idx_desp_lanc_tipo_comp', false, 'tipo, competencia', '')

      app.save(col)

      // 4. Preencher lançamentos legados existentes que não tenham tipo
      // Se tiver fornecedor_id e não tiver grupo_id -> 'fornecedor', caso contrário 'despesa'
      app
        .db()
        .newQuery(`
          UPDATE despesas_lancamentos
          SET tipo = CASE
            WHEN tipo IS NOT NULL AND tipo != '' THEN tipo
            WHEN (fornecedor_id IS NOT NULL AND fornecedor_id != '') AND (grupo_id IS NULL OR grupo_id = '') THEN 'fornecedor'
            ELSE 'despesa'
          END
        `)
        .execute()
    } catch (e) {
      console.log('Erro na migration 0116_separar_despesas_e_fornecedores:', e)
      throw e
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('despesas_lancamentos')
      if (col.fields.getByName('tipo')) {
        col.removeIndex('idx_desp_lanc_tipo')
        col.removeIndex('idx_desp_lanc_tipo_comp')
        col.fields.removeByName('tipo')
      }
      app.save(col)
    } catch (_) {}
  },
)
