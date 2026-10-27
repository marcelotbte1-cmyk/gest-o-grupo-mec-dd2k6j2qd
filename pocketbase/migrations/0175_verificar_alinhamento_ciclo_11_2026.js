migrate(
  (app) => {
    // Migração 0175: Verificação e alinhamento completo do ciclo 11/2026 (e quaisquer folhas em preenchimento)
    // Regra: Compara a loja_atuante_id atual do cadastro de colaboradores 'Ativo'
    // com a loja_atuante_id de TODAS as folhas em status 'Em preenchimento' (especialmente ciclo 11/2026).
    // Caso haja divergência, alinha a folha à loja atuante atual do cadastro e grava auditoria completa.

    try {
      const pontoFolhasCol = app.findCollectionByNameOrId('ponto_folhas')
      const auditCol = app.findCollectionByNameOrId('auditoria')
      if (!pontoFolhasCol) return

      let usuarioId = ''
      try {
        const adminUsers = app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (adminUsers && adminUsers.length > 0) {
          usuarioId = adminUsers[0].id
        } else {
          const anyUser = app.findRecordsByFilter('users', '1=1', '', 1, 0)
          if (anyUser && anyUser.length > 0) usuarioId = anyUser[0].id
        }
      } catch (_) {}

      const mapaLojas = {}
      try {
        const lojas = app.findRecordsByFilter('lojas', '1=1', 'codigo', 100, 0)
        for (let i = 0; i < lojas.length; i++) {
          const l = lojas[i]
          mapaLojas[l.id] = {
            id: l.id,
            codigo: l.getString('codigo') || '',
            nome: l.getString('nome') || '',
          }
        }
      } catch (errLojas) {
        console.warn('[MIGRATION 0175] Erro ao carregar lojas:', errLojas)
      }

      function getLojaDescricao(id) {
        if (!id) return 'Sem loja'
        const l = mapaLojas[id]
        if (!l) return id
        return `${l.codigo} - ${l.nome}`.trim()
      }

      const colabsAtivos = app.findRecordsByFilter(
        'colaboradores',
        'situacao = "Ativo"',
        'nome_completo',
        1000,
        0,
      )

      console.log(
        `[MIGRATION 0175] Verificando colaboradores ativos (${colabsAtivos.length}) contra folhas em preenchimento...`,
      )

      let totalDivergencias = 0
      let totalCorrigidas = 0
      const detalhesDivergencias = []

      for (let i = 0; i < colabsAtivos.length; i++) {
        const colab = colabsAtivos[i]
        const colabId = colab.id
        const colabNome = colab.getString('nome_completo')
        const lojaAtuanteCadastroId = colab.getString('loja_atuante_id')

        if (!lojaAtuanteCadastroId) continue

        let folhasEmAberto = []
        try {
          folhasEmAberto = app.findRecordsByFilter(
            'ponto_folhas',
            `colaborador_id = "${colabId}" && status = "Em preenchimento"`,
            '-competencia_ano,-competencia_mes',
            50,
            0,
          )
        } catch (errBusca) {
          console.warn(`[MIGRATION 0175] Erro ao buscar folhas de ${colabNome}:`, errBusca)
          continue
        }

        for (let f = 0; f < folhasEmAberto.length; f++) {
          const folha = folhasEmAberto[f]
          const folhaLojaAtuanteId = folha.getString('loja_atuante_id')
          const compMes = folha.getInt('competencia_mes')
          const compAno = folha.getInt('competencia_ano')

          if (folhaLojaAtuanteId !== lojaAtuanteCadastroId) {
            totalDivergencias++
            const descLojaAnterior = getLojaDescricao(folhaLojaAtuanteId)
            const descLojaNova = getLojaDescricao(lojaAtuanteCadastroId)

            const infoLog = `Colaborador: ${colabNome} | Ciclo: ${compMes}/${compAno} | Folha ID: ${folha.id} | Loja folha: "${descLojaAnterior}" -> Loja cadastro: "${descLojaNova}"`
            console.log(`[MIGRATION 0175] DIVERGÊNCIA: ${infoLog}`)
            detalhesDivergencias.push(infoLog)

            folha.set('loja_atuante_id', lojaAtuanteCadastroId)
            app.save(folha)
            totalCorrigidas++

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
                  `Alinhamento automático de loja atuante da folha de ponto em preenchimento do ciclo ${compMes}/${compAno} para o colaborador ${colabNome}: de ${descLojaAnterior} para ${descLojaNova}.`,
                )
                app.save(audit)
              } catch (errAudit) {
                console.warn(
                  `[MIGRATION 0175] Erro ao gravar auditoria da folha ${folha.id}:`,
                  errAudit,
                )
              }
            }
          }
        }
      }

      console.log(
        `[MIGRATION 0175] Concluído! Total divergências encontradas: ${totalDivergencias}. Total alinhadas: ${totalCorrigidas}.`,
      )
    } catch (err) {
      console.error('[MIGRATION 0175] Erro fatal:', err)
    }
  },
  (app) => {
    // Saneamento idempotente, reversão no-op intencional
  },
)
