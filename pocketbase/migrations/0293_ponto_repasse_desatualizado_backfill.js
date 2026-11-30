/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0293 — Repasse de saldo gravado DESATUALIZADO na efetivação do
 * fechamento mensal.
 *
 * Caso real: Maria Júlia (L08), folha 4n29h8qxminmg7r (ciclo 11/2026,
 * 26/10–25/11, jornada 440 da L08). O RH efetivou o fechamento em 30/11 com
 * decisão 'repassar_integral', mas o saldo_repassado_normal_minutos ficou
 * gravado em −12 min (valor de um momento anterior aos ajustes/recálculo da
 * folha), quando o saldo real da folha é −214 min (−03:34). Consequência: a
 * folha seguinte (12/2026) herdou saldo_inicial_normal_minutos −12 em vez de
 * −214. O bug de origem (o modal gravava repasse a partir de estado antigo do
 * saldo) é corrigido no frontend/serviço fecharFolhaPonto nesta versão — aqui
 * é o backfill dos registros.
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * 1. Folha alvo 4n29h8qxminmg7r tratada explicitamente (mesmo que o status mude).
 * 2. Varredura das folhas com dados_fechamento gravado (qualquer status fechado,
 *    incluindo 'Aguardando assinaturas', 'Fechada', 'Assinada', 'Arquivada'):
 *    para cada decisão repassar_integral/repassar_parcial, o repasse gravado
 *    (saldo_repassado_*_minutos e dados_fechamento.repassado_*_minutos) é
 *    comparado ao saldo REAL da folha na hora (soma assinada de saldo_dia por
 *    banco_tipo + saldo_inicial) — a mesma régua do banco de horas. Se difere,
 *    o repasse é regravado com o saldo real da parcela correspondente:
 *    repassar_integral → saldo total; repassar_parcial → delta aplicado ao
 *    repasse gravado, mantendo a divisão RH (pagamento recebe o complemento).
 * 3. Folhas com decisão pagar_integral/descontar ou zerar NUNCA são tocadas
 *    (restrição do usuário), nem o Banco de Horas assinado delas.
 * 4. Folha seguinte da MESMA competência subsequente (mês+1) é realinhada:
 *    saldo_inicial_* recebe o repasse corrigido e o saldo_normal/feriado é
 *    recalculado a partir dos lançamentos reais dela + o saldo inicial novo
 *    (régua 0285/0292). Folha seguinte nunca é movida para a folha de outro
 *    colaborador — filtro sempre por colaborador_id da folha fechada.
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava — sempre campo a campo com
 * set('campo', valor), padrão da 0255/0261; sem transação.
 */
migrate(
  (app) => {
    const FOLHA_ALVO = '4n29h8qxminmg7r'
    const REPASSE = ['repassar_integral', 'repassar_parcial']

    function setSeDifere(rec, campo, valor) {
      let atual = null
      try {
        atual = rec.get(campo)
      } catch (_) {
        atual = null
      }
      const valorAtual = atual === null || atual === undefined ? '' : String(atual)
      if (valorAtual !== String(valor)) {
        rec.set(campo, valor)
        return true
      }
      return false
    }

    // Saldos reais da folha na hora, a partir dos lançamentos persistidos:
    // Banco de Horas = soma assinada de saldo_dia por banco_tipo + saldo_inicial.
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
        console.log('[0293] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        lancs = []
      }
      let mesNormal = 0
      let mesFeriado = 0
      let horasCompensar = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lancs[i].get('horas_compensar_minutos')) || 0
        if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
          mesFeriado += saldoDia
        } else {
          mesNormal += saldoDia
        }
      }
      const normal = mesNormal + (Number(folha.get('saldo_inicial_normal_minutos')) || 0)
      const feriado = mesFeriado + (Number(folha.get('saldo_inicial_feriado_minutos')) || 0)
      return { normal: normal, feriado: feriado, horasCompensar: horasCompensar }
    }

    function dadosFechamentoDa(folha) {
      try {
        const bruto = folha.get('dados_fechamento')
        if (!bruto) return null
        return JSON.parse(String(bruto))
      } catch (_) {
        return null
      }
    }

    // Corrige o repasse de UMA folha. Retorna true quando algo mudou.
    function corrigirRepasse(folha) {
      const df = dadosFechamentoDa(folha)
      if (!df) return false
      const decNormal = String(df.decisao_normal || '')
      const decFeriado = String(df.decisao_feriado || '')
      if (REPASSE.indexOf(decNormal) === -1 && REPASSE.indexOf(decFeriado) === -1) {
        // pagar/descontar/zerar — nunca tocar (restrição do usuário)
        return false
      }

      const reais = saldosReaisDaFolha(folha)
      const repNormalGravado = Number(
        folha.get('saldo_repassado_normal_minutos') ?? df.repassado_normal_minutos ?? 0,
      )
      const repFeriadoGravado = Number(
        folha.get('saldo_repassado_feriado_minutos') ?? df.repassado_feriado_minutos ?? 0,
      )

      // Novo repasse por banco:
      // - repassar_integral → o saldo real daquele banco, integral.
      // - repassar_parcial → delta do saldo real aplicado ao repasse gravado
      //   (mantém a divisão do RH; o pagamento recebe o complemento, garantindo
      //   repasse + pagamento = saldo real).
      let novoRepNormal = repNormalGravado
      let novoRepFeriado = repFeriadoGravado
      if (REPASSE.indexOf(decNormal) !== -1) {
        novoRepNormal =
          decNormal === 'repassar_integral'
            ? reais.normal
            : repNormalGravado + (reais.normal - (Number(folha.get('saldo_normal_minutos')) || 0))
      }
      if (REPASSE.indexOf(decFeriado) !== -1) {
        novoRepFeriado =
          decFeriado === 'repassar_integral'
            ? reais.feriado
            : repFeriadoGravado +
              (reais.feriado - (Number(folha.get('saldo_feriado_minutos')) || 0))
      }

      // Pago regravado para fechar a equação repasse + pagamento = saldo real
      const novoPagNormal =
        decNormal === 'repassar_integral'
          ? 0
          : Number(folha.get('saldo_pago_normal_minutos') ?? df.pago_normal_minutos ?? 0) +
            (reais.normal - (Number(folha.get('saldo_normal_minutos')) || 0))
      const novoPagFeriado =
        decFeriado === 'repassar_integral'
          ? 0
          : Number(folha.get('saldo_pago_feriado_minutos') ?? df.pago_feriado_minutos ?? 0) +
            (reais.feriado - (Number(folha.get('saldo_feriado_minutos')) || 0))

      const repNormalMudou = novoRepNormal !== repNormalGravado
      const repFeriadoMudou = novoRepFeriado !== repFeriadoGravado
      if (!repNormalMudou && !repFeriadoMudou) return false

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
      if (mudou && decNormal === 'repassar_parcial') {
        if (df.pago_normal_minutos !== undefined) df.pago_normal_minutos = novoPagNormal
        if (setSeDifere(folha, 'saldo_pago_normal_minutos', novoPagNormal)) mudou = true
      }
      if (mudou && decFeriado === 'repassar_parcial') {
        if (df.pago_feriado_minutos !== undefined) df.pago_feriado_minutos = novoPagFeriado
        if (setSeDifere(folha, 'saldo_pago_feriado_minutos', novoPagFeriado)) mudou = true
      }
      if (mudou) {
        try {
          folha.set('dados_fechamento', JSON.stringify(df))
        } catch (e) {
          console.log('[0293] Falha ao gravar dados_fechamento da folha ' + folha.id + ': ' + e)
          return false
        }
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0293] Falha ao gravar folha ' + folha.id + ': ' + e)
          return false
        }
        console.log(
          '[0293] Folha ' +
            folha.id +
            ' (' +
            String(folha.getString('colaborador_id') || '') +
            '): repasse normal ' +
            repNormalGravado +
            ' → ' +
            novoRepNormal +
            ', repasse feriado ' +
            repFeriadoGravado +
            ' → ' +
            novoRepFeriado,
        )
      }
      return mudou
    }

    // Realinha a folha seguinte (mesmo colaborador, mês+1): saldo_inicial_* =
    // repasse corrigido e saldos recalculados a partir dos lançamentos dela.
    function realinharFolhaSeguinte(folhaFechada) {
      const repNormal = Number(folhaFechada.get('saldo_repassado_normal_minutos')) || 0
      const repFeriado = Number(folhaFechada.get('saldo_repassado_feriado_minutos')) || 0
      const mes = Number(folhaFechada.get('competencia_mes')) || 0
      const ano = Number(folhaFechada.get('competencia_ano')) || 0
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

      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + seg.id + "'",
          'dia_ordem',
          200,
          0,
        )
      } catch (e) {
        console.log('[0293] Falha ao buscar lancamentos da folha seguinte ' + seg.id + ': ' + e)
        return false
      }
      let mesNormal = 0
      let mesFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0
      let totalJustificado = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lancs[i].get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lancs[i].get('horas_trabalhadas_minutos')) || 0
        totalJustificado += Number(lancs[i].get('horas_justificadas_minutos')) || 0
        if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
          mesFeriado += saldoDia
        } else {
          mesNormal += saldoDia
        }
      }
      const campos = [
        ['saldo_inicial_normal_minutos', repNormal],
        ['saldo_inicial_feriado_minutos', repFeriado],
        ['saldo_normal_minutos', mesNormal + repNormal],
        ['saldo_feriado_minutos', mesFeriado + repFeriado],
        ['saldo_horas_compensar_minutos', horasCompensar],
        ['total_horas_trabalhadas_minutos', totalTrabalhado],
        ['total_horas_justificadas_minutos', totalJustificado],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(seg, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(seg)
          console.log('[0293] Folha seguinte ' + seg.id + ' realinhada (inicial ' + repNormal + ')')
        } catch (e) {
          console.log('[0293] Falha ao gravar folha seguinte ' + seg.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // 1) Folha alvo (Maria Júlia, L08, 11/2026) — tratada mesmo se o status mudar
    try {
      const alvo = app.findRecordById('ponto_folhas', FOLHA_ALVO)
      if (corrigirRepasse(alvo)) {
        realinharFolhaSeguinte(alvo)
      }
    } catch (e) {
      console.log('[0293] Folha alvo ' + FOLHA_ALVO + ' não encontrada: ' + e)
    }

    // 2) Varredura das folhas com fechamento gravado (repasse integral/parcial)
    let tocadas = 0
    let folhas = []
    try {
      folhas = app.findRecordsByFilter('ponto_folhas', "dados_fechamento != ''", 'created', 500, 0)
    } catch (e) {
      console.log('[0293] Falha ao buscar folhas fechadas: ' + e)
      folhas = []
    }
    for (let f = 0; f < folhas.length; f++) {
      try {
        const idAlvo = String(folhas[f].id || '')
        if (idAlvo === FOLHA_ALVO) continue
        if (corrigirRepasse(folhas[f])) {
          realinharFolhaSeguinte(folhas[f])
          tocadas++
        }
      } catch (e) {
        console.log('[0293] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0293] Folhas corrigidas no total: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados corrigidos não são reconstruíveis) — no-op
  },
)
