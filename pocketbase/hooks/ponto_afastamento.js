/**
 * Hook de Afastamento e Retorno de Afastamento na Folha de Ponto.
 *
 * Dispara quando:
 *   Um registro da collection 'colaborador_movimentacoes' é CRIADO ou EDITADO
 *   (onRecordAfterCreateSuccess / onRecordAfterUpdateSuccess)
 *   com tipo 'Afastamento' ou 'Retorno de afastamento'.
 *
 * Regras:
 * 1. Ao CRIAR/EDITAR movimentação tipo 'Afastamento':
 *    - Realinhar IMEDIATAMENTE as folhas com status 'Em preenchimento' do colaborador.
 *    - Marcar tipo_dia = 'afastado' em todos os dias ESTRITAMENTE APÓS a data_vigencia (dia seguinte em diante: data > data_vigencia).
 *    - Justificativa do lançamento diário recebe o motivo do afastamento.
 *    - Limpa batidas (entrada, intervalos, saida = ''), zera horas_trabalhadas_minutos = 0,
 *      jornada_prevista_minutos = 0, credito_minutos = 0, debito_minutos = 0,
 *      saldo_dia_minutos = 0, horas_compensar_minutos = 0, eh_folga = false, inconsistencias = '[]'.
 *    - NUNCA tocar em folhas com status Conferida, Fechada ou Aguardando assinaturas.
 *
 * 2. Ao registrar/editar movimentação 'Retorno de afastamento':
 *    - Localiza as folhas 'Em preenchimento' do colaborador.
 *    - Para todos os dias com data >= data_vigencia (da data de retorno em diante):
 *      se o dia estava como 'afastado', restaura para o padrão da escala do colaborador:
 *      * Se dia_semana === 'DOM' -> tipo_dia = 'folga', eh_folga = true
 *      * Caso contrário -> tipo_dia = 'trabalho', eh_folga = false
 *      * Limpa justificativa do afastamento
 *    - NUNCA tocar em folhas com status Conferida, Fechada ou Aguardando assinaturas.
 *
 * 3. Após atualizar lançamentos diários de uma folha, recalcular totais e saldos da folha mestre:
 *    - total_horas_trabalhadas_minutos
 *    - saldo_normal_minutos (saldo_inicial_normal_minutos + soma saldos normais)
 *    - saldo_feriado_minutos (saldo_inicial_feriado_minutos + soma saldos feriados)
 *    - saldo_horas_compensar_minutos
 *
 * 4. Registrar auditoria detalhada na collection 'auditoria' (entidade: 'ponto_folhas').
 *
 * NOTA POCKETBASE JSVM: Executar a lógica de forma autocontida sem funções no top-level.
 */

onRecordAfterCreateSuccess((e) => {
  try {
    const tipo = e.record.getString('tipo')
    if (tipo !== 'Afastamento' && tipo !== 'Retorno de afastamento') {
      e.next()
      return
    }

    const app = e.app
    const colabId = e.record.getString('colaborador_id')
    const dataVigencia = e.record.getString('data_vigencia')
    const motivo = e.record.getString('motivo') || ''
    const movId = e.record.id

    if (!colabId || !dataVigencia) {
      e.next()
      return
    }

    const dataVigApenas = dataVigencia.split(/[T\s]/)[0]

    // Responsável para auditoria
    let respId = e.record.getString('responsavel_id')
    if (!respId && e.auth) {
      respId = e.auth.id
    }
    if (!respId) {
      try {
        const adminUsers = app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (adminUsers && adminUsers.length > 0) respId = adminUsers[0].id
      } catch (_) {}
    }

    let colabNome = 'Colaborador'
    try {
      const c = app.findRecordById('colaboradores', colabId)
      if (c) colabNome = c.getString('nome_completo') || 'Colaborador'
    } catch (_) {}

    // Buscar folhas 'Em preenchimento' do colaborador (nunca tocar em Conferidas/Fechadas/Aguardando assinaturas)
    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
        '-competencia_ano,-competencia_mes',
        50,
        0,
      )
    } catch (errBusca) {
      console.warn(`[HOOK AFASTAMENTO] Erro ao buscar folhas de ${colabId}:`, errBusca)
    }

    const auditCol = app.findCollectionByNameOrId('auditoria')
    const justificativaAfastamento = motivo ? `Afastamento: ${motivo}` : 'Afastamento'

    for (let f = 0; f < folhas.length; f++) {
      const folha = folhas[f]
      const folhaId = folha.id
      const compAno = folha.getInt('competencia_ano')
      const compMes = folha.getInt('competencia_mes')

      // Buscar todos os lançamentos diários da folha
      let lancamentos = []
      try {
        lancamentos = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          `folha_id = "${folhaId}"`,
          'dia_ordem',
          50,
          0,
        )
      } catch (errL) {
        console.warn(`[HOOK AFASTAMENTO] Erro ao buscar lancamentos da folha ${folhaId}:`, errL)
        continue
      }

      let alterouAlgum = false
      let totalDiasAlterados = 0

      for (let l = 0; l < lancamentos.length; l++) {
        const lanc = lancamentos[l]
        const dataLanc = (lanc.getString('data') || '').split(/[T\s]/)[0]
        if (!dataLanc) continue

        if (tipo === 'Afastamento') {
          // ESTRITAMENTE APÓS a data_vigencia (dia seguinte em diante)
          if (dataLanc > dataVigApenas) {
            lanc.set('tipo_dia', 'afastado')
            lanc.set('justificativa', justificativaAfastamento)
            lanc.set('entrada', '')
            lanc.set('intervalo1_saida', '')
            lanc.set('intervalo1_retorno', '')
            lanc.set('intervalo2_saida', '')
            lanc.set('intervalo2_retorno', '')
            lanc.set('saida', '')
            lanc.set('horas_trabalhadas_minutos', 0)
            lanc.set('jornada_prevista_minutos', 0)
            lanc.set('credito_minutos', 0)
            lanc.set('debito_minutos', 0)
            lanc.set('saldo_dia_minutos', 0)
            lanc.set('horas_compensar_minutos', 0)
            lanc.set('eh_folga', false)
            lanc.set('inconsistencias', '[]')
            app.save(lanc)
            alterouAlgum = true
            totalDiasAlterados++
          }
        } else if (tipo === 'Retorno de afastamento') {
          // A partir da data de retorno (dataLanc >= dataVigApenas)
          if (dataLanc >= dataVigApenas) {
            const tipoAtual = lanc.getString('tipo_dia')
            // Se estava marcado como afastado, restaura para o padrão da escala
            if (tipoAtual === 'afastado') {
              const diaSemana = lanc.getString('dia_semana')
              const ehDom = diaSemana === 'DOM'
              lanc.set('tipo_dia', ehDom ? 'folga' : 'trabalho')
              lanc.set('eh_folga', ehDom)
              lanc.set('justificativa', '')
              lanc.set('horas_trabalhadas_minutos', 0)
              lanc.set('jornada_prevista_minutos', 0)
              lanc.set('credito_minutos', 0)
              lanc.set('debito_minutos', 0)
              lanc.set('saldo_dia_minutos', 0)
              lanc.set('horas_compensar_minutos', 0)
              lanc.set('inconsistencias', '[]')
              app.save(lanc)
              alterouAlgum = true
              totalDiasAlterados++
            }
          }
        }
      }

      if (alterouAlgum) {
        // Recalcular totais da folha
        let saldoNormalLancamentos = 0
        let saldoFeriadoLancamentos = 0
        let saldoHorasCompensar = 0
        let totalHorasTrab = 0

        // Recarrega todos os lançamentos atualizados da folha
        const lancsRecarregados = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          `folha_id = "${folhaId}"`,
          'dia_ordem',
          50,
          0,
        )

        for (let k = 0; k < lancsRecarregados.length; k++) {
          const lItem = lancsRecarregados[k]
          const saldo = lItem.getInt('saldo_dia_minutos') || 0
          const bTipo = lItem.getString('banco_tipo')
          totalHorasTrab += lItem.getInt('horas_trabalhadas_minutos') || 0
          saldoHorasCompensar += lItem.getInt('horas_compensar_minutos') || 0

          if (bTipo === 'feriado') {
            saldoFeriadoLancamentos += saldo
          } else {
            saldoNormalLancamentos += saldo
          }
        }

        const saldoInicialNormal = folha.getInt('saldo_inicial_normal_minutos') || 0
        const saldoInicialFeriado = folha.getInt('saldo_inicial_feriado_minutos') || 0

        folha.set('total_horas_trabalhadas_minutos', totalHorasTrab)
        folha.set('saldo_normal_minutos', saldoInicialNormal + saldoNormalLancamentos)
        folha.set('saldo_feriado_minutos', saldoInicialFeriado + saldoFeriadoLancamentos)
        folha.set('saldo_horas_compensar_minutos', saldoHorasCompensar)
        app.save(folha)

        console.log(
          `[HOOK AFASTAMENTO] Folha ${folhaId} (${compMes}/${compAno}) de ${colabNome}: ${totalDiasAlterados} dia(s) realinhado(s) (${tipo}).`,
        )

        // Registrar auditoria
        if (auditCol && respId) {
          try {
            const audit = new Record(auditCol)
            audit.set('usuario_id', respId)
            audit.set('entidade', 'ponto_folhas')
            audit.set('registro_id', folhaId)
            audit.set(
              'campo',
              tipo === 'Afastamento' ? 'AFASTAMENTO AUTOMÁTICO' : 'RETORNO DE AFASTAMENTO',
            )
            audit.set('valor_anterior', '')
            audit.set(
              'valor_novo',
              JSON.stringify({
                tipo_movimentacao: tipo,
                movimentacao_id: movId,
                data_vigencia: dataVigApenas,
                motivo: motivo,
                total_dias_alterados: totalDiasAlterados,
              }),
            )
            audit.set(
              'justificativa',
              `${tipo} de ${colabNome} em ${dataVigApenas}: ${totalDiasAlterados} dias ajustados na folha ${compMes}/${compAno}. Motivo: ${motivo || 'Sem motivo informado'}.`,
            )
            app.save(audit)
          } catch (errAud) {
            console.warn('[HOOK AFASTAMENTO] Falha ao gravar auditoria:', errAud)
          }
        }
      }
    }
  } catch (err) {
    console.warn('[HOOK AFASTAMENTO] Erro em onRecordAfterCreateSuccess:', err)
  }
  e.next()
}, 'colaborador_movimentacoes')

onRecordAfterUpdateSuccess((e) => {
  try {
    const tipo = e.record.getString('tipo')
    if (tipo !== 'Afastamento' && tipo !== 'Retorno de afastamento') {
      e.next()
      return
    }

    const app = e.app
    const colabId = e.record.getString('colaborador_id')
    const dataVigencia = e.record.getString('data_vigencia')
    const motivo = e.record.getString('motivo') || ''
    const movId = e.record.id

    if (!colabId || !dataVigencia) {
      e.next()
      return
    }

    const dataVigApenas = dataVigencia.split(/[T\s]/)[0]

    let respId = e.record.getString('responsavel_id')
    if (!respId && e.auth) {
      respId = e.auth.id
    }
    if (!respId) {
      try {
        const adminUsers = app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (adminUsers && adminUsers.length > 0) respId = adminUsers[0].id
      } catch (_) {}
    }

    let colabNome = 'Colaborador'
    try {
      const c = app.findRecordById('colaboradores', colabId)
      if (c) colabNome = c.getString('nome_completo') || 'Colaborador'
    } catch (_) {}

    // Buscar folhas 'Em preenchimento'
    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
        '-competencia_ano,-competencia_mes',
        50,
        0,
      )
    } catch (errBusca) {
      console.warn(`[HOOK AFASTAMENTO] Erro ao buscar folhas de ${colabId}:`, errBusca)
    }

    const auditCol = app.findCollectionByNameOrId('auditoria')
    const justificativaAfastamento = motivo ? `Afastamento: ${motivo}` : 'Afastamento'

    for (let f = 0; f < folhas.length; f++) {
      const folha = folhas[f]
      const folhaId = folha.id
      const compAno = folha.getInt('competencia_ano')
      const compMes = folha.getInt('competencia_mes')

      let lancamentos = []
      try {
        lancamentos = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          `folha_id = "${folhaId}"`,
          'dia_ordem',
          50,
          0,
        )
      } catch (errL) {
        console.warn(`[HOOK AFASTAMENTO] Erro ao buscar lancamentos da folha ${folhaId}:`, errL)
        continue
      }

      let alterouAlgum = false
      let totalDiasAlterados = 0

      for (let l = 0; l < lancamentos.length; l++) {
        const lanc = lancamentos[l]
        const dataLanc = (lanc.getString('data') || '').split(/[T\s]/)[0]
        if (!dataLanc) continue

        if (tipo === 'Afastamento') {
          // Estritamente após a data_vigencia
          if (dataLanc > dataVigApenas) {
            lanc.set('tipo_dia', 'afastado')
            lanc.set('justificativa', justificativaAfastamento)
            lanc.set('entrada', '')
            lanc.set('intervalo1_saida', '')
            lanc.set('intervalo1_retorno', '')
            lanc.set('intervalo2_saida', '')
            lanc.set('intervalo2_retorno', '')
            lanc.set('saida', '')
            lanc.set('horas_trabalhadas_minutos', 0)
            lanc.set('jornada_prevista_minutos', 0)
            lanc.set('credito_minutos', 0)
            lanc.set('debito_minutos', 0)
            lanc.set('saldo_dia_minutos', 0)
            lanc.set('horas_compensar_minutos', 0)
            lanc.set('eh_folga', false)
            lanc.set('inconsistencias', '[]')
            app.save(lanc)
            alterouAlgum = true
            totalDiasAlterados++
          }
        } else if (tipo === 'Retorno de afastamento') {
          // A partir da data de retorno
          if (dataLanc >= dataVigApenas) {
            const tipoAtual = lanc.getString('tipo_dia')
            if (tipoAtual === 'afastado') {
              const diaSemana = lanc.getString('dia_semana')
              const ehDom = diaSemana === 'DOM'
              lanc.set('tipo_dia', ehDom ? 'folga' : 'trabalho')
              lanc.set('eh_folga', ehDom)
              lanc.set('justificativa', '')
              lanc.set('horas_trabalhadas_minutos', 0)
              lanc.set('jornada_prevista_minutos', 0)
              lanc.set('credito_minutos', 0)
              lanc.set('debito_minutos', 0)
              lanc.set('saldo_dia_minutos', 0)
              lanc.set('horas_compensar_minutos', 0)
              lanc.set('inconsistencias', '[]')
              app.save(lanc)
              alterouAlgum = true
              totalDiasAlterados++
            }
          }
        }
      }

      if (alterouAlgum) {
        let saldoNormalLancamentos = 0
        let saldoFeriadoLancamentos = 0
        let saldoHorasCompensar = 0
        let totalHorasTrab = 0

        const lancsRecarregados = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          `folha_id = "${folhaId}"`,
          'dia_ordem',
          50,
          0,
        )

        for (let k = 0; k < lancsRecarregados.length; k++) {
          const lItem = lancsRecarregados[k]
          const saldo = lItem.getInt('saldo_dia_minutos') || 0
          const bTipo = lItem.getString('banco_tipo')
          totalHorasTrab += lItem.getInt('horas_trabalhadas_minutos') || 0
          saldoHorasCompensar += lItem.getInt('horas_compensar_minutos') || 0

          if (bTipo === 'feriado') {
            saldoFeriadoLancamentos += saldo
          } else {
            saldoNormalLancamentos += saldo
          }
        }

        const saldoInicialNormal = folha.getInt('saldo_inicial_normal_minutos') || 0
        const saldoInicialFeriado = folha.getInt('saldo_inicial_feriado_minutos') || 0

        folha.set('total_horas_trabalhadas_minutos', totalHorasTrab)
        folha.set('saldo_normal_minutos', saldoInicialNormal + saldoNormalLancamentos)
        folha.set('saldo_feriado_minutos', saldoInicialFeriado + saldoFeriadoLancamentos)
        folha.set('saldo_horas_compensar_minutos', saldoHorasCompensar)
        app.save(folha)

        console.log(
          `[HOOK AFASTAMENTO] Folha ${folhaId} (${compMes}/${compAno}) de ${colabNome}: ${totalDiasAlterados} dia(s) realinhado(s) (${tipo} - Edição).`,
        )

        if (auditCol && respId) {
          try {
            const audit = new Record(auditCol)
            audit.set('usuario_id', respId)
            audit.set('entidade', 'ponto_folhas')
            audit.set('registro_id', folhaId)
            audit.set(
              'campo',
              tipo === 'Afastamento'
                ? 'AFASTAMENTO AUTOMÁTICO (EDIÇÃO)'
                : 'RETORNO DE AFASTAMENTO (EDIÇÃO)',
            )
            audit.set('valor_anterior', '')
            audit.set(
              'valor_novo',
              JSON.stringify({
                tipo_movimentacao: tipo,
                movimentacao_id: movId,
                data_vigencia: dataVigApenas,
                motivo: motivo,
                total_dias_alterados: totalDiasAlterados,
              }),
            )
            audit.set(
              'justificativa',
              `Edição de movimentação (${tipo}) de ${colabNome} em ${dataVigApenas}: ${totalDiasAlterados} dias ajustados na folha ${compMes}/${compAno}. Motivo: ${motivo || 'Sem motivo informado'}.`,
            )
            app.save(audit)
          } catch (errAud) {
            console.warn('[HOOK AFASTAMENTO] Falha ao gravar auditoria:', errAud)
          }
        }
      }
    }
  } catch (err) {
    console.warn('[HOOK AFASTAMENTO] Erro em onRecordAfterUpdateSuccess:', err)
  }
  e.next()
}, 'colaborador_movimentacoes')
