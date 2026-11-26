// 0270 — Despesa CMV automática na DRE ao auditar (módulos Pix Fornecedor e
// Fornecedor, L06/L11), mesmo mecanismo do Cartão da Empresa e do Caixinha.
//
// Regra do usuário: PIX Fornecedor e Fornecedor pagam SOMENTE CMV. Ao auditar
// um lançamento, o front gera a despesa na DRE da competência no grupo CMV
// (reutilizando gerarDespesasDoLancamento/salvarLancamentoDespesa) e grava os
// ids gerados em despesas_geradas_ids — idempotente: re-auditar desfaz a
// despesa (preservando parcela Paga) e regenera, sem duplicar.
//
// A migração só adiciona o campo de vínculo em ambas as coleções. Idempotente:
// verifica se o campo já existe antes de gravar.
migrate(
  (app) => {
    const nomes = ['pix_fornecedor', 'fornecedor_valores']
    for (let i = 0; i < nomes.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(nomes[i])
        if (!col.fields.getByName('despesas_geradas_ids')) {
          col.fields.add(new JSONField({ name: 'despesas_geradas_ids', max: 0 }))
          app.save(col)
        }
      } catch (erroCampo) {
        console.warn('0270: falha ao adicionar despesas_geradas_ids em ' + nomes[i], erroCampo)
      }
    }
  },
  (app) => {
    const nomes = ['pix_fornecedor', 'fornecedor_valores']
    for (let i = 0; i < nomes.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(nomes[i])
        if (col) {
          try {
            col.fields.removeByName('despesas_geradas_ids')
            app.save(col)
          } catch (_) {}
        }
      } catch (_) {}
    }
  },
)
