/// <reference path="../pb_data/types.d.ts" />
// POSICIONAMENTO DAS ESCALAS POR LOJA (vigência 14/12/2026) — Fase 2 da folha.
//
// Posiciona lojas.escala_5x2 criado na migração 0500:
// - 'Loja 01' e 'Loja 02' → escala_5x2 = true (escala 5x2);
// - TODAS as demais lojas → escala_5x2 = false EXPLÍCITO (escala 12/36, o
//   padrão do motor para loja sem escala marcada).
//
// Idempotente: grava somente registros cujo valor atual difere do alvo —
// reexecutar nunca reprocessa nem muda nada; em banco vazio é no-op.
// Nenhuma folha é tocada (folhas fechadas nunca reprocessadas).

migrate(
  (app) => {
    let col
    try {
      col = app.findCollectionByNameOrId('lojas')
    } catch (_) {
      return // coleção inexistente — banco vazio/parcial: no-op
    }
    if (!col.fields.getByName('escala_5x2')) {
      return // campo da 0500 ausente (rollback): nada a posicionar
    }

    const alvo5x2 = ['Loja 01', 'Loja 02']
    let registros = []
    try {
      registros = app.findRecordsByFilter(col, '', '-created', 0, 0)
    } catch (_) {
      return
    }

    for (const rec of registros) {
      const codigo = String(rec.getString('codigo') || '').trim()
      const alvo = alvo5x2.indexOf(codigo) >= 0
      if (rec.getBool('escala_5x2') === alvo) continue // já posicionada: idempotente
      rec.set('escala_5x2', alvo)
      app.save(rec)
    }
  },
  (app) => {
    // rollback: volta ao padrão da 0500 (false/vazio = 12/36) — remove apenas o
    // posicionamento explícito TRUE das lojas 01/02; o campo permanece.
    try {
      const col = app.findCollectionByNameOrId('lojas')
      if (!col.fields.getByName('escala_5x2')) return
      const registros = app.findRecordsByFilter(
        col,
        "escala_5x2 = true && (codigo = 'Loja 01' || codigo = 'Loja 02')",
        '-created',
        0,
        0,
      )
      for (const rec of registros) {
        rec.set('escala_5x2', false)
        app.save(rec)
      }
    } catch (_) {}
  },
)
