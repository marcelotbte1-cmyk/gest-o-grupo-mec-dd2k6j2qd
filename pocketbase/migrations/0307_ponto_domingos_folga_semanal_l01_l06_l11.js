/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0307 — Domingos "trabalho"/"folga" (legado) sem batidas das lojas
 * L01, L06 e L11 viram 'folga_semanal'.
 *
 * Contexto: a 0306 só convertia tipo_dia='trabalho' com eh_folga=true. Ficaram
 * para trás domingos sem nenhuma batida gravados como tipo_dia='trabalho' com
 * eh_folga=false, como tipo_dia='' e como o tipo legado 'folga' — esse último
 * é o caso da folha da Letícia Beatriz (L06, dom 29/11 e 06/12/2026): o motor
 * trata 'folga' em domingo como descanso (saldo zero) e o rótulo da linha mostra
 * 'Folga semanal', mas o seletor da grade não tem a opção 'folga' e exibe
 * 'Trabalho' — a contradição relatada.
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * Para as lojas de código 'Loja 01', 'Loja 06' e 'Loja 11', nas folhas em
 * 'Em preenchimento', 'Conferência', 'Concluída pelo gerente', 'Conferida' e
 * 'Em fechamento RH' (Fechada/Fechada/Arquivada NUNCA são tocadas), converte
 * todo lançamento de DOMINGO que
 *   (a) tipo_dia = 'trabalho' OU 'folga' (legado) OU '' (vazio),
 *   (b) NÃO tem batida nenhuma: entrada, saida e os quatro intervalos vazios
 *       e horas_trabalhadas_minutos = 0,
 *   (c) a data não tem campanha 'abertura' da loja em ponto_campanhas
 *       (sem registro de campanha = tratado como sem campanha)
 * → tipo_dia = 'folga_semanal' e eh_folga = true.
 *
 * NÃO toca em dias com QUALQUER batida (mesmo incompleto — ex. registro
 * 0d618s56ph9cntx, entrada 12:40 e saída vazia: é preenchimento de trabalho,
 * não folga) nem em outros tipos de dia (folga_banco_horas, folga_feriado,
 * falta_*, ferias, afastado...).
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
    var CODIGOS = ['Loja 01', 'Loja 06', 'Loja 11']

    for (var c = 0; c < CODIGOS.length; c++) {
      var codigo = CODIGOS[c]

      // Localizar a loja pelo codigo
      var lojas = []
      try {
        lojas = app.findRecordsByFilter('lojas', "codigo = '" + codigo + "'", '', 1, 0)
      } catch (e) {
        console.log('[0307] Falha ao buscar loja "' + codigo + '": ' + e)
        continue
      }
      if (!lojas.length) {
        console.log('[0307] Loja "' + codigo + '" não encontrada — nada a fazer')
        continue
      }
      var lojaId = lojas[0].id

      // Campanhas 'abertura' da loja, por data (AAAA-MM-DD) — sem registro = sem campanha
      var datasComAbertura = {}
      try {
        var cams = app.findRecordsByFilter(
          'ponto_campanhas',
          "loja_id = '" + lojaId + "'",
          '',
          500,
          0,
        )
        for (var k = 0; k < cams.length; k++) {
          var ehAbertura =
            String(cams[k].getString('tipo') || '').toLowerCase() === 'abertura' ||
            String(cams[k].getString('nome_campanha') || '')
              .toLowerCase()
              .indexOf('abertura') >= 0
          if (!ehAbertura) continue
          var camData = ''
          try {
            camData = cams[k].getDateTime('data').string()
          } catch (e2) {
            camData = String(cams[k].get('data') || '')
          }
          datasComAbertura[camData.split(/[T\s]/)[0]] = true
        }
      } catch (e) {
        // Sem coleção/registros de campanha: trata tudo como sem campanha
        console.log(
          '[0307] Campanhas de ' + codigo + ' indisponíveis (' + e + ') — seguindo sem campanha',
        )
      }

      var convertidosLoja = 0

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
          console.log('[0307] Falha ao buscar folhas de ' + codigo + ' ("' + STATUS[s] + '"): ' + e)
          continue
        }

        for (var f = 0; f < folhas.length; f++) {
          var lancs = []
          try {
            lancs = app.findRecordsByFilter(
              'ponto_lancamentos_diarios',
              "folha_id = '" +
                folhas[f].id +
                "' && dia_semana = 'DOM' && entrada = '' && saida = ''",
              'dia_ordem',
              200,
              0,
            )
          } catch (e) {
            console.log('[0307] Falha ao buscar lancamentos da folha ' + folhas[f].id + ': ' + e)
            continue
          }

          for (var i = 0; i < lancs.length; i++) {
            var lanc = lancs[i]

            // Só 'trabalho', 'folga' (legado) ou vazio — os demais tipos são escolhas intencionais
            var td = String(lanc.getString('tipo_dia') || '')
            if (td !== '' && td !== 'trabalho' && td !== 'folga') continue

            // Proteção: qualquer batida em qualquer campo de horário impede a conversão
            var temBatida =
              String(lanc.getString('intervalo1_saida') || '').trim() !== '' ||
              String(lanc.getString('intervalo1_retorno') || '').trim() !== '' ||
              String(lanc.getString('intervalo2_saida') || '').trim() !== '' ||
              String(lanc.getString('intervalo2_retorno') || '').trim() !== ''
            if (temBatida) continue
            var htMin = Number(lanc.get('horas_trabalhadas_minutos') || 0)
            if (isNaN(htMin) || htMin !== 0) continue

            // Campanha 'abertura' naquele data: dia é trabalho de verdade — não tocar
            var dataStr = ''
            try {
              dataStr = lanc.getDateTime('data').string()
            } catch (e3) {
              dataStr = String(lanc.get('data') || '')
            }
            var dataPrefix = dataStr.split(/[T\s]/)[0]
            if (datasComAbertura[dataPrefix]) continue

            lanc.set('tipo_dia', 'folga_semanal')
            lanc.set('eh_folga', true)
            try {
              app.save(lanc)
              convertidosLoja++
            } catch (e4) {
              console.log('[0307] Falha ao gravar lancamento ' + lanc.id + ': ' + e4)
            }
          }
        }
      }

      console.log(
        '[0307] ' + codigo + ': domingos convertidos para folga_semanal = ' + convertidosLoja,
      )
    }
  },
  (app) => {
    // down: irreversível por design (não há como distinguir os originais) — no-op
  },
)
