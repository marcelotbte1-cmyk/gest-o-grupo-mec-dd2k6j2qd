migrate(
  (app) => {
    // Limpar chaves temporárias criadas durante inspeções
    try {
      const recs = app.findRecordsByFilter('parametros_rh', 'chave ~ "TEMP_"', '', 100, 0)
      for (const r of recs) {
        app.delete(r)
      }
    } catch (e) {
      // ignorar
    }
  },
  (app) => {},
)
