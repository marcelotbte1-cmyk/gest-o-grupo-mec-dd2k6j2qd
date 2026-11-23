/// <reference path="../pb_data/types.d.ts" />
// 0248 — Exceções de operação por data em ponto_campanhas.
// Adiciona campo "tipo" (abertura | fechamento). Registros existentes viram "abertura"
// (comportamento atual: campanha abre a loja em domingo/feriado). Idempotente.

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_campanhas')

    let field = null
    try {
      field = col.fields.getByName('tipo')
    } catch (_) {
      field = null
    }
    if (!field) {
      col.fields.add(
        new SelectField({
          name: 'tipo',
          type: 'select',
          values: ['abertura', 'fechamento'],
          maxSelect: 1,
        }),
      )
      app.save(col)
    }

    // Backfill: registros existentes = abertura (comportamento anterior).
    const registros = app.findRecordsByFilter(
      'ponto_campanhas',
      "tipo = '' || tipo = null",
      '',
      0,
      0,
    )
    for (const r of registros) {
      r.set('tipo', 'abertura')
      app.save(r)
    }

    // Seed idempotente: fechamento excepcional das lojas de Shopping em 02/11/2026 (Finados).
    const shoppings = app.findRecordsByFilter('lojas', "local_tipo = 'Loja de Shopping'", '', 0, 0)
    let criados = 0
    for (const loja of shoppings) {
      const existe = app.findRecordsByFilter(
        'ponto_campanhas',
        'loja_id = {:lojaId} && data >= {:ini} && data < {:fim}',
        '',
        1,
        0,
        { lojaId: loja.id, ini: '2026-11-02 00:00:00.000Z', fim: '2026-11-03 00:00:00.000Z' },
      )
      if (existe.length > 0) continue
      const rec = new Record(app.findCollectionByNameOrId('ponto_campanhas'))
      rec.set('loja_id', loja.id)
      rec.set('ano', 2026)
      rec.set('data', '2026-11-02 00:00:00.000Z')
      rec.set('nome_campanha', 'Finados')
      rec.set('tipo', 'fechamento')
      rec.set('observacoes', 'Loja NÃO abre neste dia (feriado de Finados)')
      app.save(rec)
      criados++
    }
    console.log('[0248] ponto_campanhas tipo ok; fechamentos Finados criados: ' + criados)
  },
  (app) => {
    // down: remove apenas os seeds de fechamento Finados criados; mantém o campo tipo.
    const seeds = app.findRecordsByFilter(
      'ponto_campanhas',
      "tipo = 'fechamento' && nome_campanha = 'Finados' && data >= {:ini} && data < {:fim}",
      '',
      0,
      0,
      { ini: '2026-11-02 00:00:00.000Z', fim: '2026-11-03 00:00:00.000Z' },
    )
    for (const r of seeds) {
      app.delete(r)
    }
  },
)
