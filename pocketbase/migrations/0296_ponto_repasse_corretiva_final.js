/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0296 — Corretiva FINAL do repasse integral (complemento de 0294/0295).
 *
 * As migrações 0294 e 0295 foram aplicadas mas NÃO alteraram o registro-alvo
 * 4n29h8qxminmg7r (Maria Júlia, L08, folha 11/2026): continua com
 * saldo_repassado_normal_minutos = -12 em vez de -214 (saldo do mês, decisão
 * 'repassar_integral'). Causa raiz encontrada: o compilador JSVM (goja) rejeita
 * statements iniciados por literal/identificador simples — `rec.set(...)`
 * sozinho numa linha do callback gera "Value is not an object: 30" em tempo de
 * execução. O hook ponto_batch.js (que regrava os saldos a cada autosave) falha
 * nisso dezenas de vezes por dia (log 'ponto_batch: falha ao regravar saldos'),
 * e a 0295 — cujos helpers usavam o MESMO padrão de statement — nunca chegou a
 * gravar o alvo. O hook foi corrigido no mesmo deploy desta migração; aqui o
 * código é 100% INLINE (sem declaração de funções), cada gravação protegida por
 * um alvo de objeto e envolvida em atribuição (var r = rec.set(...)), e o campo
 * json dados_fechamento é gravado como STRING JSON (JSVM não aceita objeto em
 * Record.set()).
 *
 * Faz:
 * 1. Folha 4n29h8qxminmg7r: saldo_repassado_normal_minutos = -214 e
 *    dados_fechamento.repassado_normal_minutos / saldo_final_normal_minutos
 *    (quando existirem) = -214 / -214 (saldo do mês persistido).
 * 2. Folha seguinte da mesma colaboradora (12/2026, status aberto):
 *    saldo_inicial_normal_minutos = -214 e saldo_normal_minutos =
 *    soma dos lançamentos do mês (por banco_tipo) + (-214).
 *
 * Regras: idempotente; NÃO toca status, assinaturas, decisões pagar/descontar,
 * Banco de Horas, férias nem repasse parcial. Se app.save falhar, LANÇA ERRO
 * (não engole). Em banco vazio/replay os registros não existem → no-op.
 */
migrate(
  (app) => {
    const FOLHA_ALVO = '4n29h8qxminmg7r'
    const REPASSE_CORRETO = -214

    // ---------- 1) Folha alvo ----------
    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter('ponto_folhas', 'id = {:fid}', { fid: FOLHA_ALVO })
    } catch (eBusca) {
      alvo = null
    }
    if (alvo) {
      // No JSVM, Record.get('dados_fechamento') devolve um wrapper json sem
      // acesso às propriedades (e JSON.stringify cai em '{}'). O caminho
      // confiável é getString(): para campos json, PocketBase devolve o TEXTO
      // JSON cru (types.JSON.String()). Parse a partir dele; fallback para
      // objeto/string direto.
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
      if (!df || typeof df !== 'object' || Array.isArray(df)) {
        throw new Error(
          '[0296] folha alvo ' +
            FOLHA_ALVO +
            ' sem dados_fechamento legível (str: ' +
            String(dfStr).slice(0, 120) +
            ')',
        )
      }
      const decNormal = String(df.decisao_normal || '')
      if (decNormal !== 'repassar_integral') {
        throw new Error(
          '[0296] folha alvo ' +
            FOLHA_ALVO +
            ': decisão normal é "' +
            decNormal +
            '" (esperado repassar_integral) — não alterada',
        )
      }
      const repGravado = Number(alvo.get('saldo_repassado_normal_minutos')) || 0
      const saldoMes = Number(alvo.get('saldo_normal_minutos')) || 0
      // O hook ponto_batch regrava saldo_normal_minutos a cada autosave — se
      // estiver rodando corretamente (deploy atual), o saldo reflete o mês.
      // Guard: se divergir do esperado, aborta (não grava repasse errado).
      if (saldoMes !== REPASSE_CORRETO) {
        throw new Error(
          '[0296] folha alvo ' +
            FOLHA_ALVO +
            ': saldo do mês ' +
            saldoMes +
            ' difere do esperado ' +
            REPASSE_CORRETO +
            ' — abortando para não gravar repasse errado',
        )
      }
      let mudou = false
      // Cada gravação numa linha sozinha morre no JSVM ('Value is not an
      // object: 30' — statement iniciado por literal/identificador simples):
      // envolvemos em atribuição (var rN = ...) e gravamos json como STRING.
      if (repGravado !== REPASSE_CORRETO) {
        var r1 = alvo.set('saldo_repassado_normal_minutos', REPASSE_CORRETO)
        void r1
        mudou = true
      }
      if (df.repassado_normal_minutos !== undefined || true) {
        df.repassado_normal_minutos = REPASSE_CORRETO
        mudou = true
      }
      if (df.saldo_final_normal_minutos !== undefined) {
        df.saldo_final_normal_minutos = saldoMes
      }
      var r2 = alvo.set('dados_fechamento', JSON.stringify(df))
      void r2
      if (mudou) {
        try {
          app.save(alvo)
        } catch (eSave) {
          throw new Error('[0296] folha alvo ' + FOLHA_ALVO + ': app.save falhou: ' + eSave)
        }
        console.log(
          '[0296] Folha alvo ' + FOLHA_ALVO + ': repasse ' + repGravado + ' → ' + REPASSE_CORRETO,
        )
      }
      // Verificação estrita: reler e comparar.
      let alvoRe = null
      try {
        alvoRe = app.findFirstRecordByFilter('ponto_folhas', 'id = {:fid}', { fid: FOLHA_ALVO })
      } catch (eRe) {
        alvoRe = null
      }
      const repRe = alvoRe ? Number(alvoRe.get('saldo_repassado_normal_minutos')) || 0 : null
      if (repRe !== REPASSE_CORRETO) {
        throw new Error('[0296] folha alvo ' + FOLHA_ALVO + ': após gravar, repasse ficou ' + repRe)
      }
      console.log('[0296] Folha alvo verificada: repasse ' + repRe + ' = ' + REPASSE_CORRETO)
    } else {
      console.log('[0296] Folha alvo ' + FOLHA_ALVO + ' inexistente (banco vazio/replay) — no-op')
    }

    // ---------- 2) Folha seguinte (12/2026, mesma colaboradora) ----------
    let alvoFinal = null
    try {
      alvoFinal = app.findFirstRecordByFilter('ponto_folhas', 'id = {:fid}', { fid: FOLHA_ALVO })
    } catch (eA2) {
      alvoFinal = null
    }
    if (alvoFinal) {
      const colabId = String(alvoFinal.getString('colaborador_id') || '')
      const mes = Number(alvoFinal.get('competencia_mes')) || 0
      const ano = Number(alvoFinal.get('competencia_ano')) || 0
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
        const abertos = [
          'Em preenchimento',
          'Concluída pelo gerente',
          'Conferida',
          'Em fechamento RH',
        ]
        if (abertos.indexOf(statusSeg) === -1) {
          console.log(
            '[0296] Folha seguinte ' + seg.id + ' com status ' + statusSeg + ' — não realinhada',
          )
        } else {
          // Soma dos lançamentos do mês da folha seguinte, por banco_tipo.
          let lancs = []
          try {
            lancs = app.findRecordsByFilter(
              'ponto_lancamentos_diarios',
              'folha_id = {:fid}',
              'dia_ordem',
              500,
              0,
              { fid: seg.id },
            )
          } catch (eL) {
            lancs = []
          }
          let mesNormal = 0
          let mesFeriado = 0
          let horasCompensar = 0
          for (let i = 0; i < lancs.length; i = i + 1) {
            const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
            horasCompensar = horasCompensar + (Number(lancs[i].get('horas_compensar_minutos')) || 0)
            if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
              mesFeriado = mesFeriado + saldoDia
            } else {
              mesNormal = mesNormal + saldoDia
            }
          }
          const inicialAtual = Number(seg.get('saldo_inicial_normal_minutos')) || 0
          const saldoAtualSeg = Number(seg.get('saldo_normal_minutos')) || 0
          const novoSaldo = mesNormal + REPASSE_CORRETO
          let segMudou = false
          if (inicialAtual !== REPASSE_CORRETO) {
            var r3 = seg.set('saldo_inicial_normal_minutos', REPASSE_CORRETO)
            void r3
            segMudou = true
          }
          if (saldoAtualSeg !== novoSaldo) {
            var r4 = seg.set('saldo_normal_minutos', novoSaldo)
            void r4
            segMudou = true
          }
          var r5 = seg.set('saldo_horas_compensar_minutos', horasCompensar)
          void r5
          if (segMudou) {
            try {
              app.save(seg)
            } catch (eSaveSeg) {
              throw new Error('[0296] folha seguinte ' + seg.id + ': app.save falhou: ' + eSaveSeg)
            }
            console.log(
              '[0296] Folha seguinte ' +
                seg.id +
                ' (' +
                proxMes +
                '/' +
                proxAno +
                ', ' +
                statusSeg +
                '): inicial ' +
                inicialAtual +
                ' → ' +
                REPASSE_CORRETO +
                ', saldo ' +
                saldoAtualSeg +
                ' → ' +
                novoSaldo,
            )
          } else {
            console.log('[0296] Folha seguinte ' + seg.id + ' já correta — intocada')
          }
        }
      } else {
        console.log('[0296] Folha seguinte ' + proxMes + '/' + proxAno + ' inexistente — no-op')
      }
    }
  },
  (app) => {
    // down: irreversível por design (dados corrigidos não são reconstruíveis) — no-op
    void app
  },
)
