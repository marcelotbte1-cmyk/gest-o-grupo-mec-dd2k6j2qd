/// <reference path="../types.d.ts" />

// Limpeza idempotente de vínculos holerite → colaborador cuja chave
// (nome_holerite) é razão social/CNPJ (bug do layout CACAUS: o parser lia a
// linha da empresa como nome do funcionário). Vínculo de empresa casaria toda
// importação futura com um colaborador errado. No-op seguro quando nada casar.
migrate(
  (app) => {
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('salarios_holerite_vinculos')
    } catch (e) {
      collection = null
    }
    if (!collection) return

    const chavesEmpresa =
      /(\b(ltda|ltda\.|me|mei|eireli|s\.a\.|s\/a|epp)\b\.?)|(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})|(\d{14})/i
    const registros = app.findRecordsByFilter(
      'salarios_holerite_vinculos',
      "nome_holerite ~ 'LTDA' || nome_holerite ~ ' LTDA' || nome_holerite ~ 'CNPJ' || nome_holerite ~ ' ME' || nome_holerite ~ 'MEI' || nome_holerite ~ 'EIRELI' || nome_holerite ~ 'COMERCIO' || nome_holerite ~ 'COMÉRCIO' || nome_holerite ~ 'ALIMENT' || nome_holerite ~ 'INDUSTRIA' || nome_holerite ~ 'INDÚSTRIA' || nome_holerite ~ 'S.A' || nome_holerite ~ 'S/A'",
      '',
      0,
      0,
    )
    for (const rec of registros) {
      const chave = String(rec.get('nome_holerite') || '')
      if (!chavesEmpresa.test(chave)) continue
      app.delete(rec)
    }
  },
  (app) => {
    // Down: nada a restaurar — os registros eram resíduo de bug.
  },
)
