/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0252 — REVERTE os seeds ERRADOS de fechamento de Finados nas
 * shoppings criados pela migração 0248.
 *
 * Regra definitiva do usuário (vale para sempre): lojas de SHOPPING fecham
 * SOMENTE em 25/12 e 01/01 — todo outro feriado abrem normalmente. Um
 * fechamento excepcional de shopping só vale com campanha tipo 'fechamento'
 * cadastrada explicitamente para aquela loja/data.
 *
 * Apaga em ponto_campanhas os registros tipo 'fechamento' de 02/11/2026
 * (Finados) — idempotente: sem registros, nada faz.
 */
migrate(
  (app) => {
    var excluir = []
    try {
      excluir = app.findRecordsByFilter(
        'ponto_campanhas',
        "tipo = 'fechamento' && data >= {:ini} && data < {:fim}",
        '',
        0,
        0,
        { ini: '2026-11-02 00:00:00.000Z', fim: '2026-11-03 00:00:00.000Z' },
      )
    } catch (e) {
      console.log('[0252] erro ao buscar seeds Finados: ' + e)
      excluir = []
    }

    var apagados = 0
    for (var i = 0; i < excluir.length; i++) {
      var nome = String(excluir[i].get('nome_campanha') || '')
      // Segurança: só apaga o seed da migração 0248 (nome 'Finados').
      if (nome !== 'Finados') continue
      app.delete(excluir[i])
      apagados++
    }
    console.log('[0252] seeds de fechamento Finados 02/11/2026 apagados: ' + apagados)
  },
  (app) => {
    // Reversão: nada — os seeds eram errados e não devem voltar.
  },
)
