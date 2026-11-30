/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0295 — Repasse integral desatualizado em TODOS os status (complemento
 * da 0294, que só varria 'Aguardando assinaturas'/'Fechada'/'Fechada/Arquivada'/
 * 'Arquivada').
 *
 * Causa do registro 4n29h8qxminmg7r (Maria Júlia, L08, 11/2026): na hora em que
 * a 0294 rodou, a folha ainda NÃO tinha sido efetivada pelo RH (estava em status
 * anterior — 'Conferida'/'Em fechamento RH'), então escapou da varredura. O RH
 * efetivou depois e gravou repasse −12 (estado antigo do modal aberto antes dos
 * ajustes), e nenhuma varredura posterior a alcançou. Esta migração corrige
 * TODAS as folhas com decisão 'repassar_integral' (normal OU feriado) cujo
 * saldo_repassado_*_minutos difere do saldo_*_minutos correspondente — inclusive
 * 'Aguardando assinaturas', 'Conferida', 'Em fechamento RH', 'Em preenchimento'
 * e 'Concluída pelo gerente'.
 *
 * Regras:
 * - Fonte da verdade do repasse integral = saldo_*_minutos PERSISTIDO na folha
 *   (recalculado pelo motor); folhas já corretas ficam intocadas (idempotente);
 * - NUNCA toca status, assinaturas, decisões pagar/descontar/zerar, nem
 *   repassar_parcial (já tratado pela 0294);
 * - Folha seguinte ainda aberta (Em preenchimento/Concluída pelo gerente/
 *   Conferida/Em fechamento RH) é realinhada: saldo_inicial_* = repasse
 *   corrigido e saldos recomputados dos lançamentos + novo inicial;
 * - JSVM: campo json chega como OBJETO em Record.get (objeto OU string aceitos);
 *   sem objeto em Record.set() (json gravado como string); sem transação.
 */
migrate(
  (app) => {
    const FOLHA_ALVO = '4n29h8qxminmg7r'
    const INTEGRAL = 'repassar_integral'
    // Todos os status da coleção ponto_folhas (select fechado) — varredura total.
    const STATUS_TODOS = [
      'Em preenchimento',
      'Concluída pelo gerente',
      'Conferida',
      'Em fechamento RH',
      'Aguardando assinaturas',
      'Fechada',
      'Fechada/Arquivada',
      'Arquivada',
    ]
    // Status em que a folha seguinte ainda pode ser realinhada (abertos).
    const STATUS_ABERTOS_SEGUINTE = [
      'Em preenchimento',
      'Concluída pelo gerente',
      'Conferida',
      'Em fechamento RH',
    ]

    function num(v) {
      const n = Number(v)
      return isNaN(n) ? 0 : n
    }

    function setSeDifere(rec, campo, valor) {
      let atual = null
      try {
        atual = rec.get(campo)
      } catch (_) {
        atual = null
      }
      const valorAtual = atual === null || atual === undefined ? '' : String(num(atual))
      if (valorAtual !== String(valor)) {
        rec.set(campo, valor)
        return true
      }
      return false
    }

    function dadosFechamentoDa(folha) {
      let bruto = null
      try {
        bruto = folha.get('dados_fechamento')
      } catch (_) {
        bruto = null
      }
      if (bruto === null || bruto === undefined || bruto === '') return null
      if (typeof bruto === 'object') return bruto
      try {
        return JSON.parse(String(bruto))
      } catch (_) {
        return null
      }
    }

    // Saldos "do mês" da folha seguinte: soma dos lançamentos por banco_tipo
    // (sem o saldo inicial, que é o repasse e entra separado).
    function saldosMesDaFolha(folha) {
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + folha.id + "'",
          'dia_ordem',
          200,
          0,
        )
      } catch (e) {
        console.log('[0295] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return null
      }
      let mesNormal = 0
      let mesFeriado = 0
      let horasCompensar = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = num(lancs[i].get('saldo_dia_minutos'))
        horasCompensar += num(lancs[i].get('horas_compensar_minutos'))
        if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
          mesFeriado += saldoDia
        } else {
          mesNormal += saldoDia
        }
      }
      return { normal: mesNormal, feriado: mesFeriado, horasCompensar: horasCompensar }
    }

    // Corrige o repasse integral de UMA folha. Retorna { mudou, repNormal, repFeriado, erro }.
    function corrigirRepasseIntegral(folha) {
      const df = dadosFechamentoDa(folha)
      if (!df) return { mudou: false, erro: null }
      const decNormal = String(df.decisao_normal || '')
      const decFeriado = String(df.decisao_feriado || '')
      if (decNormal !== INTEGRAL && decFeriado !== INTEGRAL) return { mudou: false, erro: null }

      const repNormalGravado = num(folha.get('saldo_repassado_normal_minutos'))
      const repFeriadoGravado = num(folha.get('saldo_repassado_feriado_minutos'))
      const saldoNormalGravado = num(folha.get('saldo_normal_minutos'))
      const saldoFeriadoGravado = num(folha.get('saldo_feriado_minutos'))

      // Fonte da verdade: o saldo persistido da própria folha (recalculado pelo motor).
      const novoRepNormal = decNormal === INTEGRAL ? saldoNormalGravado : repNormalGravado
      const novoRepFeriado = decFeriado === INTEGRAL ? saldoFeriadoGravado : repFeriadoGravado

      const repNormalMudou = novoRepNormal !== repNormalGravado
      const repFeriadoMudou = novoRepFeriado !== repFeriadoGravado
      if (!repNormalMudou && !repFeriadoMudou) return { mudou: false, erro: null }

      let mudou = false
      if (repNormalMudou) {
        if (setSeDifere(folha, 'saldo_repassado_normal_minutos', novoRepNormal)) mudou = true
        if (df.repassado_normal_minutos !== undefined) {
          df.repassado_normal_minutos = novoRepNormal
          mudou = true
        }
        if (df.saldo_final_normal_minutos !== undefined) {
          df.saldo_final_normal_minutos = saldoNormalGravado
          mudou = true
        }
      }
      if (repFeriadoMudou) {
        if (setSeDifere(folha, 'saldo_repassado_feriado_minutos', novoRepFeriado)) mudou = true
        if (df.repassado_feriado_minutos !== undefined) {
          df.repassado_feriado_minutos = novoRepFeriado
          mudou = true
        }
        if (df.saldo_final_feriado_minutos !== undefined) {
          df.saldo_final_feriado_minutos = saldoFeriadoGravado
          mudou = true
        }
      }
      if (mudou) {
        try {
          folha.set('dados_fechamento', JSON.stringify(df))
        } catch (e) {
          console.log('[0295] Falha ao gravar dados_fechamento da folha ' + folha.id + ': ' + e)
          return { mudou: false, erro: 'gravacao dados_fechamento' }
        }
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0295] Falha ao gravar folha ' + folha.id + ': ' + e)
          return { mudou: false, erro: 'gravacao folha' }
        }
        console.log(
          '[0295] Folha ' +
            folha.id +
            ' (' +
            String(folha.get('competencia_mes')) +
            '/' +
            String(folha.get('competencia_ano')) +
            ', status ' +
            String(folha.get('status') || '') +
            '): repasse normal ' +
            repNormalGravado +
            ' → ' +
            novoRepNormal +
            ', feriado ' +
            repFeriadoGravado +
            ' → ' +
            novoRepFeriado,
        )
      }
      return { mudou: mudou, repNormal: novoRepNormal, repFeriado: novoRepFeriado, erro: null }
    }

    // Realinha a folha seguinte (mesmo colaborador, mês+1) se ainda aberta:
    // saldo_inicial_* = repasse corrigido; saldo_* = mês dos lançamentos + novo inicial.
    function realinharFolhaSeguinte(folhaFechada, repNormal, repFeriado) {
      const mes = num(folhaFechada.get('competencia_mes'))
      const ano = num(folhaFechada.get('competencia_ano'))
      let proxMes = mes + 1
      let proxAno = ano
      if (proxMes > 12) {
        proxMes = 1
        proxAno += 1
      }
      let seg = null
      try {
        seg = app.findFirstRecordByFilter(
          'ponto_folhas',
          "colaborador_id = '" +
            String(folhaFechada.getString('colaborador_id') || '') +
            "' && competencia_ano = " +
            proxAno +
            ' && competencia_mes = ' +
            proxMes,
        )
      } catch (_) {
        seg = null
      }
      if (!seg) return false
      const statusAtual = String(seg.getString('status') || '')
      if (STATUS_ABERTOS_SEGUINTE.indexOf(statusAtual) === -1) {
        console.log(
          '[0295] Folha seguinte ' + seg.id + ' com status ' + statusAtual + ' não realinhada',
        )
        return false
      }
      const mesSeg = saldosMesDaFolha(seg)
      if (mesSeg === null) return false
      const campos = [
        ['saldo_inicial_normal_minutos', repNormal],
        ['saldo_inicial_feriado_minutos', repFeriado],
        ['saldo_normal_minutos', mesSeg.normal + repNormal],
        ['saldo_feriado_minutos', mesSeg.feriado + repFeriado],
        ['saldo_horas_compensar_minutos', mesSeg.horasCompensar],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(seg, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(seg)
          console.log(
            '[0295] Folha seguinte ' +
              seg.id +
              ' realinhada (inicial normal ' +
              repNormal +
              ', feriado ' +
              repFeriado +
              ')',
          )
        } catch (e) {
          console.log('[0295] Falha ao gravar folha seguinte ' + seg.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // 1) Folha alvo (Maria Júlia, L08, 11/2026) — por filtro de id, com verificação estrita
    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter('ponto_folhas', "id = '" + FOLHA_ALVO + "'")
    } catch (e) {
      console.log('[0295] Erro ao buscar folha alvo: ' + e)
      alvo = null
    }
    if (alvo) {
      const r = corrigirRepasseIntegral(alvo)
      if (r.erro) {
        throw new Error('[0295] folha alvo ' + FOLHA_ALVO + ': ' + r.erro)
      }
      if (r.mudou) {
        realinharFolhaSeguinte(alvo, r.repNormal, r.repFeriado)
      }
      // Verificação estrita: decisão integral exige repasse = saldo persistido
      const dfAlvo = dadosFechamentoDa(alvo)
      if (dfAlvo && String(dfAlvo.decisao_normal || '') === INTEGRAL) {
        const repAtual = num(alvo.get('saldo_repassado_normal_minutos'))
        const saldoAtual = num(alvo.get('saldo_normal_minutos'))
        if (repAtual !== saldoAtual) {
          throw new Error(
            '[0295] folha alvo ' +
              FOLHA_ALVO +
              ': repasse ' +
              repAtual +
              ' ainda difere do saldo ' +
              saldoAtual,
          )
        }
        console.log('[0295] Folha alvo verificada: repasse ' + repAtual + ' = saldo')
      }
    } else {
      console.log('[0295] Folha alvo ' + FOLHA_ALVO + ' inexistente (banco vazio/replay) — no-op')
    }

    // 2) Varredura de TODAS as folhas com decisão de repasse integral, por status
    let tocadas = 0
    for (let s = 0; s < STATUS_TODOS.length; s++) {
      const filtro = "status = '" + STATUS_TODOS[s] + "'"
      for (let offset = 0; offset < 20000; offset += 200) {
        let folhas = []
        try {
          folhas = app.findRecordsByFilter('ponto_folhas', filtro, 'created', 200, offset)
        } catch (e) {
          console.log(
            '[0295] Falha ao buscar folhas status ' +
              STATUS_TODOS[s] +
              ' (offset ' +
              offset +
              '): ' +
              e,
          )
          break
        }
        for (let f = 0; f < folhas.length; f++) {
          try {
            if (String(folhas[f].id || '') === FOLHA_ALVO) continue
            const r = corrigirRepasseIntegral(folhas[f])
            if (r.mudou) {
              realinharFolhaSeguinte(folhas[f], r.repNormal, r.repFeriado)
              tocadas++
            }
          } catch (e) {
            console.log('[0295] Falha na folha ' + folhas[f].id + ': ' + e)
          }
        }
        if (folhas.length < 200) break
      }
    }
    console.log('[0295] Folhas corrigidas na varredura: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados corrigidos não são reconstruíveis) — no-op
    void app
  },
)
