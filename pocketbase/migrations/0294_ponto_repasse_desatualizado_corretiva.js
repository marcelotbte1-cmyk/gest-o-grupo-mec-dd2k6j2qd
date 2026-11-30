/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0294 — Corretiva da 0293 (repasse desatualizado na efetivação).
 *
 * A 0293 rodou sem efeito: no JSVM, folha.get('dados_fechamento') (campo json)
 * já chega como OBJETO, e o JSON.parse(String(objeto)) lançava ("[object
 * Object]"), fazendo corrigirRepasse desistir de toda folha; o filtro de
 * varredura "dados_fechamento != ''" sobre json também não é confiável.
 *
 * Esta migração repete o backfill com as correções:
 * - dados_fechamento aceito como objeto OU string;
 * - varredura por status (select, filtro confiável) com paginação;
 * - localização da folha alvo por filtro de id (findRecordById dispensado);
 * - após a tentativa de correção da folha alvo, o apply FALHA se o repasse
 *   ainda divergir do saldo real (em banco vazio/replay é no-op e não falha).
 *
 * Regras (mantidas da 0293): só folhas com decisão repassar_integral/
 * repassar_parcial; pagar/descontar/zerar NUNCA tocadas; repasse recalculado
 * da soma real dos lançamentos persistidos + saldo inicial; folha seguinte
 * realinhada apenas se ainda não fechada (Em preenchimento/Concluída pelo
 * gerente), para não alterar decisões de fechamento já existentes.
 */
migrate(
  (app) => {
    const FOLHA_ALVO = '4n29h8qxminmg7r'
    const REPASSE = ['repassar_integral', 'repassar_parcial']
    const STATUS_ABERTOS = ['Em preenchimento', 'Concluída pelo gerente']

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

    function saldosReaisDaFolha(folha) {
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
        console.log('[0294] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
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
      return {
        normal: mesNormal + num(folha.get('saldo_inicial_normal_minutos')),
        feriado: mesFeriado + num(folha.get('saldo_inicial_feriado_minutos')),
        horasCompensar: horasCompensar,
      }
    }

    // Corrige o repasse de UMA folha. Retorna { mudou, erro }.
    function corrigirRepasse(folha) {
      const df = dadosFechamentoDa(folha)
      if (!df) return { mudou: false, erro: 'sem dados_fechamento' }
      const decNormal = String(df.decisao_normal || '')
      const decFeriado = String(df.decisao_feriado || '')
      if (REPASSE.indexOf(decNormal) === -1 && REPASSE.indexOf(decFeriado) === -1) {
        return { mudou: false, erro: null } // pagar/descontar/zerar — nunca tocar
      }
      const reais = saldosReaisDaFolha(folha)
      if (reais === null) return { mudou: false, erro: 'lancamentos indisponiveis' }

      const repNormalGravado = num(folha.get('saldo_repassado_normal_minutos'))
      const repFeriadoGravado = num(folha.get('saldo_repassado_feriado_minutos'))
      const saldoNormalGravado = num(folha.get('saldo_normal_minutos'))
      const saldoFeriadoGravado = num(folha.get('saldo_feriado_minutos'))

      let novoRepNormal = repNormalGravado
      let novoRepFeriado = repFeriadoGravado
      if (REPASSE.indexOf(decNormal) !== -1) {
        novoRepNormal =
          decNormal === 'repassar_integral'
            ? reais.normal
            : repNormalGravado + (reais.normal - saldoNormalGravado)
      }
      if (REPASSE.indexOf(decFeriado) !== -1) {
        novoRepFeriado =
          decFeriado === 'repassar_integral'
            ? reais.feriado
            : repFeriadoGravado + (reais.feriado - saldoFeriadoGravado)
      }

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
          df.saldo_final_normal_minutos = reais.normal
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
          df.saldo_final_feriado_minutos = reais.feriado
          mudou = true
        }
      }
      // repassar_parcial: pagamento recebe o complemento para fechar a equação
      if (mudou && decNormal === 'repassar_parcial') {
        const novoPag =
          num(folha.get('saldo_pago_normal_minutos')) + (reais.normal - saldoNormalGravado)
        if (df.pago_normal_minutos !== undefined) df.pago_normal_minutos = novoPag
        if (setSeDifere(folha, 'saldo_pago_normal_minutos', novoPag)) mudou = true
      }
      if (mudou && decFeriado === 'repassar_parcial') {
        const novoPag =
          num(folha.get('saldo_pago_feriado_minutos')) + (reais.feriado - saldoFeriadoGravado)
        if (df.pago_feriado_minutos !== undefined) df.pago_feriado_minutos = novoPag
        if (setSeDifere(folha, 'saldo_pago_feriado_minutos', novoPag)) mudou = true
      }
      if (mudou) {
        try {
          folha.set('dados_fechamento', JSON.stringify(df))
        } catch (e) {
          console.log('[0294] Falha ao gravar dados_fechamento da folha ' + folha.id + ': ' + e)
          return { mudou: false, erro: 'gravacao dados_fechamento' }
        }
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0294] Falha ao gravar folha ' + folha.id + ': ' + e)
          return { mudou: false, erro: 'gravacao folha' }
        }
        console.log(
          '[0294] Folha ' +
            folha.id +
            ': repasse normal ' +
            repNormalGravado +
            ' → ' +
            novoRepNormal +
            ', feriado ' +
            repFeriadoGravado +
            ' → ' +
            novoRepFeriado,
        )
      }
      return { mudou: mudou, erro: null }
    }

    // Realinha a folha seguinte (mesmo colaborador, mês+1) se ela ainda estiver
    // aberta — folhas já fechadas mantêm seus próprios fechamentos intactos.
    function realinharFolhaSeguinte(folhaFechada) {
      const repNormal = num(folhaFechada.get('saldo_repassado_normal_minutos'))
      const repFeriado = num(folhaFechada.get('saldo_repassado_feriado_minutos'))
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
      if (STATUS_ABERTOS.indexOf(statusAtual) === -1) {
        console.log(
          '[0294] Folha seguinte ' + seg.id + ' com status ' + statusAtual + ' não realinhada',
        )
        return false
      }
      const reais = saldosReaisDaFolha(seg)
      if (reais === null) return false
      const campos = [
        ['saldo_inicial_normal_minutos', repNormal],
        ['saldo_inicial_feriado_minutos', repFeriado],
        ['saldo_normal_minutos', reais.normal],
        ['saldo_feriado_minutos', reais.feriado],
        ['saldo_horas_compensar_minutos', reais.horasCompensar],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(seg, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(seg)
          console.log('[0294] Folha seguinte ' + seg.id + ' realinhada (inicial ' + repNormal + ')')
        } catch (e) {
          console.log('[0294] Falha ao gravar folha seguinte ' + seg.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // 1) Folha alvo (Maria Júlia, L08, 11/2026) — por filtro de id, com verificação
    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter('ponto_folhas', "id = '" + FOLHA_ALVO + "'")
    } catch (e) {
      console.log('[0294] Erro ao buscar folha alvo: ' + e)
      alvo = null
    }
    if (alvo) {
      const r = corrigirRepasse(alvo)
      if (r.erro) {
        throw new Error('[0294] folha alvo ' + FOLHA_ALVO + ': ' + r.erro)
      }
      if (r.mudou) {
        realinharFolhaSeguinte(alvo)
      }
      // Verificação estrita: decisão integral exige repasse = saldo real da folha
      const dfAlvo = dadosFechamentoDa(alvo)
      const decNormalAlvo = dfAlvo ? String(dfAlvo.decisao_normal || '') : ''
      if (decNormalAlvo === 'repassar_integral') {
        const reaisAlvo = saldosReaisDaFolha(alvo)
        const repAtual = num(alvo.get('saldo_repassado_normal_minutos'))
        if (reaisAlvo && repAtual !== reaisAlvo.normal) {
          throw new Error(
            '[0294] folha alvo ' +
              FOLHA_ALVO +
              ': repasse ' +
              repAtual +
              ' ainda difere do saldo real ' +
              reaisAlvo.normal,
          )
        }
        console.log('[0294] Folha alvo verificada: repasse ' + repAtual + ' = saldo real')
      }
    } else {
      console.log('[0294] Folha alvo ' + FOLHA_ALVO + ' inexistente (banco vazio/replay) — no-op')
    }

    // 2) Varredura das demais folhas fechadas com decisão de repasse, por status
    let tocadas = 0
    const STATUS_FECHADO =
      "status = 'Aguardando assinaturas' || status = 'Fechada' || status = 'Fechada/Arquivada' || status = 'Arquivada'"
    for (let offset = 0; offset < 20000; offset += 200) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter('ponto_folhas', STATUS_FECHADO, 'created', 200, offset)
      } catch (e) {
        console.log('[0294] Falha ao buscar folhas fechadas (offset ' + offset + '): ' + e)
        break
      }
      for (let f = 0; f < folhas.length; f++) {
        try {
          if (String(folhas[f].id || '') === FOLHA_ALVO) continue
          const r = corrigirRepasse(folhas[f])
          if (r.mudou) {
            realinharFolhaSeguinte(folhas[f])
            tocadas++
          }
        } catch (e) {
          console.log('[0294] Falha na folha ' + folhas[f].id + ': ' + e)
        }
      }
      if (folhas.length < 200) break
    }
    console.log('[0294] Folhas corrigidas na varredura: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados corrigidos não são reconstruíveis) — no-op
    void app
  },
)
