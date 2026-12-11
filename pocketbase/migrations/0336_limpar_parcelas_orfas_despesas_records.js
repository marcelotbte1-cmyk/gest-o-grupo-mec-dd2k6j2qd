/// <reference path="../../pb_migrations_types.d.ts" />
/**
 * 0336 — LIMPEZA DE DESPESAS_PARCELAS ÓRFÃS VIA API DE RECORDS
 *
 * A 0334 foi registrada como aplicada sem que seus deletes surtissem efeito
 * (erro "exemploApagadas is not defined" no relatório) e a 0335, reaproveitando
 * SQL cru, também não alterou as linhas. Esta migração repete a limpeza usando a
 * API de records do PocketBase (findRecordsByFilter + delete), que é o caminho
 * nativo do app e registra o resultado no console. Idempotente: numa base já
 * limpa não apaga nada.
 *
 * Caso concreto: parcelas 2nwbytxsoye61xp e gube3cwbhw26ikv (R$ 514,99 pagas em
 * 01/07/2026) inflavam a Grade Dia a Dia de jul/26 da L02 — duplicidade suja com
 * autorização explícita do usuário para apagar.
 */
migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('despesas_parcelas')

    // 1. Varredura genérica: parcelas cujo lancamento_id não existe mais
    let qtdOrfas = 0
    let totalOrfas = 0
    try {
      const orfas = app.findRecordsByFilter(colecao.id, "lancamento_id != ''", '-created', 5000, 0)
      const idsLancamentos = {}
      try {
        const lanc = app.findRecordsByFilter(
          app.findCollectionByNameOrId('despesas_lancamentos').id,
          "id != ''",
          '-created',
          100000,
          0,
        )
        for (let i = 0; i < lanc.length; i++) idsLancamentos[lanc[i].id] = true
      } catch (e) {
        console.warn('[0336] erro ao listar lançamentos: ' + e)
      }
      for (let i = 0; i < orfas.length; i++) {
        const p = orfas[i]
        const pai = p.getString('lancamento_id')
        if (pai === '' || idsLancamentos[pai]) continue
        qtdOrfas++
        totalOrfas += p.getFloat('valor')
        app.delete(p)
      }
    } catch (e) {
      console.warn('[0336] erro na varredura de órfãs: ' + e)
    }

    // 2. Caso concreto: duplicidade suja autorizada explicitamente pelo usuário
    let qtdCasoReal = 0
    let totalCasoReal = 0
    const idsCasoReal = ['2nwbytxsoye61xp', 'gube3cwbhw26ikv']
    for (let i = 0; i < idsCasoReal.length; i++) {
      try {
        const alvo = app.findRecordById(colecao.id, idsCasoReal[i])
        qtdCasoReal++
        totalCasoReal += alvo.getFloat('valor')
        app.delete(alvo)
      } catch (e) {
        // Já apagada em execução anterior — idempotência.
      }
    }

    console.log(
      '[0336] despesas_parcelas órfãs apagadas: ' +
        qtdOrfas +
        ' | valor total: R$ ' +
        totalOrfas.toFixed(2) +
        ' | caso real (duplicidade suja): ' +
        qtdCasoReal +
        ' apagadas | R$ ' +
        totalCasoReal.toFixed(2),
    )
  },
  (app) => {
    // Down: irreversível (parcelas órfãs não têm pai para voltar); nada a fazer.
  },
)
