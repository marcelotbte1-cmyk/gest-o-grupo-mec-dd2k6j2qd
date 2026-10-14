migrate(
  (app) => {
    // 1. Limpar os registros incorretos/embaralhados de despesas_descricoes
    // Registros incorretos importados da linha errada onde descricao_padronizada continha códigos/números
    // ou cabeçalhos ("COD.", "100", "200", etc.)
    try {
      app
        .db()
        .newQuery(`
        DELETE FROM despesas_descricoes
        WHERE descricao_padronizada = 'COD.'
           OR descricao_padronizada GLOB '[0-9]*'
           OR descricao_padronizada = 'xxxx'
      `)
        .execute()
    } catch (e) {
      console.log('Aviso ao limpar despesas_descricoes incorretas:', e)
    }

    // Remover qualquer grupo falso que tenha vindo como "GRUPO DE DESPESAS"
    try {
      app
        .db()
        .newQuery(`
        DELETE FROM despesas_grupos
        WHERE UPPER(nome) = 'GRUPO DE DESPESAS'
      `)
        .execute()
    } catch (e) {
      console.log('Aviso ao limpar grupos espúrios:', e)
    }

    // 2. Adicionar campo 'data' (tipo date) na coleção despesas_lancamentos se não existir
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      if (!lancCol.fields.getByName('data')) {
        lancCol.fields.add(
          new DateField({
            name: 'data',
            required: false,
          }),
        )
        lancCol.addIndex('idx_desp_lanc_data', false, 'data', '')
        lancCol.addIndex('idx_desp_lanc_loja_data', false, 'loja_id, data', '')
        app.save(lancCol)
      }
    } catch (e) {
      console.log('Aviso ao adicionar campo data em despesas_lancamentos:', e)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      if (lancCol.fields.getByName('data')) {
        lancCol.fields.removeByName('data')
        lancCol.removeIndex('idx_desp_lanc_data')
        lancCol.removeIndex('idx_desp_lanc_loja_data')
        app.save(lancCol)
      }
    } catch (_) {}
  },
)
