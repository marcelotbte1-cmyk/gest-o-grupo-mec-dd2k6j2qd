/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0291 — Férias por período gravadas no BANCO (caso Leonardo L07).
 *
 * Causa raiz: autoMarcarFeriasNaGrade (front) ajustava tipo_dia APENAS no
 * estado da tela — folhas 11/2026 e 12/2026 tinham dias dentro de
 * ferias_periodos gravados como 'trabalho' em branco com débito 480/240,
 * inconsistência 'dia_vencido_sem_preenchimento' e
 * saldo_horas_compensar_minutos inflado (2640).
 *
 * Regra (para FOLHAS ABERTAS — 'Em preenchimento' e 'Conferência' apenas;
 * fechadas/assinadas/arquivadas ficam intocadas):
 * - todo dia dentro de ferias_periodos do colaborador (periodo1/2/3,
 *   início/fim inclusivos, QUALQUER situacao — o caso real está 'Dentro do
 *   prazo') vira tipo_dia='ferias', eh_folga=true, justificativa 'Férias',
 *   batidas zeradas, debito/horas_compensar/saldo_dia 0, inconsistencias '[]';
 * - dia que JÁ TEM entrada E saída reais é PRESERVADO (trabalhou durante
 *   férias — o front alerta para revisão);
 * - após marcar, saldos da folha recompostos dos lançamentos (mesma régua da
 *   0285/ponto_batch: soma saldo_dia por eh_feriado + saldo_inicial;
 *   horas_compensar somado dos dias).
 *
 * JSVM: set('campo', valor) campo a campo; sem runTransaction. Idempotente:
 * dias já 'ferias' pulados; banco vazio é no-op.
 */
migrate(
  (app) => {
    const STATUSES = ['Em preenchimento', 'Conferência']
    let folhasAjustadas = 0
    let diasMarcados = 0
    let folhasRecalc = 0
    let falhas = 0

    function periodoDatasDoColaborador(colabId) {
      const mapa = {}
      try {
        const periodos = app.findRecordsByFilter(
          'ferias_periodos',
          "colaborador_id = '" + colabId + "'",
          '',
          50,
          0,
        )
        for (let p = 0; p < periodos.length; p++) {
          const per = periodos[p]
          for (let n = 1; n <= 3; n++) {
            const ini = String(per.getString('periodo' + n + '_inicio') || '').split(/[T\s]/)[0]
            const fim = String(per.getString('periodo' + n + '_fim') || '').split(/[T\s]/)[0]
            if (ini && fim && fim >= ini) {
              let cursor = new Date(ini + 'T12:00:00Z')
              const dtFim = new Date(fim + 'T12:00:00Z')
              while (cursor.getTime() <= dtFim.getTime()) {
                const y = cursor.getUTCFullYear()
                const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
                const d = String(cursor.getUTCDate()).padStart(2, '0')
                mapa[y + '-' + m + '-' + d] = true
                cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
              }
            }
          }
        }
      } catch (errPer) {
        console.warn(
          '0291: falha ao ler ferias_periodos de ' + colabId + ': ' + String(errPer || ''),
        )
      }
      return mapa
    }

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
        const colabId = String(folha.getString('colaborador_id') || '')
        if (!colabId) continue
        const datasFerias = periodoDatasDoColaborador(colabId)
        const totalDatas = Object.keys(datasFerias).length
        if (totalDatas === 0) continue

        // Só regrava a folha quando algum dia do CICLO dela cai num período
        // (evita consultar lançamentos de folhas sem férias).
        let folhaTocaFerias = false
        try {
          const pIni = String(folha.getString('periodo_inicio') || '').split(/[T\s]/)[0]
          const pFim = String(folha.getString('periodo_fim') || '').split(/[T\s]/)[0]
          if (pIni && pFim) {
            let c = new Date(pIni + 'T12:00:00Z')
            const cf = new Date(pFim + 'T12:00:00Z')
            while (c.getTime() <= cf.getTime()) {
              const y = c.getUTCFullYear()
              const m = String(c.getUTCMonth() + 1).padStart(2, '0')
              const d = String(c.getUTCDate()).padStart(2, '0')
              if (datasFerias[y + '-' + m + '-' + d]) {
                folhaTocaFerias = true
                break
              }
              c = new Date(c.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        } catch (_) {}
        if (!folhaTocaFerias) continue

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

        let mudou = false
        if (lancs && lancs.length > 0) {
          for (let j = 0; j < lancs.length; j++) {
            const l = lancs[j]
            if (!l) continue
            const data = String(l.getString('data') || '').split(/[T\s]/)[0]
            if (!data || !datasFerias[data]) continue
            if (String(l.getString('tipo_dia') || '') === 'ferias') continue

            const temEntrada = String(l.getString('entrada') || '').trim() !== ''
            const temSaida = String(l.getString('saida') || '').trim() !== ''
            if (temEntrada && temSaida) continue // trabalhou durante férias: preserva e o front alerta

            l.set('tipo_dia', 'ferias')
            l.set('eh_folga', true)
            l.set('entrada', '')
            l.set('intervalo1_saida', '')
            l.set('intervalo1_retorno', '')
            l.set('intervalo2_saida', '')
            l.set('intervalo2_retorno', '')
            l.set('saida', '')
            l.set('horas_trabalhadas_minutos', 0)
            l.set('jornada_prevista_minutos', 0)
            l.set('credito_minutos', 0)
            l.set('debito_minutos', 0)
            l.set('saldo_dia_minutos', 0)
            l.set('horas_compensar_minutos', 0)
            l.set('horas_justificadas_minutos', 0)
            l.set('inconsistencias', '[]')
            l.set('justificativa', 'Férias')
            try {
              app.save(l)
              mudou = true
              diasMarcados++
            } catch (erroDia) {
              falhas++
              console.warn(
                '0291: falha ao gravar dia ' +
                  l.id +
                  ' (' +
                  data +
                  '): ' +
                  String((erroDia && erroDia.message) || erroDia || ''),
              )
            }
          }
        }

        // Recompor saldos da folha (mesma régua da 0285/ponto_batch), só quando
        // algo mudou ou o saldo_horas_compensar está divergente dos dias.
        try {
          let normalMes = 0
          let feriadoMes = 0
          let compensar = 0
          let trabalhado = 0
          let justificado = 0
          let recarrega = lancs
          if (mudou) {
            try {
              recarrega = app.findRecordsByFilter(
                'ponto_lancamentos_diarios',
                "folha_id = '" + folha.id + "'",
                'dia_ordem',
                500,
                0,
              )
            } catch (_) {
              recarrega = lancs
            }
          }
          if (recarrega && recarrega.length > 0) {
            for (let j = 0; j < recarrega.length; j++) {
              const l = recarrega[j]
              if (!l) continue
              const sd = l.getInt('saldo_dia_minutos') || 0
              if (l.getBool('eh_feriado')) {
                feriadoMes += sd
              } else {
                normalMes += sd
              }
              compensar += l.getInt('horas_compensar_minutos') || 0
              trabalhado += l.getInt('horas_trabalhadas_minutos') || 0
              justificado += l.getInt('horas_justificadas_minutos') || 0
            }
          }
          const compensarAtual = folha.getInt('saldo_horas_compensar_minutos') || 0
          if (mudou || compensarAtual !== compensar) {
            folha.set(
              'saldo_normal_minutos',
              normalMes + (folha.getInt('saldo_inicial_normal_minutos') || 0),
            )
            folha.set(
              'saldo_feriado_minutos',
              feriadoMes + (folha.getInt('saldo_inicial_feriado_minutos') || 0),
            )
            folha.set('saldo_horas_compensar_minutos', compensar)
            folha.set('total_horas_trabalhadas_minutos', trabalhado)
            folha.set('total_horas_justificadas_minutos', justificado)
            app.save(folha)
            folhasRecalc++
            if (mudou) folhasAjustadas++
          }
        } catch (erroSaldo) {
          falhas++
          console.warn(
            '0291: falha ao regravar saldos da folha ' +
              folha.id +
              ': ' +
              String((erroSaldo && erroSaldo.message) || erroSaldo || ''),
          )
        }
      }
    }

    console.log(
      '0291: folhas com férias gravadas = ' +
        folhasAjustadas +
        ', dias marcados = ' +
        diasMarcados +
        ', folhas recalculadas = ' +
        folhasRecalc +
        ', falhas = ' +
        falhas,
    )
  },
  (app) => {
    // Reversão não destrutiva: dias marcados como 'ferias' permanecem (o estado
    // anterior 'trabalho' em branco com débito era justamente o erro corrigido).
  },
)
