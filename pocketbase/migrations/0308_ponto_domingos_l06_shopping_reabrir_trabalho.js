/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0308 — Reverte, na L06 (shopping, abre domingo), os domingos sem
 * batidas que a 0307 converteu indevidamente para 'folga_semanal'.
 *
 * Contexto: a 0307 tratou L01, L06 e L11 como lojas de rua. A L06 é shopping
 * e trabalha aos domingos; a folha da Claudia Regina ficou travada como folga
 * no domingo 06/12/2026.
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * Para a loja 'Loja 06', nas folhas em aberto ('Em preenchimento', 'Conferência',
 * 'Concluída pelo gerente', 'Conferida', 'Em fechamento RH'), converte para
 * tipo_dia='trabalho' e eh_folga=false todo lançamento de DOMINGO que
 *   (a) está em 'folga_semanal' com eh_folga=true,
 *   (b) NÃO tem nenhuma batida (entrada, saida, intervalos vazios e
 *       horas_trabalhadas_minutos = 0),
 *   (c) foi gravado/alterado a partir de 2026-12-04 (janela da execução da 0307).
 * Não toca em L01 nem L11, nem em dias com batidas, nem em outros tipos de dia.
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava — sempre campo a campo com
 * set('campo', valor); sem transação; findRecordsByFilter devolve array JS
 * (.length e [i], não .length()/.get(i)).
 */
migrate(
  (app) => {
    var STATUS = [
      'Em preenchimento',
      'Conferência',
      'Concluída pelo gerente',
      'Conferida',
      'Em fechamento RH',
    ]

    var lojas = []
    try {
      lojas = app.findRecordsByFilter('lojas', "codigo = 'Loja 06'", '', 1, 0)
    } catch (e) {
      console.log('[0308] Falha ao buscar loja "Loja 06": ' + e)
      return
    }
    if (!lojas.length) {
      console.log('[0308] Loja "Loja 06" não encontrada — nada a fazer')
      return
    }
    var lojaId = lojas[0].id
    var revertidos = 0

    for (var s = 0; s < STATUS.length; s++) {
      var folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          "loja_atuante_id = '" + lojaId + "' && status = '" + STATUS[s] + "'",
          'created',
          500,
          0,
        )
      } catch (e) {
        console.log('[0308] Falha ao buscar folhas ("' + STATUS[s] + '"): ' + e)
        continue
      }

      for (var f = 0; f < folhas.length; f++) {
        var lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            "folha_id = '" +
              folhas[f].id +
              "' && dia_semana = 'DOM' && tipo_dia = 'folga_semanal' && eh_folga = true" +
              " && entrada = '' && saida = '' && updated >= '2026-12-04 00:00:00'",
            'dia_ordem',
            200,
            0,
          )
        } catch (e) {
          console.log('[0308] Falha ao buscar lançamentos da folha ' + folhas[f].id + ': ' + e)
          continue
        }

        for (var i = 0; i < lancs.length; i++) {
          var lanc = lancs[i]

          var temBatida =
            String(lanc.getString('intervalo1_saida') || '').trim() !== '' ||
            String(lanc.getString('intervalo1_retorno') || '').trim() !== '' ||
            String(lanc.getString('intervalo2_saida') || '').trim() !== '' ||
            String(lanc.getString('intervalo2_retorno') || '').trim() !== ''
          if (temBatida) continue
          var htMin = Number(lanc.get('horas_trabalhadas_minutos') || 0)
          if (isNaN(htMin) || htMin !== 0) continue

          lanc.set('tipo_dia', 'trabalho')
          lanc.set('eh_folga', false)
          try {
            app.save(lanc)
            revertidos++
          } catch (e2) {
            console.log('[0308] Falha ao gravar lançamento ' + lanc.id + ': ' + e2)
          }
        }
      }
    }

    console.log('[0308] Loja 06: domingos revertidos para trabalho = ' + revertidos)
  },
  (app) => {
    // down: irreversível por design (não há como distinguir os originais) — no-op
  },
)
