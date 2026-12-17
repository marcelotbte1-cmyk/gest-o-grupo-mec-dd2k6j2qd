/// <reference path="../pb_data/types.d.ts" />
// FASE 2c — PARTE 1/2 (v0.0.986): escolha do destino do FERIADO TRABALHADO.
//
// ponto_lancamentos_diarios.feriado_opcao (select, 1 valor):
// - 'pagar_100' (default): pagar as horas do feriado a 100%;
// - 'folga_extra': compensar com uma FOLGA EXTRA além das 2 folgas semanais.
// Nesta parte o campo é APENAS armazenado/exibido pelo usuário — o motor de
// cálculo (pontoCalculos.ts) NÃO muda; o efeito no cálculo vem na parte 2.

migrate(
  (app) => {
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    if (!lancCol.fields.getByName('feriado_opcao')) {
      lancCol.fields.add(
        new Field({
          type: 'select',
          name: 'feriado_opcao',
          values: ['folga_extra', 'pagar_100'],
          maxSelect: 1,
        }),
      )
      app.save(lancCol)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
      if (lancCol.fields.getByName('feriado_opcao')) {
        lancCol.fields.removeByName('feriado_opcao')
        app.save(lancCol)
      }
    } catch (_) {}
  },
)
