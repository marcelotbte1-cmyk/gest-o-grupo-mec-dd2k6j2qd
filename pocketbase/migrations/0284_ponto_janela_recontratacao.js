// MIGRAÇÃO 0284 — JANELA DE CONTRATO COM RECONTRATAÇÃO (folha de ponto).
//
// Correção do bug do bloqueio indevido de colaborador RECONTRATADO: a folha de
// ponto considerava 'fora do contrato' todo dia posterior à data_rescisao do
// PRIMEIRO contrato que tivesse esse campo na ordenação -data_inicio — mesmo
// quando esse contrato era Rescindido/Inativo e já substituído por um contrato
// Ativo SEM data_rescisao. Caso real: Thaynara Heloyze Cesar da Cruz
// (9o355dbhzsgops6), contrato antigo rescindido em 20/10/2026 + contrato novo
// Ativo — os dias posteriores a 20/10 nasciam zerados ('Fora do contrato').
//
// A partir desta migração (espelhada em ponto_bloqueio.js e pontoJanelaContrato.ts):
// a rescisão só vale se vier do CONTRATO VIGENTE (Ativo/Prorrogado/Efetivado);
// sem contrato vigente, mantém o comportamento anterior.
//
// Efeito (idempotente, roda vazio em base nova):
// 1) Recalcula a janela de TODOS os colaboradores com contrato vigente sem
//    rescisão e LIMPA a marcação 'Fora do contrato: após a rescisão' dos dias
//    posteriores à rescisão antiga — devolve tipo_dia 'trabalho'.
// 2) Limpa o mesmo falso aviso 'antes da admissão' quando a admissão do contrato
//    vigente for anterior (dias anteriores à admissão antiga que já eram do contrato).
// 3) Recalcula os saldos das folhas tocadas (mesmo critério da 0261/0254).
migrate(
  (app) => {
    const VIGENTES = { Ativo: true, Prorrogado: true, Efetivado: true }

    const soData = (v) => String(v || '').split(/[T\s]/)[0]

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

    // Janela RECALCULADA: rescisão só do contrato vigente.
    function janelaRecalculada(colabId) {
      const janela = { admissao: '', rescisao: '' }
      if (!colabId) return janela
      let colab = null
      try {
        colab = app.findRecordById('colaboradores', colabId)
      } catch (_) {}
      if (colab) {
        janela.admissao = soData(colab.getString('data_admissao'))
        janela.rescisao = soData(colab.getString('data_rescisao'))
      }
      let contratos = []
      try {
        contratos = app.findRecordsByFilter(
          'contratos_trabalho',
          "colaborador_id = '" + colabId + "' && excluido_em = ''",
          '-data_inicio',
          20,
          0,
        )
      } catch (_) {}
      let temVigente = false
      let rescisaoVigente = ''
      let admissaoContrato = ''
      for (let i = 0; i < contratos.length; i++) {
        const sit = String(contratos[i].getString('situacao') || '').trim()
        const ini = soData(contratos[i].getString('data_inicio'))
        if (!admissaoContrato && ini) admissaoContrato = ini
        if (VIGENTES[sit]) {
          temVigente = true
          if (!rescisaoVigente) rescisaoVigente = soData(contratos[i].getString('data_rescisao'))
        }
      }
      // Contrato vigente SEM data_rescisao e colaborador SEM data_rescisao própria:
      // recontratado — a rescisão antiga não bloqueia mais nada.
      if (temVigente && !rescisaoVigente && !janela.rescisao) {
        janela.rescisao = ''
      }
      // Vigente com rescisão própria vale; sem vigente, comportamento legado.
      if (temVigente && rescisaoVigente && !janela.rescisao) {
        janela.rescisao = rescisaoVigente
      }
      if (!janela.admissao) janela.admissao = admissaoContrato
      return janela
    }

    // Devolve o dia ao estado 'trabalho' com os limites de jornada do regime
    // (jornada_prevista do dia legítimo do ciclo: recalcular pelo valor que o
    // próprio dia tinha ANTES de ser zerado é impossível — por isso usa o
    // jornada_prevista_minutos legível: dias zerados ficaram com 0).
    // O recálculo real dos campos derivados (saldo) é feito pela soma dos dias
    // não-zerados + zerado aqui em 0, igual ao fechamento.
    function restaurarDia(lanc, janela) {
      const data = soData(lanc.getString('data'))
      let mudou = false

      const foraRescisaoAntiga =
        janela.rescisaoAntiga && data && data > janela.rescisaoAntiga ? true : false
      const foraAdmissaoAntiga = janela.admissaoAntiga && data && data < janela.admissaoAntiga

      const marcaRescisao = 'Fora do contrato: após a rescisão (' + janela.rescisaoAntigaFmt + ')'
      const marcaAdmissao = 'Fora do contrato: antes da admissão (' + janela.admissaoAntigaFmt + ')'

      if (!foraRescisaoAntiga && !foraAdmissaoAntiga) return false
      // Com a janela recalculada o dia passa a ser DENTRO do contrato.
      if (foraRescisaoAntiga && janela.rescisao && data > janela.rescisao) return false
      if (foraAdmissaoAntiga && janela.admissao && data < janela.admissao) return false

      const just = String(lanc.getString('justificativa') || '')
      const marcouRescisao = just.indexOf(marcaRescisao) === 0
      const marcouAdmissao = just.indexOf(marcaAdmissao) === 0
      if (!marcouRescisao && !marcouAdmissao) return false
      if (String(lanc.getString('tipo_dia') || '') !== 'afastado') return false

      mudou = setSeDifere(lanc, 'tipo_dia', 'trabalho') || mudou
      mudou = setSeDifere(lanc, 'eh_folga', false) || mudou
      mudou = setSeDifere(lanc, 'justificativa', '') || mudou
      // inconsistencias (JSON): a zerada já grava '[]' — não mexer aqui (JSVM não
      // aceita objeto/array em Record.set e o campo já está vazio no dia zerado).

      // Jornada prevista: repõe a jornada padrão do dia de trabalho do ciclo.
      // Regra CMV/lojas: rua 480 min, jornada 6h 360 min, 440 (L08) — o valor
      // correto por colaborador vem do campo jornada_prevista dos dias legítimos
      // da MESMA folha.
      if (janela.jornadaPadraoMinutos > 0) {
        mudou = setSeDifere(lanc, 'jornada_prevista_minutos', janela.jornadaPadraoMinutos) || mudou
      }

      if (mudou) {
        try {
          app.save(lanc)
        } catch (e) {
          console.log('[0284] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    function jornadaPadraoDaFolha(folhaId) {
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + folhaId + "' && tipo_dia = 'trabalho'",
          '',
          50,
          0,
        )
      } catch (_) {
        return 0
      }
      const contagem = {}
      for (let i = 0; i < lancs.length; i++) {
        const j = Number(lancs[i].get('jornada_prevista_minutos')) || 0
        if (j > 0) contagem[j] = (contagem[j] || 0) + 1
      }
      let melhor = 0
      let melhorQtd = 0
      for (const k in contagem) {
        if (contagem[k] > melhorQtd) {
          melhor = Number(k)
          melhorQtd = contagem[k]
        }
      }
      return melhor
    }

    function recalcularSaldos(folha) {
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
        console.log('[0284] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return
      }
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lancs[i].get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lancs[i].get('horas_trabalhadas_minutos')) || 0
        if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
          saldoFeriado += saldoDia
        } else {
          saldoNormal += saldoDia
        }
      }
      const campos = [
        [
          'saldo_normal_minutos',
          saldoNormal + (Number(folha.get('saldo_inicial_normal_minutos')) || 0),
        ],
        [
          'saldo_feriado_minutos',
          saldoFeriado + (Number(folha.get('saldo_inicial_feriado_minutos')) || 0),
        ],
        ['saldo_horas_compensar_minutos', horasCompensar],
        ['total_horas_trabalhadas_minutos', totalTrabalhado],
      ]
      for (let c = 0; c < campos.length; c++) {
        setSeDifere(folha, campos[c][0], campos[c][1])
      }
      try {
        app.save(folha)
      } catch (e) {
        console.log('[0284] Falha ao gravar folha ' + folha.id + ': ' + e)
      }
    }

    // Janela ANTERIOR (comportamento legado): primeira rescisão no -data_inicio,
    // independente de situação — é ela que gerou a marcação errada.
    function janelaAntiga(colabId) {
      const j = { admissao: '', rescisao: '' }
      if (!colabId) return j
      try {
        const colab = app.findRecordById('colaboradores', colabId)
        j.admissao = soData(colab.getString('data_admissao'))
        j.rescisao = soData(colab.getString('data_rescisao'))
      } catch (_) {}
      if (!j.admissao || !j.rescisao) {
        try {
          const contratos = app.findRecordsByFilter(
            'contratos_trabalho',
            "colaborador_id = '" + colabId + "' && excluido_em = ''",
            '-data_inicio',
            20,
            0,
          )
          for (let i = 0; i < contratos.length; i++) {
            if (!j.admissao) j.admissao = soData(contratos[i].getString('data_inicio'))
            if (!j.rescisao) j.rescisao = soData(contratos[i].getString('data_rescisao'))
          }
        } catch (_) {}
      }
      return j
    }

    // 2) Folha da Thaynara (caso real do bug) mesmo se o status mudar depois.
    function tratarFolha(folha, janelaNova, janelaVelha) {
      const colabId = String(folha.getString('colaborador_id') || '')
      if (!colabId) return { restaurados: 0 }
      const jornadaPadrao = jornadaPadraoDaFolha(folha.id)
      const ctx = {
        admissaoAntiga: janelaVelha.admissao,
        rescisaoAntiga: janelaVelha.rescisao,
        admissaoAntigaFmt: (janelaVelha.admissao || '').split('-').reverse().slice(0, 2).join('/'),
        rescisaoAntigaFmt: (janelaVelha.rescisao || '').split('-').reverse().slice(0, 2).join('/'),
        jornadaPadraoMinutos: jornadaPadrao,
      }
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + folha.id + "' && tipo_dia = 'afastado'",
          'data',
          200,
          0,
        )
      } catch (e) {
        console.log('[0284] Falha ao buscar afastados da folha ' + folha.id + ': ' + e)
        return { restaurados: 0 }
      }
      let restaurados = 0
      for (let i = 0; i < lancs.length; i++) {
        if (restaurarDia(lancs[i], ctx, janelaNova)) restaurados++
      }
      if (restaurados > 0) {
        recalcularSaldos(folha)
      }
      return { restaurados: restaurados }
    }

    // Percurso: todas as folhas Em preenchimento/Aberta de colaboradores cuja
    // janela MUDOU com a nova regra (contrato vigente sem rescisão).
    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        'status = "Em preenchimento" || status = "Aberta"',
        '',
        500,
        0,
      )
    } catch (e) {
      console.log('[0284] Falha ao buscar folhas: ' + e)
      return
    }

    let folhasTocadas = 0
    let diasRestaurados = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const folha = folhas[f]
        const colabId = String(folha.getString('colaborador_id') || '')
        if (!colabId) continue
        const velha = janelaAntiga(colabId)
        const nova = janelaRecalculada(colabId)
        if (!velha.rescisao) continue
        if (nova.rescisao === velha.rescisao) continue
        const r = tratarFolha(folha, nova, velha)
        if (r.restaurados > 0) {
          folhasTocadas++
          diasRestaurados += r.restaurados
          console.log(
            '[0284] Folha ' +
              folha.id +
              ' (' +
              colabId +
              '): ' +
              r.restaurados +
              ' dias restaurados' +
              ' (rescisao antiga ' +
              (velha.rescisao || '—') +
              ' -> nova ' +
              (nova.rescisao || '—') +
              ')',
          )
        }
      } catch (e) {
        console.log('[0284] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log(
      '[0284] Folhas corrigidas: ' + folhasTocadas + ', dias restaurados: ' + diasRestaurados,
    )
  },
  (app) => {
    // down: irreversível por design (dados restaurados não são reconstruíveis) — no-op
  },
)
