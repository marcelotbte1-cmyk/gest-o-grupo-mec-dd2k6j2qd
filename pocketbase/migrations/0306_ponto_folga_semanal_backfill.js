/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0306 — Dias de folga gravados como 'trabalho' viram 'folga_semanal'.
 *
 * Contexto: domingos de loja de rua sem campanha (e demais dias de folga semanal)
 * ficaram gravados com tipo_dia='trabalho' e eh_folga=true, sem batidas — o motor
 * da folha de ponto já gera 'folga_semanal' (correção no código), aqui é o backfill.
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * Varre as folhas em 'Em preenchimento' e 'Conferência' (Fechada/Assinada/
 * Arquivada NUNCA são tocadas) e converte todo lançamento que
 * (a) tipo_dia = 'trabalho', (b) eh_folga = true, (c) entrada E saida vazias
 * → tipo_dia = 'folga_semanal'.
 * Dias com qualquer batida (entrada ou saida preenchida) NÃO são tocados.
 * Saldos, banco de horas e demais campos permanecem intocados (a folha recalcula
 * ao vivo pelos lançamentos).
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava — sempre campo a campo com
 * set('campo', valor); sem transação.
 */
migrate(
  (app) => {
    const STATUS = ['Em preenchimento', 'Conferência']
    let convertidos = 0

    for (let s = 0; s < STATUS.length; s++) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          "status = '" + STATUS[s] + "'",
          'created',
          500,
          0,
        )
      } catch (e) {
        console.log('[0306] Falha ao buscar folhas "' + STATUS[s] + '": ' + e)
        continue
      }

      for (let f = 0; f < folhas.length; f++) {
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            "folha_id = '" +
              folhas[f].id +
              "' && tipo_dia = 'trabalho' && eh_folga = true && entrada = '' && saida = ''",
            'dia_ordem',
            200,
            0,
          )
        } catch (e) {
          console.log('[0306] Falha ao buscar lancamentos da folha ' + folhas[f].id + ': ' + e)
          continue
        }

        for (let i = 0; i < lancs.length; i++) {
          const lanc = lancs[i]
          // Proteção extra: qualquer batida em qualquer campo de horário impede a conversão
          const temBatida =
            String(lanc.getString('entrada') || '').trim() !== '' ||
            String(lanc.getString('saida') || '').trim() !== '' ||
            String(lanc.getString('intervalo1_saida') || '').trim() !== '' ||
            String(lanc.getString('intervalo1_retorno') || '').trim() !== '' ||
            String(lanc.getString('intervalo2_saida') || '').trim() !== '' ||
            String(lanc.getString('intervalo2_retorno') || '').trim() !== ''
          if (temBatida) continue

          lanc.set('tipo_dia', 'folga_semanal')
          try {
            app.save(lanc)
            convertidos++
          } catch (e) {
            console.log('[0306] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          }
        }
      }
    }
    console.log('[0306] Lancamentos convertidos para folga_semanal: ' + convertidos)
  },
  (app) => {
    // down: irreversível por design (não há como distinguir os originais) — no-op
  },
)
