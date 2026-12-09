/// <reference path="../types.d.ts" />

// Migração 0314 — Salários: funde linhas DUPLICADAS do mesmo colaborador no
// mesmo mes_pagto em salarios_mensal (caso real 2026-12: reimportação de
// holerites criou segunda linha — uma com valores do holerite e outra
// despesa_lancada=true zerada).
// Regra: a linha que SOBRE é a com despesa_lancada=true (a despesa aponta pra
// ela); a linha zerada sem despesa lançada é que cede, e seus valores são
// copiados para a que fica quando esta está zerada.
// Idempotente: rodar de novo é no-op (não sobra duplicata). Em banco vazio,
// findRecordsByFilter devolve [] e nada acontece.
migrate(
  (app) => {
    let colecao = null
    try {
      colecao = app.findCollectionByNameOrId('salarios_mensal')
    } catch (e) {
      colecao = null
    }
    if (!colecao) return

    const norm = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')

    const camposValor = [
      'salario_liquido',
      'por_fora',
      'comissoes',
      'vales',
      'adiantamento',
      'decimo_terceiro',
      'vale_transporte',
      'cred_pingo',
      'alimentacao',
      'combustivel',
      'pagamento',
    ]

    const somaValores = (rec) => camposValor.reduce((s, c) => s + (rec.getFloat(c) || 0), 0)

    const temValores = (rec) => somaValores(rec) > 0

    // A coleção salarios_mensal não tem autodate created/updated — sem sort.
    const registros = app.findRecordsByFilter('salarios_mensal', '', '', 0, 0)
    const grupos = {}
    for (const r of registros) {
      const chave = norm(r.getString('nome')) + '|' + r.getString('mes_pagto')
      if (!grupos[chave]) grupos[chave] = []
      grupos[chave].push(r)
    }

    let fundidos = 0
    for (const chave in grupos) {
      const grupo = grupos[chave]
      if (grupo.length < 2) continue

      const ordenado = grupo.slice().sort((a, b) => {
        const da = !!a.getBool('despesa_lancada')
        const db = !!b.getBool('despesa_lancada')
        if (da !== db) return da ? -1 : 1
        const va = temValores(a)
        const vb = temValores(b)
        if (va !== vb) return va ? -1 : 1
        return String(b.getString('registro_loja')).localeCompare(
          String(a.getString('registro_loja')),
        )
      })

      const fica = ordenado[0]
      for (let i = 1; i < ordenado.length; i++) {
        const cede = ordenado[i]
        if (!temValores(fica) && !fica.getBool('despesa_lancada')) {
          let mudou = false
          for (const c of camposValor) {
            const v = cede.getFloat(c) || 0
            if (v > 0 && !(fica.getFloat(c) > 0)) {
              fica.set(c, v)
              mudou = true
            }
          }
          if (!fica.getString('registro_loja') && cede.getString('registro_loja')) {
            fica.set('registro_loja', cede.getString('registro_loja'))
            mudou = true
          }
          if (!fica.getString('loja_atuante') && cede.getString('loja_atuante')) {
            fica.set('loja_atuante', cede.getString('loja_atuante'))
            mudou = true
          }
          if (mudou) app.save(fica)
        }
        app.delete(cede)
        fundidos++
      }
    }
    console.log('[0314] salarios_mensal: linhas duplicadas fundidas =', fundidos)
  },
  (app) => {
    // Down: fusão de duplicatas não é reversível — nada a restaurar.
  },
)
