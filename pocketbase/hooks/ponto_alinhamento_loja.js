/**
 * Hook de PREVENÇÃO automática de divergências de Loja Atuante nas Folhas de Ponto.
 *
 * Dispara quando:
 *  1. Um registro da collection 'colaboradores' é atualizado (onRecordAfterUpdateSuccess)
 *     e a 'loja_atuante_id' foi alterada.
 *  2. Um registro da collection 'colaborador_movimentacoes' é criado ou atualizado
 *     (onRecordAfterCreateSuccess / onRecordAfterUpdateSuccess) cujo tipo seja 'Transferência de Loja Atuante'
 *     (ou onde 'loja_atuante_nova_id' foi informada).
 *
 * Comportamento:
 *  - Localiza todas as folhas de ponto do colaborador em status 'Em preenchimento'
 *    (especialmente o ciclo corrente / aberto).
 *  - Atualiza o campo 'loja_atuante_id' da folha para a nova loja atuante.
 *  - Grava registro na collection 'auditoria' com campo='ALINHAMENTO LOJA ATUANTE'
 *    e detalhes da transição.
 *
 * REGRA POCKETBASE JSVM: Não declarar funções no top-level pois callbacks rodam em VM isolada.
 * Todo o fluxo de execução é inline dentro de cada handler.
 */

// 1. Hook para atualização direta da loja_atuante_id no cadastro de colaboradores
onRecordAfterUpdateSuccess((e) => {
  try {
    const original = e.record.originalCopy()
    const lojaAnterior = original ? original.getString('loja_atuante_id') : ''
    const lojaNova = e.record.getString('loja_atuante_id')

    if (lojaNova && lojaNova !== lojaAnterior) {
      const app = e.app
      const colaboradorId = e.record.id
      let respId = ''
      try {
        if (e.auth) {
          respId = e.auth.id
        }
      } catch (_) {}

      if (!respId) {
        try {
          const adminUsers = app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
          if (adminUsers && adminUsers.length > 0) respId = adminUsers[0].id
        } catch (_) {}
      }

      let colabNome = e.record.getString('nome_completo') || 'Colaborador'

      let descLojaNova = lojaNova
      try {
        const lNova = app.findRecordById('lojas', lojaNova)
        if (lNova) {
          descLojaNova =
            `${lNova.getString('codigo') || ''} - ${lNova.getString('nome') || ''}`.trim()
        }
      } catch (_) {}

      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colaboradorId}" && status = "Em preenchimento"`,
          '-competencia_ano,-competencia_mes',
          50,
          0,
        )
      } catch (errBusca) {
        console.warn(`[HOOK PONTO] Erro ao buscar folhas abertas de ${colaboradorId}:`, errBusca)
      }

      const auditCol = app.findCollectionByNameOrId('auditoria')

      for (let i = 0; i < folhas.length; i++) {
        const folha = folhas[i]
        const lojaAtualFolha = folha.getString('loja_atuante_id')
        if (lojaAtualFolha === lojaNova) continue

        let descLojaAnt = lojaAtualFolha
        try {
          const lAnt = app.findRecordById('lojas', lojaAtualFolha)
          if (lAnt) {
            descLojaAnt =
              `${lAnt.getString('codigo') || ''} - ${lAnt.getString('nome') || ''}`.trim()
          }
        } catch (_) {}

        const compMes = folha.getInt('competencia_mes')
        const compAno = folha.getInt('competencia_ano')

        folha.set('loja_atuante_id', lojaNova)
        app.save(folha)

        console.log(
          `[HOOK PONTO] Folha ${folha.id} (${compMes}/${compAno}) de ${colabNome} realinhada de "${descLojaAnt}" para "${descLojaNova}" (Edição de cadastro)`,
        )

        if (auditCol && respId) {
          try {
            const audit = new Record(auditCol)
            audit.set('usuario_id', respId)
            audit.set('entidade', 'ponto_folhas')
            audit.set('registro_id', folha.id)
            audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
            audit.set('valor_anterior', descLojaAnt)
            audit.set('valor_novo', descLojaNova)
            audit.set(
              'justificativa',
              `Alinhamento automático via Hook de Prevenção (Edição de cadastro do colaborador): Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnt} para ${descLojaNova}.`,
            )
            app.save(audit)
          } catch (errAudit) {
            console.warn(
              `[HOOK PONTO] Falha ao registrar auditoria para folha ${folha.id}:`,
              errAudit,
            )
          }
        }
      }
    }
  } catch (err) {
    console.warn('[HOOK PONTO] Erro no hook onRecordAfterUpdateSuccess colaboradores:', err)
  }
  e.next()
}, 'colaboradores')

// 2. Hook para criação de Movimentação (ex: Transferência de Loja Atuante)
onRecordAfterCreateSuccess((e) => {
  try {
    const tipo = e.record.getString('tipo')
    const lojaNova = e.record.getString('loja_atuante_nova_id')
    const colabId = e.record.getString('colaborador_id')

    if (
      colabId &&
      lojaNova &&
      (tipo === 'Transferência de Loja Atuante' || tipo === 'Transferência de Filial' || !tipo)
    ) {
      const app = e.app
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

      let descLojaNova = lojaNova
      try {
        const lNova = app.findRecordById('lojas', lojaNova)
        if (lNova) {
          descLojaNova =
            `${lNova.getString('codigo') || ''} - ${lNova.getString('nome') || ''}`.trim()
        }
      } catch (_) {}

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
        console.warn(`[HOOK PONTO] Erro ao buscar folhas abertas de ${colabId}:`, errBusca)
      }

      const auditCol = app.findCollectionByNameOrId('auditoria')

      for (let i = 0; i < folhas.length; i++) {
        const folha = folhas[i]
        const lojaAtualFolha = folha.getString('loja_atuante_id')
        if (lojaAtualFolha === lojaNova) continue

        let descLojaAnt = lojaAtualFolha
        try {
          const lAnt = app.findRecordById('lojas', lojaAtualFolha)
          if (lAnt) {
            descLojaAnt =
              `${lAnt.getString('codigo') || ''} - ${lAnt.getString('nome') || ''}`.trim()
          }
        } catch (_) {}

        const compMes = folha.getInt('competencia_mes')
        const compAno = folha.getInt('competencia_ano')

        folha.set('loja_atuante_id', lojaNova)
        app.save(folha)

        console.log(
          `[HOOK PONTO] Folha ${folha.id} (${compMes}/${compAno}) de ${colabNome} realinhada de "${descLojaAnt}" para "${descLojaNova}" (Movimentação: ${tipo || 'Transferência'})`,
        )

        if (auditCol && respId) {
          try {
            const audit = new Record(auditCol)
            audit.set('usuario_id', respId)
            audit.set('entidade', 'ponto_folhas')
            audit.set('registro_id', folha.id)
            audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
            audit.set('valor_anterior', descLojaAnt)
            audit.set('valor_novo', descLojaNova)
            audit.set(
              'justificativa',
              `Alinhamento automático via Hook de Prevenção (Movimentação: ${tipo || 'Transferência de Loja Atuante'}): Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnt} para ${descLojaNova}.`,
            )
            app.save(audit)
          } catch (errAudit) {
            console.warn(
              `[HOOK PONTO] Falha ao registrar auditoria para folha ${folha.id}:`,
              errAudit,
            )
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[HOOK PONTO] Erro no hook onRecordAfterCreateSuccess colaborador_movimentacoes:',
      err,
    )
  }
  e.next()
}, 'colaborador_movimentacoes')

// 3. Hook para atualização de Movimentação
onRecordAfterUpdateSuccess((e) => {
  try {
    const lojaNova = e.record.getString('loja_atuante_nova_id')
    const colabId = e.record.getString('colaborador_id')
    const tipo = e.record.getString('tipo')

    if (
      colabId &&
      lojaNova &&
      (tipo === 'Transferência de Loja Atuante' || tipo === 'Transferência de Filial' || !tipo)
    ) {
      const app = e.app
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

      let descLojaNova = lojaNova
      try {
        const lNova = app.findRecordById('lojas', lojaNova)
        if (lNova) {
          descLojaNova =
            `${lNova.getString('codigo') || ''} - ${lNova.getString('nome') || ''}`.trim()
        }
      } catch (_) {}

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
        console.warn(`[HOOK PONTO] Erro ao buscar folhas abertas de ${colabId}:`, errBusca)
      }

      const auditCol = app.findCollectionByNameOrId('auditoria')

      for (let i = 0; i < folhas.length; i++) {
        const folha = folhas[i]
        const lojaAtualFolha = folha.getString('loja_atuante_id')
        if (lojaAtualFolha === lojaNova) continue

        let descLojaAnt = lojaAtualFolha
        try {
          const lAnt = app.findRecordById('lojas', lojaAtualFolha)
          if (lAnt) {
            descLojaAnt =
              `${lAnt.getString('codigo') || ''} - ${lAnt.getString('nome') || ''}`.trim()
          }
        } catch (_) {}

        const compMes = folha.getInt('competencia_mes')
        const compAno = folha.getInt('competencia_ano')

        folha.set('loja_atuante_id', lojaNova)
        app.save(folha)

        console.log(
          `[HOOK PONTO] Folha ${folha.id} (${compMes}/${compAno}) de ${colabNome} realinhada de "${descLojaAnt}" para "${descLojaNova}" (Edição de Movimentação)`,
        )

        if (auditCol && respId) {
          try {
            const audit = new Record(auditCol)
            audit.set('usuario_id', respId)
            audit.set('entidade', 'ponto_folhas')
            audit.set('registro_id', folha.id)
            audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
            audit.set('valor_anterior', descLojaAnt)
            audit.set('valor_novo', descLojaNova)
            audit.set(
              'justificativa',
              `Alinhamento automático via Hook de Prevenção (Edição de Movimentação): Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnt} para ${descLojaNova}.`,
            )
            app.save(audit)
          } catch (errAudit) {
            console.warn(
              `[HOOK PONTO] Falha ao registrar auditoria para folha ${folha.id}:`,
              errAudit,
            )
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[HOOK PONTO] Erro no hook onRecordAfterUpdateSuccess colaborador_movimentacoes:',
      err,
    )
  }
  e.next()
}, 'colaborador_movimentacoes')
