/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0297 — SALDOS PERSISTIDOS DEFASADOS em ponto_folhas (complemento
 * da 0296, que propagou um saldo do mês errado: -214).
 *
 * Diagnóstico: os cartões do topo da folha calculam AO VIVO a soma dos
 * saldo_dia_minutos dos ponto_lancamentos_diarios (por banco_tipo) + saldo
 * inicial — e estão CERTOS. O campo persistido saldo_normal_minutos ficou
 * defasado no tempo em que o hook ponto_batch.js falhava, e a 0296 propagou
 * esse valor errado como repasse (-214) e como saldo inicial da folha
 * seguinte. A régua correta é a MESMA do hook (ponto_batch.js, linhas finais)
 * e do front (ponto.ts, salvarGradePonto):
 *   saldo_normal_minutos = soma(saldo_dia_minutos onde banco_tipo != 'feriado')
 *                          + saldo_inicial_normal_minutos
 *   saldo_feriado_minutos = soma(saldo_dia_minutos onde banco_tipo = 'feriado')
 *                           + saldo_inicial_feriado_minutos
 *
 * Faz:
 * 1. Folha 4n29h8qxminmg7r (Maria Júlia, L08, 11/2026, 'Aguardando assinaturas'):
 *    saldo_normal_minutos recalculado pela régua acima (soma dos 31 dias -13,
 *    saldo_inicial +1 → -12); como a decisão de fechamento é 'repassar_integral',
 *    saldo_repassado_normal_minutos = -12 e dados_fechamento
 *    (repassado_normal_minutos / saldo_final_normal_minutos) realinhados.
 *    Decisão pagar/descontar e assinaturas NÃO tocadas.
 * 2. Folha seguinte da mesma colaboradora (12/2026, aberta):
 *    saldo_inicial_normal_minutos = -12 e saldo_normal_minutos = soma dos dias
 *    próprios + (-12) (demais saldos recompostos pela mesma régua).
 * 3. VARREDURA: para TODAS as folhas NÃO fechadas e NÃO assinadas (status Em
 *    preenchimento / Concluída pelo gerente / Conferida / Em fechamento RH),
 *    recalcula os saldos persistidos pela régua e corrige os divergentes
 *    (o hook ponto_batch falhou por semanas — há mais casos). Folhas fechadas
 *    ('Fechada') e aguardando assinatura de fechamento NÃO são tocadas.
 *
 * Regras: idempotente; em banco vazio/replay os registros não existem → no-op.
 * Padrões JSVM (prova da 0296/0295): findRecordsByFilter devolve ARRAY JS
 * simples (.length e [i], nunca .length()/.get(i)); cada Record.set envolvido
 * em atribuição (var rN = rec.set(...)) porque statement iniciado por chamada
 * simples morre com "Value is not an object"; campo json gravado como STRING.
 */
migrate(
  (app) => {
    const FOLHA_ALVO = '4n29h8qxminmg7r'
    const STATUS_ABERTOS = [
      'Em preenchimento',
      'Concluída pelo gerente',
      'Conferida',
      'Em fechamento RH',
    ]

    // ============ 1) FOLHA ALVO (11/2026) ============
    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter('ponto_folhas', 'id = {:fid}', { fid: FOLHA_ALVO })
    } catch (eBusca) {
      alvo = null
    }
    let saldoCorretoAlvo = 0
    if (alvo) {
      // Soma dos dias por banco_tipo (régua idêntica ao hook ponto_batch).
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          'folha_id = {:fid}',
          'dia_ordem',
          500,
          0,
          { fid: alvo.id },
        )
      } catch (eL) {
        lancs = []
      }
      let mesNormal = 0
      let mesFeriado = 0
      let compensar = 0
      let trabalhado = 0
      let justificado = 0
      for (let i = 0; i < lancs.length; i++) {
        const l = lancs[i]
        if (!l) continue
        const sd = Number(l.get('saldo_dia_minutos')) || 0
        if (String(l.getString('banco_tipo') || 'normal') === 'feriado') {
          mesFeriado += sd
        } else {
          mesNormal += sd
        }
        compensar += Number(l.get('horas_compensar_minutos')) || 0
        trabalhado += Number(l.get('horas_trabalhadas_minutos')) || 0
        justificado += Number(l.get('horas_justificadas_minutos')) || 0
      }
      const inicialNormal = Number(alvo.get('saldo_inicial_normal_minutos')) || 0
      saldoCorretoAlvo = mesNormal + inicialNormal
      const antigoNormal = Number(alvo.get('saldo_normal_minutos')) || 0
      let mudou = false
      if (antigoNormal !== saldoCorretoAlvo) {
        var rA1 = alvo.set('saldo_normal_minutos', saldoCorretoAlvo)
        void rA1
        mudou = true
      }
      if (
        (Number(alvo.get('saldo_feriado_minutos')) || 0) !==
        mesFeriado + (Number(alvo.get('saldo_inicial_feriado_minutos')) || 0)
      ) {
        var rA2 = alvo.set(
          'saldo_feriado_minutos',
          mesFeriado + (Number(alvo.get('saldo_inicial_feriado_minutos')) || 0),
        )
        void rA2
        mudou = true
      }
      if ((Number(alvo.get('saldo_horas_compensar_minutos')) || 0) !== compensar) {
        var rA3 = alvo.set('saldo_horas_compensar_minutos', compensar)
        void rA3
        mudou = true
      }
      if ((Number(alvo.get('total_horas_trabalhadas_minutos')) || 0) !== trabalhado) {
        var rA4 = alvo.set('total_horas_trabalhadas_minutos', trabalhado)
        void rA4
        mudou = true
      }
      if ((Number(alvo.get('total_horas_justificadas_minutos')) || 0) !== justificado) {
        var rA5 = alvo.set('total_horas_justificadas_minutos', justificado)
        void rA5
        mudou = true
      }
      // dados_fechamento: repasse integral da decisão mantida → repasse = saldo
      // real da folha. Se a decisão não for repassar_integral, apenas loga e
      // mantém a decisão do RH (não toca pagar/descontar).
      let dfStr = ''
      try {
        dfStr = String(alvo.getString('dados_fechamento') || '')
      } catch (eGs) {
        dfStr = ''
      }
      if (dfStr === '') {
        const dfBruto = alvo.get('dados_fechamento')
        if (typeof dfBruto === 'string') {
          dfStr = dfBruto
        } else if (dfBruto !== null && dfBruto !== undefined) {
          try {
            dfStr = JSON.stringify(dfBruto)
          } catch (eStr) {
            dfStr = ''
          }
        }
      }
      if (dfStr === 'null' || dfStr === 'undefined' || dfStr === '""' || dfStr === '{}') dfStr = ''
      let df = null
      if (dfStr !== '') {
        try {
          df = JSON.parse(dfStr)
        } catch (eParse) {
          df = null
        }
      }
      const decNormal = df && typeof df === 'object' ? String(df.decisao_normal || '') : ''
      if (decNormal === 'repassar_integral') {
        if (df) {
          df.repassado_normal_minutos = saldoCorretoAlvo
          df.saldo_final_normal_minutos = saldoCorretoAlvo
          df.pago_normal_minutos = 0
        }
        if ((Number(alvo.get('saldo_repassado_normal_minutos')) || 0) !== saldoCorretoAlvo) {
          var rA6 = alvo.set('saldo_repassado_normal_minutos', saldoCorretoAlvo)
          void rA6
          mudou = true
        }
        if ((Number(alvo.get('saldo_pago_normal_minutos')) || 0) !== 0) {
          var rA7 = alvo.set('saldo_pago_normal_minutos', 0)
          void rA7
          mudou = true
        }
      } else {
        console.log(
          '[0297] Folha alvo ' +
            FOLHA_ALVO +
            ': decisão normal "' +
            decNormal +
            '" não é repassar_integral — repasse e dados_fechamento NÃO alterados',
        )
      }
      if (df && mudou) {
        var rA8 = alvo.set('dados_fechamento', JSON.stringify(df))
        void rA8
      }
      if (mudou) {
        try {
          app.save(alvo)
        } catch (eSave) {
          throw new Error('[0297] folha alvo ' + FOLHA_ALVO + ': app.save falhou: ' + eSave)
        }
        console.log(
          '[0297] Folha alvo ' +
            FOLHA_ALVO +
            ': saldo_normal ' +
            antigoNormal +
            ' → ' +
            saldoCorretoAlvo +
            ' (soma dos dias ' +
            mesNormal +
            ' + inicial ' +
            inicialNormal +
            ')',
        )
      } else {
        console.log('[0297] Folha alvo ' + FOLHA_ALVO + ' já correta — intocada')
      }
      // Verificação estrita: reler e comparar.
      let alvoRe = null
      try {
        alvoRe = app.findFirstRecordByFilter('ponto_folhas', 'id = {:fid}', { fid: FOLHA_ALVO })
      } catch (eRe) {
        alvoRe = null
      }
      const saldoRe = alvoRe ? Number(alvoRe.get('saldo_normal_minutos')) || 0 : null
      const repRe = alvoRe ? Number(alvoRe.get('saldo_repassado_normal_minutos')) || 0 : null
      if (saldoRe !== saldoCorretoAlvo) {
        throw new Error('[0297] folha alvo: após gravar, saldo ficou ' + saldoRe)
      }
      if (decNormal === 'repassar_integral' && repRe !== saldoCorretoAlvo) {
        throw new Error('[0297] folha alvo: após gravar, repasse ficou ' + repRe)
      }
      console.log(
        '[0297] Folha alvo verificada: saldo ' +
          saldoRe +
          ', repasse ' +
          repRe +
          ' = ' +
          saldoCorretoAlvo,
      )
    } else {
      console.log('[0297] Folha alvo ' + FOLHA_ALVO + ' inexistente (banco vazio/replay) — no-op')
    }

    // ============ 2) FOLHA SEGUINTE (12/2026) ============
    if (alvo) {
      const colabId = String(alvo.getString('colaborador_id') || '')
      const mes = Number(alvo.get('competencia_mes')) || 0
      const ano = Number(alvo.get('competencia_ano')) || 0
      let proxMes = mes + 1
      let proxAno = ano
      if (proxMes > 12) {
        proxMes = 1
        proxAno = proxAno + 1
      }
      let seg = null
      try {
        seg = app.findFirstRecordByFilter(
          'ponto_folhas',
          'colaborador_id = {:cid} && competencia_ano = {:ano} && competencia_mes = {:mes}',
          { cid: colabId, ano: proxAno, mes: proxMes },
        )
      } catch (eSeg) {
        seg = null
      }
      if (seg) {
        const statusSeg = String(seg.getString('status') || '')
        if (STATUS_ABERTOS.indexOf(statusSeg) === -1) {
          console.log(
            '[0297] Folha seguinte ' +
              seg.id +
              ' (' +
              proxMes +
              '/' +
              proxAno +
              ') com status "' +
              statusSeg +
              '" — não realinhada',
          )
        } else {
          // Soma dos dias PRÓPRIOS da folha seguinte (por banco_tipo).
          let lancsSeg = []
          try {
            lancsSeg = app.findRecordsByFilter(
              'ponto_lancamentos_diarios',
              'folha_id = {:fid}',
              'dia_ordem',
              500,
              0,
              { fid: seg.id },
            )
          } catch (eL2) {
            lancsSeg = []
          }
          let mesNormalSeg = 0
          let mesFeriadoSeg = 0
          let compensarSeg = 0
          let trabalhadoSeg = 0
          let justificadoSeg = 0
          for (let i = 0; i < lancsSeg.length; i++) {
            const l = lancsSeg[i]
            if (!l) continue
            const sd = Number(l.get('saldo_dia_minutos')) || 0
            if (String(l.getString('banco_tipo') || 'normal') === 'feriado') {
              mesFeriadoSeg += sd
            } else {
              mesNormalSeg += sd
            }
            compensarSeg += Number(l.get('horas_compensar_minutos')) || 0
            trabalhadoSeg += Number(l.get('horas_trabalhadas_minutos')) || 0
            justificadoSeg += Number(l.get('horas_justificadas_minutos')) || 0
          }
          const inicialAntigo = Number(seg.get('saldo_inicial_normal_minutos')) || 0
          const novoInicial = saldoCorretoAlvo
          const novoSaldoSeg = mesNormalSeg + novoInicial
          const novoFeriadoSeg =
            mesFeriadoSeg + (Number(seg.get('saldo_inicial_feriado_minutos')) || 0)
          let segMudou = false
          if (inicialAntigo !== novoInicial) {
            var rS1 = seg.set('saldo_inicial_normal_minutos', novoInicial)
            void rS1
            segMudou = true
          }
          if ((Number(seg.get('saldo_normal_minutos')) || 0) !== novoSaldoSeg) {
            var rS2 = seg.set('saldo_normal_minutos', novoSaldoSeg)
            void rS2
            segMudou = true
          }
          if ((Number(seg.get('saldo_feriado_minutos')) || 0) !== novoFeriadoSeg) {
            var rS3 = seg.set('saldo_feriado_minutos', novoFeriadoSeg)
            void rS3
            segMudou = true
          }
          if ((Number(seg.get('saldo_horas_compensar_minutos')) || 0) !== compensarSeg) {
            var rS4 = seg.set('saldo_horas_compensar_minutos', compensarSeg)
            void rS4
            segMudou = true
          }
          if ((Number(seg.get('total_horas_trabalhadas_minutos')) || 0) !== trabalhadoSeg) {
            var rS5 = seg.set('total_horas_trabalhadas_minutos', trabalhadoSeg)
            void rS5
            segMudou = true
          }
          if ((Number(seg.get('total_horas_justificadas_minutos')) || 0) !== justificadoSeg) {
            var rS6 = seg.set('total_horas_justificadas_minutos', justificadoSeg)
            void rS6
            segMudou = true
          }
          if (segMudou) {
            try {
              app.save(seg)
            } catch (eSaveSeg) {
              throw new Error('[0297] folha seguinte ' + seg.id + ': app.save falhou: ' + eSaveSeg)
            }
            console.log(
              '[0297] Folha seguinte ' +
                seg.id +
                ' (' +
                proxMes +
                '/' +
                proxAno +
                ', ' +
                statusSeg +
                '): inicial ' +
                inicialAntigo +
                ' → ' +
                novoInicial +
                ', saldo → ' +
                novoSaldoSeg,
            )
          } else {
            console.log('[0297] Folha seguinte ' + seg.id + ' já correta — intocada')
          }
        }
      } else {
        console.log('[0297] Folha seguinte ' + proxMes + '/' + proxAno + ' inexistente — no-op')
      }
    }

    // ============ 3) VARREDURA GERAL (folhas abertas) ============
    let corrigidas = 0
    let verificadas = 0
    let offset = 0
    const PAGINA = 200
    let fim = false
    while (!fim) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          '(status = {:s1} || status = {:s2} || status = {:s3} || status = {:s4})',
          'id',
          PAGINA,
          offset,
          {
            s1: STATUS_ABERTOS[0],
            s2: STATUS_ABERTOS[1],
            s3: STATUS_ABERTOS[2],
            s4: STATUS_ABERTOS[3],
          },
        )
      } catch (eVar) {
        console.log('[0297] varredura: falha ao buscar folhas: ' + String(eVar))
        folhas = []
      }
      if (!folhas || folhas.length === 0) break
      for (let i = 0; i < folhas.length; i++) {
        const f = folhas[i]
        if (!f) continue
        verificadas = verificadas + 1
        // Folha alvo e seguinte já tratadas acima (e idempotente de qualquer forma).
        if (String(f.id) === FOLHA_ALVO) continue
        let lancsF = []
        try {
          lancsF = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            'folha_id = {:fid}',
            'dia_ordem',
            500,
            0,
            { fid: f.id },
          )
        } catch (eLF) {
          lancsF = []
        }
        let mesN = 0
        let mesF = 0
        let comp = 0
        let trab = 0
        let just = 0
        for (let j = 0; j < lancsF.length; j++) {
          const l = lancsF[j]
          if (!l) continue
          const sd = Number(l.get('saldo_dia_minutos')) || 0
          if (String(l.getString('banco_tipo') || 'normal') === 'feriado') {
            mesF += sd
          } else {
            mesN += sd
          }
          comp += Number(l.get('horas_compensar_minutos')) || 0
          trab += Number(l.get('horas_trabalhadas_minutos')) || 0
          just += Number(l.get('horas_justificadas_minutos')) || 0
        }
        const novoN = mesN + (Number(f.get('saldo_inicial_normal_minutos')) || 0)
        const novoF = mesF + (Number(f.get('saldo_inicial_feriado_minutos')) || 0)
        let mudouF = false
        if ((Number(f.get('saldo_normal_minutos')) || 0) !== novoN) {
          var rV1 = f.set('saldo_normal_minutos', novoN)
          void rV1
          mudouF = true
        }
        if ((Number(f.get('saldo_feriado_minutos')) || 0) !== novoF) {
          var rV2 = f.set('saldo_feriado_minutos', novoF)
          void rV2
          mudouF = true
        }
        if ((Number(f.get('saldo_horas_compensar_minutos')) || 0) !== comp) {
          var rV3 = f.set('saldo_horas_compensar_minutos', comp)
          void rV3
          mudouF = true
        }
        if ((Number(f.get('total_horas_trabalhadas_minutos')) || 0) !== trab) {
          var rV4 = f.set('total_horas_trabalhadas_minutos', trab)
          void rV4
          mudouF = true
        }
        if ((Number(f.get('total_horas_justificadas_minutos')) || 0) !== just) {
          var rV5 = f.set('total_horas_justificadas_minutos', just)
          void rV5
          mudouF = true
        }
        if (mudouF) {
          const antigoN = Number(f.get('saldo_normal_minutos')) || 0
          try {
            app.save(f)
            corrigidas = corrigidas + 1
            console.log(
              '[0297] CORRIGIDA folha ' +
                f.id +
                ' (' +
                f.getString('colaborador_id') +
                ', comp ' +
                (Number(f.get('competencia_mes')) || 0) +
                '/' +
                (Number(f.get('competencia_ano')) || 0) +
                ', ' +
                f.getString('status') +
                '): saldo_normal ' +
                antigoN +
                ' → ' +
                novoN +
                ', saldo_feriado → ' +
                novoF,
            )
          } catch (eSaveV) {
            console.log('[0297] varredura: falha ao gravar folha ' + f.id + ': ' + String(eSaveV))
          }
        }
      }
      if (folhas.length < PAGINA) {
        fim = true
      } else {
        offset = offset + PAGINA
      }
    }
    console.log(
      '[0297] Varredura concluída: ' +
        verificadas +
        ' folhas abertas verificadas, ' +
        corrigidas +
        ' corrigidas',
    )
  },
  (app) => {
    // down: irreversível por design (dados corrigidos não são reconstruíveis) — no-op
    void app
  },
)
