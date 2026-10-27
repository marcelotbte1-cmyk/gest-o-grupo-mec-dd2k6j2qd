migrate(
  (app) => {
    // Migração 0174: Alinhamento de loja atuante em folhas de ponto 'Em preenchimento'
    // Para todos os colaboradores com situacao='Ativo', compara a loja_atuante_id atual do cadastro
    // com a loja_atuante_id das folhas de ponto AINDA EM status 'Em preenchimento'.
    // Caso haja divergência, alinha a folha à loja atuante atual e grava auditoria completa.
    // Folhas com outros status ('Conferida', 'Aguardando assinaturas', 'Fechada') NUNCA são alteradas.

    try {
      const pontoFolhasCol = app.findCollectionByNameOrId('ponto_folhas')
      const auditCol = app.findCollectionByNameOrId('auditoria')
      if (!pontoFolhasCol) return

      // Obter usuário responsável para a auditoria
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

      // Mapear lojas para nomes/códigos amigáveis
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
        console.warn('[MIGRATION 0174] Erro ao carregar lojas:', errLojas)
      }

      function getLojaDescricao(id) {
        if (!id) return 'Sem loja'
        const l = mapaLojas[id]
        if (!l) return id
        return `${l.codigo} - ${l.nome}`.trim()
      }

      // Buscar todos os colaboradores Ativos
      const colabsAtivos = app.findRecordsByFilter(
        'colaboradores',
        'situacao = "Ativo"',
        'nome_completo',
        1000,
        0,
      )

      console.log(
        `[MIGRATION 0174] Iniciando verificação de ${colabsAtivos.length} colaboradores ativos...`,
      )

      let totalDivergencias = 0
      let totalCorrigidas = 0

      for (let i = 0; i < colabsAtivos.length; i++) {
        const colab = colabsAtivos[i]
        const colabId = colab.id
        const colabNome = colab.getString('nome_completo')
        const lojaAtuanteCadastroId = colab.getString('loja_atuante_id')

        if (!lojaAtuanteCadastroId) {
          continue
        }

        // Buscar folhas deste colaborador que estejam AINDA em status 'Em preenchimento'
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
          console.warn(
            `[MIGRATION 0174] Erro ao buscar folhas do colaborador ${colabNome}:`,
            errBusca,
          )
          continue
        }

        for (let f = 0; f < folhasEmAberto.length; f++) {
          const folha = folhasEmAberto[f]
          const folhaLojaAtuanteId = folha.getString('loja_atuante_id')
          const compMes = folha.getInt('competencia_mes')
          const compAno = folha.getInt('competencia_ano')

          // Se a loja da folha for diferente da loja atuante atual do cadastro
          if (folhaLojaAtuanteId !== lojaAtuanteCadastroId) {
            totalDivergencias++
            const descLojaAnterior = getLojaDescricao(folhaLojaAtuanteId)
            const descLojaNova = getLojaDescricao(lojaAtuanteCadastroId)

            console.log(
              `[MIGRATION 0174] DIVERGÊNCIA ENCONTRADA: Colaborador ${colabNome} (ID: ${colabId}) ` +
                `Folha ID ${folha.id} (Ciclo ${compMes}/${compAno}) na loja "${descLojaAnterior}" ` +
                `mas cadastro atual está na loja "${descLojaNova}". Realizando alinhamento...`,
            )

            // Atualizar loja_atuante_id da folha
            folha.set('loja_atuante_id', lojaAtuanteCadastroId)
            app.save(folha)
            totalCorrigidas++

            // Gravar auditoria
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
                  `[MIGRATION 0174] Erro ao gravar auditoria da folha ${folha.id}:`,
                  errAudit,
                )
              }
            }
          }
        }
      }

      console.log(
        `[MIGRATION 0174] Concluído! Total divergências encontradas: ${totalDivergencias}. Total alinhadas: ${totalCorrigidas}.`,
      )
    } catch (err) {
      console.error(
        '[MIGRATION 0174] Erro fatal na migração de alinhamento de folhas de ponto:',
        err,
      )
    }
  },
  (app) => {
    // Reversão no-op intencional pois é um saneamento idempotente de integridade cadastral
  },
)
