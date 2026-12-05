/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0309 — Reverte, na L01 (Cacau Show Taubaté Shopping, id
 * dy6oazr7q797mcx — shopping que abre domingo), os domingos sem batidas que a
 * 0307 converteu indevidamente para 'folga_semanal'. A 0308 já reverteu só a
 * L06; a L01 ficou para trás com o mesmo sintoma: linhas de domingo travadas
 * como folga na grade da folha.
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * Para as lojas 'Loja 01' (dy6oazr7q797mcx) e 'Loja 06' (cmgrvzs3knq4jfg),
 * nas folhas em aberto ('Em preenchimento', 'Conferência', 'Concluída pelo
 * gerente', 'Conferida', 'Em fechamento RH' — Fechada/Arquivada NUNCA tocadas),
 * converte para tipo_dia='trabalho' e eh_folga=false todo lançamento de
 * DOMINGO que
 *   (a) está em 'folga_semanal' com eh_folga=true,
 *   (b) NÃO tem nenhuma batida (entrada, saida, os quatro intervalos vazios e
 *       horas_trabalhadas_minutos = 0),
 *   (c) foi gravado/alterado a partir de 2026-12-04 00:00:00.000Z (janela da
 *       execução da 0307).
 * Não toca em dias com QUALQUER batida, nem em folgas semanais fora da janela
 * (folgas verdadeiras, anteriores à 0307), nem em outros tipos de dia.
 *
 * Alinhamento Claudia Regina (L06): a checagem anterior às folhas confirmou
 * que as folhas dela já apontam loja_atuante_id = cmgrvzs3knq4jfg, igual ao
 * loja_atuante_id do cadastro do colaborador (kru5a0p1zila3lt) — nada a
 * alinhar. A verificação é repetida aqui de forma defensiva: se algum dia a
 * folha dela estiver desalinhada e o cadastro dela apontar L06, a folha é
 * realinhada (idempotente); se o cadastro apontar outra loja, não mexe.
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
    var L01 = 'dy6oazr7q797mcx'
    var L06 = 'cmgrvzs3knq4jfg'

    var alignFolha = 'kru5a0p1zila3lt'
    try {
      var cols = app.findRecordsByFilter('colaboradores', "id = '" + alignFolha + "'", '', 1, 0)
      var lojaColaborador = cols.length ? String(cols[0].getString('loja_atuante_id') || '') : ''
      var folhasCr = app.findRecordsByFilter(
        'ponto_folhas',
        "colaborador_id = '" + alignFolha + "'",
        '-created',
        20,
        0,
      )
      var realinhadas = 0
      for (var fc = 0; fc < folhasCr.length; fc++) {
        var lojaFolha = String(folhasCr[fc].getString('loja_atuante_id') || '')
        if (lojaFolha !== lojaColaborador && lojaColaborador === L06) {
          folhasCr[fc].set('loja_atuante_id', L06)
          try {
            app.save(folhasCr[fc])
            realinhadas++
          } catch (e0) {
            console.log('[0309] Falha ao realinhar folha ' + folhasCr[fc].id + ': ' + e0)
          }
        }
      }
      console.log(
        '[0309] Claudia Regina: loja do colaborador = ' +
          lojaColaborador +
          ' / folhas realinhadas = ' +
          realinhadas,
      )
    } catch (eA) {
      console.log('[0309] Checagem Claudia Regina falhou (seguindo): ' + eA)
    }

    var CODIGOS = [
      { codigo: 'Loja 01', id: L01 },
      { codigo: 'Loja 06', id: L06 },
    ]

    for (var c = 0; c < CODIGOS.length; c++) {
      var lojaId = CODIGOS[c].id
      try {
        var conf = app.findRecordsByFilter(
          'lojas',
          "id = '" + lojaId + "' && codigo = '" + CODIGOS[c].codigo + "'",
          '',
          1,
          0,
        )
        if (!conf.length) {
          console.log(
            '[0309] Loja ' + CODIGOS[c].codigo + ' (' + lojaId + ') não encontrada — nada a fazer',
          )
          continue
        }
      } catch (eL) {
        console.log('[0309] Falha ao buscar loja ' + CODIGOS[c].codigo + ': ' + eL)
        continue
      }

      var revertidosLoja = 0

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
          console.log('[0309] Falha ao buscar folhas (' + STATUS[s] + '): ' + e)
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
          } catch (e2) {
            console.log('[0309] Falha ao buscar lançamentos da folha ' + folhas[f].id + ': ' + e2)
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
              revertidosLoja++
            } catch (e3) {
              console.log('[0309] Falha ao gravar lançamento ' + lanc.id + ': ' + e3)
            }
          }
        }
      }

      console.log(
        '[0309] ' + CODIGOS[c].codigo + ': domingos revertidos para trabalho = ' + revertidosLoja,
      )
    }
  },
  (app) => {
    // down: irreversível por design (não há como distinguir os originais) — no-op
  },
)
