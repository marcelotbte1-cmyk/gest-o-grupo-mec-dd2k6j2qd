// Hooks para alinhamento automático e prevenção de divergências de loja atuante em folhas de ponto
// Regra permanente do RH Grupo MeC:
// Quando a loja atuante de um colaborador ativo for alterada:
// 1. Via movimentação funcional 'Transferência de Loja Atuante'
// 2. Ou via edição direta da loja_atuante_id no cadastro de colaboradores
// E existir folha de ponto em status 'Em preenchimento' pertencente à loja anterior,
// alinhar automaticamente a folha para a nova loja atuante e registrar auditoria completa.
// NOTA PB_HOOKS: Todas as funções auxiliares devem ficar estritamente INLINE dentro de cada callback.

// 1. Disparo após criação de movimentação funcional
onRecordAfterCreateSuccess((e) => {
  try {
    const tipo = e.record.getString('tipo')
    if (tipo === 'Transferência de Loja Atuante') {
      const colabId = e.record.getString('colaborador_id')
      const novaLojaId = e.record.getString('loja_atuante_nova_id')
      const respId = e.record.getString('responsavel_id') || e.auth?.id

      if (colabId && novaLojaId) {
        const getLojaDesc = function (lojaId) {
          if (!lojaId) return 'Sem loja'
          try {
            const loja = $app.findRecordById('lojas', lojaId)
            const cod = (loja.getString('codigo') || '').trim()
            const nome = (loja.getString('nome') || '').trim()
            return `${cod} - ${nome}`.trim()
          } catch (_) {
            return lojaId
          }
        }

        let usuarioId = respId || ''
        if (!usuarioId) {
          try {
            const adminUsers = $app.findRecordsByFilter(
              'users',
              'perfil = "Administrador"',
              '',
              1,
              0,
            )
            if (adminUsers && adminUsers.length > 0) usuarioId = adminUsers[0].id
          } catch (_) {}
        }

        let colabNome = 'Colaborador'
        try {
          const colab = $app.findRecordById('colaboradores', colabId)
          colabNome = colab.getString('nome_completo') || 'Colaborador'
        } catch (_) {}

        let folhasEmAberto = []
        try {
          folhasEmAberto = $app.findRecordsByFilter(
            'ponto_folhas',
            `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
            '-competencia_ano,-competencia_mes',
            50,
            0,
          )
        } catch (errBusca) {
          console.warn('[PONTO_ALINHAMENTO] Erro ao buscar folhas:', errBusca)
        }

        const auditCol = $app.findCollectionByNameOrId('auditoria')
        for (let i = 0; i < folhasEmAberto.length; i++) {
          const folha = folhasEmAberto[i]
          const lojaAnteriorId = folha.getString('loja_atuante_id')
          const compMes = folha.getInt('competencia_mes')
          const compAno = folha.getInt('competencia_ano')

          if (lojaAnteriorId !== novaLojaId) {
            const descLojaAnterior = getLojaDesc(lojaAnteriorId)
            const descLojaNova = getLojaDesc(novaLojaId)

            folha.set('loja_atuante_id', novaLojaId)
            $app.save(folha)

            if (auditCol && usuarioId) {
              try {
                const audit = new Record(auditCol)
                audit.set('usuario_id', usuarioId)
                audit.set('entidade', 'ponto_folhas')
                audit.set('registro_id', folha.id)
                audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
                audit.set('valor_anterior', descLojaAnterior)
                audit.set('valor_novo', descLojaNova)
                audit.set(
                  'justificativa',
                  `Alinhamento automático por Transferência de Loja Atuante (movimentação): Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnterior} para ${descLojaNova}.`,
                )
                $app.save(audit)
              } catch (errAudit) {
                console.warn('[PONTO_ALINHAMENTO] Erro ao gravar auditoria:', errAudit)
              }
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[PONTO_ALINHAMENTO] Erro no hook onRecordAfterCreateSuccess colaborador_movimentacoes:',
      err,
    )
  }
  e.next()
}, 'colaborador_movimentacoes')

// 2. Disparo após atualização de movimentação funcional
onRecordAfterUpdateSuccess((e) => {
  try {
    const tipo = e.record.getString('tipo')
    if (tipo === 'Transferência de Loja Atuante') {
      const colabId = e.record.getString('colaborador_id')
      const novaLojaId = e.record.getString('loja_atuante_nova_id')
      const respId = e.record.getString('responsavel_id') || e.auth?.id

      if (colabId && novaLojaId) {
        const getLojaDesc = function (lojaId) {
          if (!lojaId) return 'Sem loja'
          try {
            const loja = $app.findRecordById('lojas', lojaId)
            const cod = (loja.getString('codigo') || '').trim()
            const nome = (loja.getString('nome') || '').trim()
            return `${cod} - ${nome}`.trim()
          } catch (_) {
            return lojaId
          }
        }

        let usuarioId = respId || ''
        if (!usuarioId) {
          try {
            const adminUsers = $app.findRecordsByFilter(
              'users',
              'perfil = "Administrador"',
              '',
              1,
              0,
            )
            if (adminUsers && adminUsers.length > 0) usuarioId = adminUsers[0].id
          } catch (_) {}
        }

        let colabNome = 'Colaborador'
        try {
          const colab = $app.findRecordById('colaboradores', colabId)
          colabNome = colab.getString('nome_completo') || 'Colaborador'
        } catch (_) {}

        let folhasEmAberto = []
        try {
          folhasEmAberto = $app.findRecordsByFilter(
            'ponto_folhas',
            `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
            '-competencia_ano,-competencia_mes',
            50,
            0,
          )
        } catch (errBusca) {
          console.warn('[PONTO_ALINHAMENTO] Erro ao buscar folhas:', errBusca)
        }

        const auditCol = $app.findCollectionByNameOrId('auditoria')
        for (let i = 0; i < folhasEmAberto.length; i++) {
          const folha = folhasEmAberto[i]
          const lojaAnteriorId = folha.getString('loja_atuante_id')
          const compMes = folha.getInt('competencia_mes')
          const compAno = folha.getInt('competencia_ano')

          if (lojaAnteriorId !== novaLojaId) {
            const descLojaAnterior = getLojaDesc(lojaAnteriorId)
            const descLojaNova = getLojaDesc(novaLojaId)

            folha.set('loja_atuante_id', novaLojaId)
            $app.save(folha)

            if (auditCol && usuarioId) {
              try {
                const audit = new Record(auditCol)
                audit.set('usuario_id', usuarioId)
                audit.set('entidade', 'ponto_folhas')
                audit.set('registro_id', folha.id)
                audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
                audit.set('valor_anterior', descLojaAnterior)
                audit.set('valor_novo', descLojaNova)
                audit.set(
                  'justificativa',
                  `Alinhamento automático por Transferência de Loja Atuante (edição): Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnterior} para ${descLojaNova}.`,
                )
                $app.save(audit)
              } catch (errAudit) {
                console.warn('[PONTO_ALINHAMENTO] Erro ao gravar auditoria:', errAudit)
              }
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[PONTO_ALINHAMENTO] Erro no hook onRecordAfterUpdateSuccess colaborador_movimentacoes:',
      err,
    )
  }
  e.next()
}, 'colaborador_movimentacoes')

// 3. Disparo após atualização do cadastro de colaboradores (quando loja_atuante_id for editada)
onRecordAfterUpdateSuccess((e) => {
  try {
    const novaLojaId = e.record.getString('loja_atuante_id')
    const situacao = e.record.getString('situacao')
    const colabId = e.record.id

    // Só atua se o colaborador estiver Ativo e tiver loja definida
    if (situacao === 'Ativo' && novaLojaId && colabId) {
      const getLojaDesc = function (lojaId) {
        if (!lojaId) return 'Sem loja'
        try {
          const loja = $app.findRecordById('lojas', lojaId)
          const cod = (loja.getString('codigo') || '').trim()
          const nome = (loja.getString('nome') || '').trim()
          return `${cod} - ${nome}`.trim()
        } catch (_) {
          return lojaId
        }
      }

      let usuarioId = e.auth?.id || ''
      if (!usuarioId) {
        try {
          const adminUsers = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
          if (adminUsers && adminUsers.length > 0) usuarioId = adminUsers[0].id
        } catch (_) {}
      }

      const colabNome = e.record.getString('nome_completo') || 'Colaborador'

      let folhasEmAberto = []
      try {
        folhasEmAberto = $app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
          '-competencia_ano,-competencia_mes',
          50,
          0,
        )
      } catch (errBusca) {
        console.warn('[PONTO_ALINHAMENTO] Erro ao buscar folhas:', errBusca)
      }

      const auditCol = $app.findCollectionByNameOrId('auditoria')
      for (let i = 0; i < folhasEmAberto.length; i++) {
        const folha = folhasEmAberto[i]
        const lojaAnteriorId = folha.getString('loja_atuante_id')
        const compMes = folha.getInt('competencia_mes')
        const compAno = folha.getInt('competencia_ano')

        if (lojaAnteriorId !== novaLojaId) {
          const descLojaAnterior = getLojaDesc(lojaAnteriorId)
          const descLojaNova = getLojaDesc(novaLojaId)

          folha.set('loja_atuante_id', novaLojaId)
          $app.save(folha)

          if (auditCol && usuarioId) {
            try {
              const audit = new Record(auditCol)
              audit.set('usuario_id', usuarioId)
              audit.set('entidade', 'ponto_folhas')
              audit.set('registro_id', folha.id)
              audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
              audit.set('valor_anterior', descLojaAnterior)
              audit.set('valor_novo', descLojaNova)
              audit.set(
                'justificativa',
                `Alinhamento automático por Edição no Cadastro de Colaborador: Folha ${compMes}/${compAno} de ${colabNome} transferida de ${descLojaAnterior} para ${descLojaNova}.`,
              )
              $app.save(audit)
            } catch (errAudit) {
              console.warn('[PONTO_ALINHAMENTO] Erro ao gravar auditoria:', errAudit)
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('[PONTO_ALINHAMENTO] Erro no hook onRecordAfterUpdateSuccess colaboradores:', err)
  }
  e.next()
}, 'colaboradores')

// 4. Endpoint HTTP utilitário para verificação e alinhamento sob demanda pelo RH
routerAdd('POST', '/backend/v1/ponto/verificar-alinhamento-lojas', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const executarTratamento = Boolean(body.executarTratamento)
    const usuarioId = e.auth?.id

    const mapaLojas = {}
    try {
      const lojas = $app.findRecordsByFilter('lojas', '1=1', 'codigo', 100, 0)
      for (let i = 0; i < lojas.length; i++) {
        const l = lojas[i]
        mapaLojas[l.id] = `${l.getString('codigo') || ''} - ${l.getString('nome') || ''}`.trim()
      }
    } catch (_) {}

    const getLojaDesc = function (id) {
      if (!id) return 'Sem loja'
      return mapaLojas[id] || id
    }

    const colabs = $app.findRecordsByFilter(
      'colaboradores',
      'situacao = "Ativo"',
      'nome_completo',
      1000,
      0,
    )
    const divergencias = []

    for (let i = 0; i < colabs.length; i++) {
      const colab = colabs[i]
      const lojaAtuanteCadastroId = colab.getString('loja_atuante_id')
      if (!lojaAtuanteCadastroId) continue

      let folhas = []
      try {
        folhas = $app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colab.id}" && status = "Em preenchimento"`,
          '-competencia_ano,-competencia_mes',
          50,
          0,
        )
      } catch (_) {
        continue
      }

      for (let f = 0; f < folhas.length; f++) {
        const folha = folhas[f]
        const folhaLojaId = folha.getString('loja_atuante_id')
        if (folhaLojaId !== lojaAtuanteCadastroId) {
          divergencias.push({
            colaboradorId: colab.id,
            colaboradorNome: colab.getString('nome_completo'),
            folhaId: folha.id,
            competencia: `${folha.getInt('competencia_mes')}/${folha.getInt('competencia_ano')}`,
            lojaAnteriorId: folhaLojaId,
            lojaAnteriorNome: getLojaDesc(folhaLojaId),
            lojaNovaId: lojaAtuanteCadastroId,
            lojaNovaNome: getLojaDesc(lojaAtuanteCadastroId),
          })
        }
      }
    }

    let corrigidos = 0
    if (executarTratamento && divergencias.length > 0) {
      const auditCol = $app.findCollectionByNameOrId('auditoria')
      let respId = usuarioId
      if (!respId) {
        try {
          const adminUsers = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
          if (adminUsers && adminUsers.length > 0) respId = adminUsers[0].id
        } catch (_) {}
      }

      for (let d = 0; d < divergencias.length; d++) {
        const item = divergencias[d]
        try {
          const folhaRec = $app.findRecordById('ponto_folhas', item.folhaId)
          if (folhaRec && folhaRec.getString('status') === 'Em preenchimento') {
            folhaRec.set('loja_atuante_id', item.lojaNovaId)
            $app.save(folhaRec)
            corrigidos++

            if (auditCol && respId) {
              const audit = new Record(auditCol)
              audit.set('usuario_id', respId)
              audit.set('entidade', 'ponto_folhas')
              audit.set('registro_id', item.folhaId)
              audit.set('campo', 'ALINHAMENTO LOJA ATUANTE')
              audit.set('valor_anterior', item.lojaAnteriorNome)
              audit.set('valor_novo', item.lojaNovaNome)
              audit.set(
                'justificativa',
                `Alinhamento manual sob demanda RH: Folha ${item.competencia} de ${item.colaboradorNome} alinhada para ${item.lojaNovaNome}.`,
              )
              $app.save(audit)
            }
          }
        } catch (errCorr) {
          console.warn('[PONTO_ALINHAMENTO] Erro ao corrigir folha sob demanda:', errCorr)
        }
      }
    }

    return e.json(200, {
      sucesso: true,
      totalDivergencias: divergencias.length,
      divergencias: divergencias,
      totalCorrigidos: corrigidos,
    })
  } catch (errGeral) {
    return e.json(500, {
      sucesso: false,
      error: `Erro ao verificar divergências: ${errGeral.message || String(errGeral)}`,
    })
  }
})
