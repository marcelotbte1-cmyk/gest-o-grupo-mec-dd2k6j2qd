/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0286 — Recalcular saldos de folhas FECHADAS NÃO ASSINADAS com saldo
 * divergente (fecha o pacote da destinação sobre o total acumulado).
 *
 * A 0285 cobriu só 'Em preenchimento' e 'Conferência'. Aqui entram as folhas
 * 'Fechada' e 'Aguardando assinaturas' que AINDA NÃO têm assinatura do
 * funcionário (assinatura_funcionario_cpf vazio) e nem do gerente — histórico
 * assinado permanece intocado (folhas assinadas/arquivadas NUNCA são tocadas).
 *
 * Critério idêntico à 0285 e ao card Banco de Horas do front:
 * saldo = soma de saldo_dia_minutos dos lançamentos (por eh_feriado, positivos
 * e negativos) + saldo_inicial da própria folha. Só regrava quando o valor
 * gravado diverge da soma recalculada — rodar de novo é no-op; banco vazio é
 * no-op. Folhas SEM dados_fechamento (fechadas sem destinação registrada)
 * também entram: o total recalculado é a mesma régua usada pelo bloco
 * "Destinação dos Saldos" quando não há dados_fechamento.
 *
 * JSVM (obrigatório): set('campo', valor) campo a campo — Record.set(objeto)
 * NÃO grava; sem $app.runTransaction. Falha por item não aborta o lote.
 */
migrate(
  (app) => {
    const STATUSES = ['Fechada', 'Aguardando assinaturas']
    let recalc = 0
    let falhas = 0

    for (let s = 0; s < STATUSES.length; s++) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          "status = '" + STATUSES[s] + "'",
          'created',
          500,
          0,
        )
      } catch (_) {
        folhas = []
      }
      if (!folhas || folhas.length === 0) continue

      for (let i = 0; i < folhas.length; i++) {
        const folha = folhas[i]
        if (!folha) continue
        // HISTÓRICO ASSINADO É IMUTÁVEL: pula folha com qualquer assinatura
        // eletrônica registrada (funcionário ou gerente).
        if (String(folha.getString('assinatura_funcionario_cpf') || '').trim() !== '') continue
        if (String(folha.getString('assinatura_gerente_cpf') || '').trim() !== '') continue

        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            "folha_id = '" + folha.id + "'",
            'dia_ordem',
            500,
            0,
          )
        } catch (_) {
          lancs = []
        }

        let normalMes = 0
        let feriadoMes = 0
        if (lancs && lancs.length > 0) {
          for (let j = 0; j < lancs.length; j++) {
            const l = lancs[j]
            if (!l) continue
            const sd = l.getInt('saldo_dia_minutos') || 0
            if (l.getBool('eh_feriado')) {
              feriadoMes += sd
            } else {
              normalMes += sd
            }
          }
        }

        const novoNormal = normalMes + (folha.getInt('saldo_inicial_normal_minutos') || 0)
        const novoFeriado = feriadoMes + (folha.getInt('saldo_inicial_feriado_minutos') || 0)
        const atualNormal = folha.getInt('saldo_normal_minutos') || 0
        const atualFeriado = folha.getInt('saldo_feriado_minutos') || 0

        // IDEMPOTENTE: só regrava quando diverge — rodar em banco já correto
        // não muda nada.
        if (novoNormal === atualNormal && novoFeriado === atualFeriado) continue

        folha.set('saldo_normal_minutos', novoNormal)
        folha.set('saldo_feriado_minutos', novoFeriado)
        try {
          app.save(folha)
          recalc++
        } catch (erroSave) {
          falhas++
          console.warn(
            '0286: falha ao regravar folha ' +
              folha.id +
              ': ' +
              String((erroSave && erroSave.message) || erroSave || ''),
          )
        }
      }
    }

    console.log(
      '0286: folhas fechadas não assinadas recalculadas = ' + recalc + ', falhas = ' + falhas,
    )
  },
  (app) => {
    // Reversão não destrutiva: nada a desfazer — valores anteriores não são
    // reconstituíveis e o próximo salvamento regrava os saldos.
  },
)
