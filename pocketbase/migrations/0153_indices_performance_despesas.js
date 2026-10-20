migrate(
  (app) => {
    // Índices para otimização de consultas em despesas_lancamentos e despesas_parcelas
    // Consultas lentas relatadas:
    // - despesas_lancamentos: loja + tipo + competencia + created
    // - despesas_parcelas: status + data_vencimento (+ loja)

    const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
    if (lancCol) {
      // idx_desp_lanc_loja_tipo_comp_created
      lancCol.addIndex(
        'idx_desp_lanc_loja_tipo_comp_created',
        false,
        'loja_id, tipo, competencia, created',
        '',
      )
      lancCol.addIndex('idx_desp_lanc_tipo_comp_created', false, 'tipo, competencia, created', '')
      app.save(lancCol)
    }

    const parcCol = app.findCollectionByNameOrId('despesas_parcelas')
    if (parcCol) {
      // idx_desp_parc_status_venc
      parcCol.addIndex('idx_desp_parc_status_venc', false, 'status, data_vencimento', '')
      parcCol.addIndex(
        'idx_desp_parc_loja_status_venc',
        false,
        'loja_id, status, data_vencimento',
        '',
      )
      app.save(parcCol)
    }
  },
  (app) => {
    const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
    if (lancCol) {
      try {
        lancCol.removeIndex('idx_desp_lanc_loja_tipo_comp_created')
        lancCol.removeIndex('idx_desp_lanc_tipo_comp_created')
        app.save(lancCol)
      } catch (e) {
        console.log('Aviso ao remover índices de despesas_lancamentos:', e)
      }
    }

    const parcCol = app.findCollectionByNameOrId('despesas_parcelas')
    if (parcCol) {
      try {
        parcCol.removeIndex('idx_desp_parc_status_venc')
        parcCol.removeIndex('idx_desp_parc_loja_status_venc')
        app.save(parcCol)
      } catch (e) {
        console.log('Aviso ao remover índices de despesas_parcelas:', e)
      }
    }
  },
)
