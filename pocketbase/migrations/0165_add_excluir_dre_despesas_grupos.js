/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Adicionar campo 'excluir_dre' (bool) em despesas_grupos
    try {
      const col = app.findCollectionByNameOrId('despesas_grupos')
      if (col) {
        const existingField = col.fields.getByName('excluir_dre')
        if (!existingField) {
          col.fields.add(
            new BoolField({
              name: 'excluir_dre',
              required: false,
            }),
          )
          app.save(col)
        }
      }
    } catch (err) {
      console.log('[migration 0165] Erro ao adicionar campo excluir_dre em despesas_grupos:', err)
    }

    // 2. Marcar grupo de sócios ("Despesas de Sócios" ou variantes) com excluir_dre = true
    try {
      const grupos = app.findRecordsByFilter(
        'despesas_grupos',
        'ativo = true || ativo = false',
        'id',
        500,
        0,
      )
      for (let i = 0; i < grupos.length; i++) {
        const g = grupos[i]
        const nome = (g.getString('nome') || '').toLowerCase().trim()
        const ehGrupoSocios =
          nome.includes('sócio') ||
          nome.includes('socio') ||
          nome.includes('despesas de sócio') ||
          nome.includes('despesas de socio')
        if (ehGrupoSocios) {
          try {
            g.set('excluir_dre', true)
            app.save(g)
          } catch (e) {
            console.log(`[migration 0165] Erro ao atualizar grupo ${g.id}:`, e)
          }
        }
      }
    } catch (eGrupos) {
      console.log('[migration 0165] Erro ao localizar grupos para backfill excluir_dre:', eGrupos)
    }
  },
  (app) => {
    // down migration
    try {
      const col = app.findCollectionByNameOrId('despesas_grupos')
      if (!col) return
      col.fields.removeByName('excluir_dre')
      app.save(col)
    } catch (e) {
      /* ignore */
    }
  },
)
