/// <reference path="../pb_data/types.d.ts" />
// 0299 — Backfill idempotente: grava qtd_parcelas/periodicidade no cabeçalho
// (despesas_lancamentos) a partir das parcelas REAIS em despesas_parcelas,
// para todo lançamento que tem parcelas mas ficou com cabeçalho zerado
// (qtd_parcelas <= 1 ou periodicidade vazia) — caso NF 453359 / Shoulder L03.
migrate(
  (app) => {
    const lancamentos = app.findRecordsByFilter('despesas_lancamentos', 'id != ""', '', 0, 0)

    // Índice das parcelas por lançamento: total de parcelas e periodicidade derivada
    const mapa = new Map()
    const parcelas = app.findRecordsByFilter(
      'despesas_parcelas',
      'id != ""',
      'numero_parcela',
      0,
      0,
    )
    for (const p of parcelas) {
      const lancId = p.get('lancamento_id') + ''
      if (!lancId) continue
      let entry = mapa.get(lancId)
      if (!entry) {
        entry = { total: 0, maxNum: 0, totalDeclarado: 0 }
        mapa.set(lancId, entry)
      }
      entry.total += 1
      const num = p.getInt('numero_parcela') || 0
      if (num > entry.maxNum) entry.maxNum = num
      const tot = p.getInt('total_parcelas') || 0
      if (tot > entry.totalDeclarado) entry.totalDeclarado = tot
    }

    let corrigidos = 0
    for (const lanc of lancamentos) {
      const entry = mapa.get(lanc.id + '')
      if (!entry) continue

      // Número de parcelas real: máximo entre total gravado por parcela e contagem
      const qtdReal = Math.max(entry.totalDeclarado, entry.total, entry.maxNum) || 1
      if (qtdReal <= 1) continue // à vista: nada a fazer

      const qtdAtual = lanc.getInt('qtd_parcelas') || 0
      const perAtual = (lanc.get('periodicidade') + '').trim()
      if (qtdAtual === qtdReal && perAtual !== '') continue // já correto (idempotente)

      // Deriva periodicidade a partir do espaçamento das datas de vencimento
      let periodicidade = perAtual
      if (periodicidade === '') {
        const datas = parcelas
          .filter((p) => p.get('lancamento_id') + '' === lanc.id + '')
          .map((p) => (p.get('data_vencimento') + '').slice(0, 10))
          .sort()
        periodicidade = 'mensal'
        if (datas.length >= 2) {
          const dias = diasCorridos(datas[0], datas[datas.length - 1])
          const medio = dias / (datas.length - 1)
          if (medio <= 9) periodicidade = 'semanal'
          else if (medio <= 17) periodicidade = 'quinzenal'
          else if (medio > 45) periodicidade = 'personalizado_dias'
        }
      }

      lanc.set('qtd_parcelas', qtdReal)
      lanc.set('periodicidade', periodicidade)
      app.save(lanc)
      corrigidos += 1
      console.log(
        '[0299] cabeçalho corrigido: ' +
          lanc.id +
          ' qtd_parcelas=' +
          qtdReal +
          ' periodicidade=' +
          periodicidade,
      )
    }
    console.log('[0299] backfill concluído: ' + corrigidos + ' lançamento(s) corrigido(s)')
  },
  (app) => {
    // Rollback: não destrói dados — apenas zera o que a migração gravou é incorreto
    // (o backfill é derivado das parcelas reais); rollback vazio e seguro.
  },
)

function diasCorridos(a, b) {
  const da = new Date(a + 'T00:00:00Z')
  const dbb = new Date(b + 'T00:00:00Z')
  return Math.round((dbb - da) / 86400000)
}
