/// <reference path="../pb_data/types.d.ts" />
// ESCALA 5x2 POR LOJA (vigência 14/12/2026) — Fase 1 da folha de ponto.
//
// 1) lojas.escala_5x2 (bool, opcional): quando TRUE a loja usa a escala 5x2
//    (42h/semana, 8h24/dia, semana contada de SEGUNDA a DOMINGO, 2 folgas na
//    semana seg–dom, máximo 5 dias diretos, jornada 6h passa a 07:12 com
//    almoço 1h–2h, prazo de ajuste de folha até 7 dias corridos). FALSE/vazio =
//    escala 6x1 atual (nenhuma mudança de comportamento). 12/36 não nesta fase.
// 2) colaboradores.sexo (select opcional: Masculino/Feminino/Outro): necessário
//    para a validação "mulheres domingo sim, domingo não" da 5x2.
//
// Idempotente: sem reprocessamento de folhas existentes; nenhum dado é tocado.

migrate(
  (app) => {
    const lojas = app.findCollectionByNameOrId('lojas')
    if (!lojas.fields.getByName('escala_5x2')) {
      lojas.fields.add(
        new Field({
          type: 'bool',
          name: 'escala_5x2',
          // sem default TRUE: loja existente continua 6x1 até escolher mudar
        }),
      )
      app.save(lojas)
    }

    const colabs = app.findCollectionByNameOrId('colaboradores')
    if (!colabs.fields.getByName('sexo')) {
      colabs.fields.add(
        new Field({
          type: 'select',
          name: 'sexo',
          values: ['Masculino', 'Feminino', 'Outro'],
          maxSelect: 1,
        }),
      )
      app.save(colabs)
    }
  },
  (app) => {
    // rollback: remove os campos adicionados
    try {
      const lojas = app.findCollectionByNameOrId('lojas')
      const f = lojas.fields.getByName('escala_5x2')
      if (f) {
        lojas.fields.removeByName('escala_5x2')
        app.save(lojas)
      }
    } catch (_) {}
    try {
      const colabs = app.findCollectionByNameOrId('colaboradores')
      const f2 = colabs.fields.getByName('sexo')
      if (f2) {
        colabs.fields.removeByName('sexo')
        app.save(colabs)
      }
    } catch (_) {}
  },
)
