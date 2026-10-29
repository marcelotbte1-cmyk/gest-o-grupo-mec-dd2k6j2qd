/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    // 1. Adicionar campo booleano cargo_confianca na coleção colaboradores
    let exists = false
    try {
      col.fields.getByName('cargo_confianca')
      exists = true
    } catch (_) {
      exists = false
    }

    if (!exists) {
      col.fields.add(
        new BoolField({
          name: 'cargo_confianca',
          required: false,
        }),
      )
      app.save(col)
    }

    // 2. Mapear cargos cujo nome contenha 'gerente' (inclui Subgerente) ou lideranças
    const mapaCargosConfianca = {}
    try {
      const cargos = app.findRecordsByFilter('cargos', '1=1', '', 500, 0)
      for (let i = 0; i < cargos.length; i++) {
        const c = cargos[i]
        const nomeLower = (c.getString('nome') || '').toLowerCase().trim()
        if (nomeLower.includes('gerente')) {
          mapaCargosConfianca[c.id] = true
        }
      }
    } catch (errCargos) {
      console.log('[MIGRATION 0180] Erro ao carregar cargos:', errCargos)
    }

    // 3. Backfill idempotente dos colaboradores existentes
    try {
      const colabs = app.findRecordsByFilter('colaboradores', '1=1', '', 2000, 0)
      for (let i = 0; i < colabs.length; i++) {
        const colab = colabs[i]
        const cargoId = colab.getString('cargo_id')
        const ehGerente = Boolean(cargoId && mapaCargosConfianca[cargoId])

        // Se for gerente -> cargo_confianca = true
        // Para os demais -> false
        const valorEsperado = ehGerente

        // Atualiza somente se não estiver definido ou se for gerente e estiver falso
        const valorAtual = colab.getBool('cargo_confianca')
        if (valorAtual !== valorEsperado) {
          colab.set('cargo_confianca', valorEsperado)
          app.save(colab)
        }
      }
      console.log('[MIGRATION 0180] Backfill de cargo_confianca concluído com sucesso.')
    } catch (errColabs) {
      console.log('[MIGRATION 0180] Erro no backfill de colaboradores:', errColabs)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return
    try {
      col.fields.removeByName('cargo_confianca')
      app.save(col)
    } catch (_) {}
  },
)
