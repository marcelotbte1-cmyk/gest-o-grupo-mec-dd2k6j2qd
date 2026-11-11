// Correção de dados: rescisão gravada no contrato errado durante inativação.
//
// Causa: o filtro de listContratosByColaborador usava
//   colaborador_id = X && excluido_em = '' || excluido_em = null
// sem parênteses — o OU vazava o escopo e devolvia o contrato de QUALQUER
// colaborador, e a inativação gravou a rescisão no contrato errado.
//
// Estado correto após esta migração:
//   - David Ferreira Borges (hiaa9a8ppo64t1o): contrato Rescindido em 2026-10-31
//   - Diana Aline Oliveira dos Santos (v7ewlca8le2tuaq): contrato Ativo, sem data_rescisao
//     (mantendo experiência/prorrogações)
//   - Colaboradores Ativos com contrato Inativo/Rescindido por engano: voltam a Ativo sem rescisão
//
// Idempotente: só altera registros que ainda estão no estado errado.
// A proteção por CPF no fluxo normal continua no app (listContratosByColaborador corrigido).

migrate(
  (app) => {
    // 1. Contrato do David Ferreira Borges: Rescindido com data 2026-10-31
    const davidId = 'hiaa9a8ppo64t1o'
    const davidColab = app.findRecordById('colaboradores', davidId)
    const contratosDavid = app.findRecordsByFilter(
      'contratos_trabalho',
      `colaborador_id = '${davidId}' && (excluido_em = '' || excluido_em = null)`,
      '-data_inicio',
      50,
      0,
    )
    if (contratosDavid.length > 0) {
      const contrato = contratosDavid[0]
      if (
        contrato.getString('situacao') !== 'Rescindido' ||
        contrato.getString('data_rescisao') !== '2026-10-31 00:00:00.000Z'
      ) {
        contrato.set('situacao', 'Rescindido')
        contrato.set('data_rescisao', '2026-10-31 00:00:00.000Z')
        app.save(contrato)
        console.log('[0215] Contrato do David Ferreira Borges rescindido em 2026-10-31')
      }
    } else {
      console.warn('[0215] AVISO: nenhum contrato encontrado para o David Ferreira Borges')
    }
    // Garante consistência do cadastro-mestre do David
    if (davidColab.getString('situacao') !== 'Inativo') {
      davidColab.set('situacao', 'Inativo')
      davidColab.set('data_rescisao', '2026-10-31 00:00:00.000Z')
      app.save(davidColab)
    }
    if (davidColab.getString('data_rescisao') !== '2026-10-31 00:00:00.000Z') {
      davidColab.set('data_rescisao', '2026-10-31 00:00:00.000Z')
      app.save(davidColab)
    }

    // 2. Contrato da Diana Aline Oliveira dos Santos: volta a Ativo sem data_rescisao
    const dianaId = 'v7ewlca8le2tuaq'
    const dianaColab = app.findRecordById('colaboradores', dianaId)
    const contratosDiana = app.findRecordsByFilter(
      'contratos_trabalho',
      `colaborador_id = '${dianaId}' && (excluido_em = '' || excluido_em = null)`,
      '-data_inicio',
      50,
      0,
    )
    if (contratosDiana.length > 0) {
      const contrato = contratosDiana[0]
      if (
        contrato.getString('situacao') !== 'Ativo' ||
        contrato.getString('data_rescisao') !== ''
      ) {
        contrato.set('situacao', 'Ativo')
        contrato.set('data_rescisao', '')
        app.save(contrato)
        console.log('[0215] Contrato da Diana Aline reativado, data_rescisao limpa')
      }
    } else {
      console.warn('[0215] AVISO: nenhum contrato encontrado para a Diana Aline')
    }
    // Garante consistência do cadastro-mestre da Diana
    if (dianaColab.getString('situacao') !== 'Ativo') {
      dianaColab.set('situacao', 'Ativo')
      app.save(dianaColab)
    }
    if (dianaColab.getString('data_rescisao') !== '') {
      dianaColab.set('data_rescisao', '')
      app.save(dianaColab)
    }

    // 3. Varredura geral: colaborador Ativo cujo contrato mais recente está Inativo/Rescindido
    //    com data_rescisao — a partir de agora o app nunca mais produz esse estado (filtro corrigido),
    //    e a varredura limpa o que restou de execuções anteriores.
    const contratos = app.findRecordsByFilter(
      'contratos_trabalho',
      `(excluido_em = '' || excluido_em = null) && (situacao = 'Inativo' || situacao = 'Rescindido')`,
      '-data_inicio',
      500,
      0,
    )
    let corrigidos = 0
    for (const c of contratos) {
      const colabId = c.getString('colaborador_id')
      if (!colabId) continue
      const todosDoColab = app.findRecordsByFilter(
        'contratos_trabalho',
        `colaborador_id = '${colabId}' && (excluido_em = '' || excluido_em = null)`,
        '-data_inicio',
        50,
        0,
      )
      const temAtivo = todosDoColab.some((t) => t.getString('situacao') === 'Ativo')
      if (temAtivo) continue // tem outro contrato ativo: rescisão residual é história

      const colab = app.findRecordById('colaboradores', colabId)
      if (colab.getString('situacao') === 'Ativo') {
        c.set('situacao', 'Ativo')
        c.set('data_rescisao', '')
        app.save(c)
        corrigidos++
        console.log(`[0215] Contrato residual reativado para colaborador Ativo ${colabId}`)
      }
    }
    console.log(`[0215] Contratos residuais corrigidos: ${corrigidos}`)
  },
  (app) => {
    // Down: sem reversão de dados (correção pontual de registros)
    console.log('[0215] down: nada a reverter (correção de dados pontual)')
  },
)
