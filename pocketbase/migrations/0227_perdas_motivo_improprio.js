/// <reference path="../pb_data/types.d.ts" />
// 0227 — renomeia motivo de perda 'Avaria / quebra' para 'Impróprio'.
// Idempotente: só atualiza registros de perdas_registros que ainda tenham o motivo antigo.
migrate(
  (app) => {
    try {
      const registros = app.findRecordsByFilter(
        'perdas_registros',
        'motivo = "Avaria / quebra"',
        'created',
        10000,
        0,
      )
      for (let i = 0; i < registros.length; i++) {
        const r = registros[i]
        r.set('motivo', 'Impróprio')
        try {
          app.save(r)
        } catch (e) {
          console.log('Erro ao renomear motivo de perda:', e)
        }
      }
    } catch (e) {
      console.log('Erro ao processar perdas_registros:', e)
    }
  },
  (app) => {
    // down: restaura registros renomeados nesta execução (best effort) — noop seguro
  },
)
