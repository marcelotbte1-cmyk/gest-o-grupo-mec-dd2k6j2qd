// PRAZO DE PREENCHIMENTO — folha de ponto.
// Autoridade no servidor: funcionário comum não altera dia cujo prazo
// (23:59 do 3º DIA CORRIDO a contar do dia do preenchimento) já passou.
// Contagem simples pelo calendário: sem pular fim de semana nem feriado.
// RH e Administrador podem alterar dias trancados. Gerente de loja não edita
// folha de funcionário. O front (src/services/pontoBloqueio.ts) repete o mesmo
// cálculo para travar os campos na tela antes de o servidor recusar o update.
//
// API correta: em hooks de record CRUD o usuário autenticado vem de e.auth
// (e.requestInfo() NÃO existe neste contexto — causava
// "TypeError: Object has no member 'requestInfo'" e, por isso, TODA gravação
// de ponto caía no catch interno). Mesmo padrão dos hooks contratos_locacao.js,
// despesas_importacao.js e ponto_afastamento.js.
//
// FAIL-OPEN: qualquer falha interna de leitura deste hook NUNCA impede o save —
// só loga aviso. O 400 é devolvido APENAS quando a regra de prazo realmente se
// aplica (funcionário comum editando dia cujo prazo de 23:59 do 3º dia corrido
// ao preenchimento já passou).
//
// IMPORTANTE: a JSVM do PocketBase executa callbacks em pool separado — toda a
// lógica fica INLINE dentro de cada callback (nada de funções top-level).

onRecordUpdate((e) => {
  try {
    // e.auth pode não existir em contextos sem requisição (jobs, assinatura
    // pública por PIN): protegido — sem auth segue o fluxo normal (fail-open).
    let auth = null
    try {
      auth = e.auth
    } catch (_) {
      auth = null
    }
    if (!auth) {
      // Sem usuário autenticado (ex.: token de assinatura pública por PIN):
      // deixa seguir — a própria coleção limita o que dá para mexer por regra.
      return e.next()
    }

    let perfil = ''
    try {
      perfil = String(auth.get('perfil') || '')
        .trim()
        .toLowerCase()
    } catch (_) {
      perfil = ''
    }
    // JANELA DE CONTRATO: dia ANTES da data_admissao ou APÓS a data_rescisao do
    // colaborador da folha não pode ser preenchido — vale para TODOS (funcionário,
    // gerente, RH e Administrador); a reabertura por RH NÃO autoriza dia fora do
    // contrato. Só recusa quando o estado final do dia TEM BATIDA — dia fora da
    // janela gravado vazio ('afastado' com o aviso 'Fora do contrato: ...') passa
    // (é o estado criado pela migração 0261 e pelo front). FAIL-OPEN: falha de
    // leitura nunca impede o save.
    try {
      const authIdJanela = (auth && auth.id) || ''
      if (authIdJanela) {
        const folhaIdJ = String(e.record.getString('folha_id') || '')
        if (folhaIdJ) {
          let admissao = ''
          let rescisao = ''
          let colabIdJ = ''
          try {
            const folhaJ = $app.findRecordById('ponto_folhas', folhaIdJ)
            colabIdJ = String(folhaJ.getString('colaborador_id') || '')
          } catch (_) {}
          if (colabIdJ) {
            try {
              const colabJ = $app.findRecordById('colaboradores', colabIdJ)
              admissao = String(colabJ.getString('data_admissao') || '').split(/[T\s]/)[0]
              rescisao = String(colabJ.getString('data_rescisao') || '').split(/[T\s]/)[0]
            } catch (_) {}
            if (!admissao || !rescisao) {
              try {
                const contratosJ = $app.findRecordsByFilter(
                  'contratos_trabalho',
                  "colaborador_id = '" + colabIdJ + "' && excluido_em = ''",
                  '-data_inicio',
                  10,
                  0,
                )
                // RECONTRATAÇÃO: contratos_trabalho aceita mais de um contrato por
                // colaborador (contrato antigo Rescindido/Inativo com data_rescisao +
                // contrato novo Ativo sem data_rescisao). A data_rescisao só vale se
                // vier do CONTRATO VIGENTE (situacao Ativo/Prorrogado/Efetivado): se
                // existe contrato vigente, ignora a rescisão dos contratos antigos e
                // usa apenas a do vigente (ou nenhuma — vigente sem rescisão = sem
                // limite). Sem contrato vigente, mantém o comportamento anterior
                // (primeira rescisão encontrada no -data_inicio).
                let temVigente = false
                let rescisaoVigente = ''
                for (let cv = 0; cv < contratosJ.length; cv++) {
                  const sit = String(contratosJ[cv].getString('situacao') || '').trim()
                  if (sit === 'Ativo' || sit === 'Prorrogado' || sit === 'Efetivado') {
                    temVigente = true
                    if (!rescisaoVigente)
                      rescisaoVigente = String(
                        contratosJ[cv].getString('data_rescisao') || '',
                      ).split(/[T\s]/)[0]
                  }
                }
                if (temVigente) {
                  rescisao = rescisaoVigente
                } else {
                  for (let cj = 0; cj < contratosJ.length; cj++) {
                    if (!rescisao)
                      rescisao = String(contratosJ[cj].getString('data_rescisao') || '').split(
                        /[T\s]/,
                      )[0]
                  }
                }
                for (let cj = 0; cj < contratosJ.length; cj++) {
                  if (!admissao)
                    admissao = String(contratosJ[cj].getString('data_inicio') || '').split(
                      /[T\s]/,
                    )[0]
                }
              } catch (_) {}
            }
            // RECONTRATAÇÃO (defesa extra sobre a admissão/rescisão do cadastro):
            // o colaborador com contrato VIGENTE (Ativo/Prorrogado/Efetivado) sem
            // data_rescisao no contrato NÃO é rescindido — nem quando o CADASTRO
            // ainda carrega a data_rescisao do contrato antigo (não limpa no cadastro
            // quando o contrato novo é criado). Nesse caso, ignora a rescisão por
            // completo (contrato vigente não tem fim previsto).
            if (rescisao) {
              try {
                const vigentesSemRescisao = $app.findRecordsByFilter(
                  'contratos_trabalho',
                  "colaborador_id = '" + colabIdJ + "' && excluido_em = ''",
                  '-data_inicio',
                  10,
                  0,
                )
                let vigenteAberto = false
                for (let vz = 0; vz < vigentesSemRescisao.length; vz++) {
                  const sitVz = String(vigentesSemRescisao[vz].getString('situacao') || '').trim()
                  if (
                    (sitVz === 'Ativo' || sitVz === 'Prorrogado' || sitVz === 'Efetivado') &&
                    String(vigentesSemRescisao[vz].getString('data_rescisao') || '').trim() === ''
                  ) {
                    vigenteAberto = true
                    break
                  }
                }
                if (vigenteAberto) {
                  rescisao = ''
                }
              } catch (_) {}
            }
          }
          if (admissao || rescisao) {
            const dataJ = String(e.record.getString('data') || '').split(/[T\s]/)[0]
            const foraJ =
              (admissao && dataJ && dataJ < admissao) || (rescisao && dataJ && dataJ > rescisao)
            if (foraJ) {
              const camposBatida = [
                'entrada',
                'saida',
                'intervalo1_saida',
                'intervalo1_retorno',
                'intervalo2_saida',
                'intervalo2_retorno',
              ]
              let temBatidaJ = false
              for (let bj = 0; bj < camposBatida.length; bj++) {
                if (String(e.record.getString(camposBatida[bj]) || '').trim() !== '') {
                  temBatidaJ = true
                  break
                }
              }
              if (temBatidaJ) {
                const fmtJ = (iso) => {
                  const p = String(iso).split('-')
                  return p.length === 3 ? p[2] + '/' + p[1] : iso
                }
                return e.json(
                  400,
                  'Dia fora da janela de contrato (admissão ' +
                    (admissao ? fmtJ(admissao) : '—') +
                    ' — rescisão ' +
                    (rescisao ? fmtJ(rescisao) : '—') +
                    ')',
                )
              }
            }
          }
        }
      }
    } catch (erroJanela) {
      console.warn('ponto_bloqueio: aviso na janela de contrato (save liberado)', erroJanela)
    }

    // DIA FUTURO + FÉRIAS: mesmo padrão fail-open da janela de contrato, e vale
    // para TODOS os perfis (roda ANTES do check de RH/Admin — reabertura por RH
    // NÃO autoriza dia futuro nem dia em férias). Só recusa quando o estado final
    // do dia TEM BATIDA (algum dos 6 campos) — dia vazio passa.
    // - data > hoje (data local do servidor): 'Dia futuro: só é possível
    //   preencher hoje ou dias passados'.
    // - tipo_dia = 'ferias' com batida: 'Dia em período de férias'.
    try {
      const camposBatidaF = [
        'entrada',
        'saida',
        'intervalo1_saida',
        'intervalo1_retorno',
        'intervalo2_saida',
        'intervalo2_retorno',
      ]
      let temBatidaF = false
      for (let bf = 0; bf < camposBatidaF.length; bf++) {
        if (String(e.record.getString(camposBatidaF[bf]) || '').trim() !== '') {
          temBatidaF = true
          break
        }
      }
      if (temBatidaF) {
        const dataF = String(e.record.getString('data') || '').split(/[T\s]/)[0]
        const hojeF = new Date()
        const anoF = hojeF.getFullYear()
        const mesF = String(hojeF.getMonth() + 1).padStart(2, '0')
        const diaF = String(hojeF.getDate()).padStart(2, '0')
        const hojeTxtF = anoF + '-' + mesF + '-' + diaF
        if (dataF && dataF > hojeTxtF) {
          return e.json(400, 'Dia futuro: só é possível preencher hoje ou dias passados')
        }
        const tipoDiaF = String(e.record.getString('tipo_dia') || '').trim()
        if (tipoDiaF === 'ferias') {
          return e.json(400, 'Dia em período de férias')
        }
        if (tipoDiaF === 'feriado_nao_trabalhado') {
          return e.json(400, 'Feriado não trabalhado: dia sem batidas (loja fechada)')
        }
      }
    } catch (erroFuturo) {
      console.warn(
        'ponto_bloqueio: aviso na checagem de dia futuro/férias (save liberado)',
        erroFuturo,
      )
    }

    if (perfil === 'rh' || perfil === 'administrador' || perfil === 'admin') {
      return e.next() // RH e Administrador podem alterar dias trancados
    }

    // Funcionário comum (inclusive gerente de loja): checa o prazo de 3 DIAS
    // CORRIDOS por dia
    const agora = new Date()

    // O front nunca envia preenchido_em: o SERVIDOR estampa aqui a data/hora do
    // preenchimento no primeiro update em que o dia ganha batidas (entrada ou
    // saída). Sem isso, o prazo "do preenchimento" não tem de onde vir.
    let temBatidas = false
    try {
      temBatidas = !!(e.record.getString('entrada') || e.record.getString('saida'))
    } catch (_) {}
    if (!temBatidas) {
      // Dia ainda sem batida nenhuma: é o dia em preenchimento AGORA.
      // Não existe prazo a vencer — o funcionário está preenchendo.
      return e.next()
    }

    // ESTAMPA preenchido_em: a fonte confiável é o FRONT (autosave individual e
    // lote ponto_batch.js enviam a estampa no payload na primeira gravação com
    // batida) e a migração 0264 (backfill preenchido_em = updated). Prova real
    // desta base: NENHUM registro tem preenchido_em — o set('preenchido_em')
    // feito AQUI dentro do onRecordUpdate NUNCA persistia nesta JSVM (o log
    // 'estampado agora' jamais apareceu). O hook apenas LÊ a estampa que
    // chegou/foi persistida; quando não há nenhuma, fail-open (libera o save) —
    // nunca estampar com created, que é antigo e trancaria a folha inteira.
    let dataPreenchimento = ''
    try {
      dataPreenchimento = String(e.record.getString('preenchido_em') || '').trim()
    } catch (_) {}
    if (!dataPreenchimento) {
      // Sem estampa vinda do front e sem estampa gravada: o dia pode ter sido
      // preenchido agora mesmo (primeiro save com batida ainda sem estampa
      // persistida). Fail-open: libera; o próximo autosave já leva a estampa.
      console.log(
        'ponto_bloqueio: dia com batidas sem preenchido_em (estampa vem do front/lote), save liberado, id=' +
          String(e.record.id || ''),
      )
      return e.next()
    }

    const d = new Date(String(dataPreenchimento).replace(' ', 'T'))
    if (isNaN(d.getTime())) {
      // Data ilegível: fail-open — erro de leitura jamais derruba o save.
      console.warn('ponto_bloqueio: preenchido_em ilegível, save liberado', dataPreenchimento)
      return e.next()
    }

    // prazo = 23:59:59 do 3º DIA CORRIDO a contar do dia do preenchimento
    // (contagem simples pelo calendário, sem pular fim de semana nem feriado).
    const prazo = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    prazo.setDate(prazo.getDate() + 3)
    prazo.setHours(23, 59, 59, 999)
    if (agora.getTime() > prazo.getTime()) {
      // Reabertura DIRETA por RH/Administrador (B3): o dia com janela própria
      // (reaberto_ate, sem correcao_solicitada) fica editável pelo funcionário
      // ATÉ O FIM da janela estampada na reabertura — depois tranca de novo.
      try {
        const reabertoAteTxt = String(e.record.getString('reaberto_ate') || '')
        if (reabertoAteTxt) {
          const correcaoSolicitada = (() => {
            try {
              return e.record.getBool('correcao_solicitada')
            } catch (_) {
              return false
            }
          })()
          if (!correcaoSolicitada) {
            const janela = new Date(String(reabertoAteTxt).replace(' ', 'T'))
            if (!isNaN(janela.getTime())) {
              const fimJanela = new Date(janela.getFullYear(), janela.getMonth(), janela.getDate())
              fimJanela.setHours(23, 59, 59, 999)
              if (agora.getTime() <= fimJanela.getTime()) {
                return e.next()
              }
            }
          }
        }
      } catch (_) {
        // Falha na verificação da janela: segue para as demais regras.
      }
      // Ciclo de correção do gerente: quando a folha do mês tem
      // motivo_solicitacao_ajuste preenchido ("Solicitar correção"), o dia está
      // REABERTO para o colaborador corrigir até o fim do mês da competência ou
      // até salvar a correção (o front limpa o campo após salvar) — não recusa.
      // Gerente de loja continua SEM editar folha de funcionário. created nunca
      // é usado como referência; falha na verificação NÃO libera (recusa normal).
      try {
        const folhaId = String(e.record.getString('folha_id') || '')
        const perfilSemReabertura =
          perfil === 'gerente de loja' || perfil === 'gerente' || perfil === 'rh'
        if (folhaId && !perfilSemReabertura) {
          const folhaRec = $app.findRecordById('ponto_folhas', folhaId)
          const motivoAjuste = String(folhaRec.getString('motivo_solicitacao_ajuste') || '').trim()
          if (motivoAjuste) {
            return e.next()
          }
        }
      } catch (_) {
        // Não conseguiu verificar: segue para a recusa normal (não libera).
      }
      // ÚNICO ponto em que o hook recusa o save: regra de prazo realmente aplicável.
      return e.json(
        400,
        'Dia trancado: o prazo de ajuste (até 23:59 do 3º dia corrido após o preenchimento) já passou. Solicite correção ao gerente ou reabertura por RH/Administrador.',
      )
    }

    return e.next()
  } catch (erroInterno) {
    // Nunca bloquear por erro interno do hook: segue o fluxo normal (fail-open)
    console.warn('ponto_bloqueio: aviso interno (save liberado)', erroInterno)
    return e.next()
  }
}, 'ponto_lancamentos_diarios')

// Coleção auditoria: usuario_id (relation users) é OBRIGATÓRIO em todo create.
onRecordCreate((e) => {
  try {
    if (!e.record.getString('usuario_id')) {
      let authId = ''
      try {
        authId = (e.auth && e.auth.id) || ''
      } catch (_) {
        authId = ''
      }
      if (authId) {
        e.record.set('usuario_id', authId)
      }
    }
    if (!e.record.getString('usuario_id')) {
      return e.json(
        400,
        'Registro de auditoria exige usuario_id (relation users) — envie o usuário responsável pela ação.',
      )
    }
    return e.next()
  } catch (erroInterno) {
    console.warn('ponto_bloqueio: aviso no preenchimento de usuario_id em auditoria', erroInterno)
    return e.next()
  }
}, 'auditoria')

// FÉRIAS PROGRAMADAS EM CICLO EM ANDAMENTO (onRecordCreate de ferias_periodos):
// quando o RH agenda férias (situacao 'Programado') e a data planejada cai em
// ciclo cuja folha já foi aberta, os lançamentos diários da folha existente são
// atualizados com as mesmas marcações do gerador do ciclo: tipo_dia 'ferias',
// eh_folga false, justificativa 'Férias programadas', sem contar falta nem
// creditar/debitar saldo de horas (totais recalculados no fechamento pelo
// cálculo do front, que trata 'ferias' no bloco B.2 de pontoCalculos.ts).
onRecordCreate((e) => {
  const rec = e.record
  try {
    const situacao = rec.getString('situacao')
    const colabId = rec.getString('colaborador_id')
    if (situacao !== 'Programado' || !colabId) {
      return e.next()
    }

    // Coleta os dias planejados do período criado (periodo1/2/3 + ferias_eventos)
    const datas = {}
    for (let n = 1; n <= 3; n++) {
      const ini = String(rec.getString('periodo' + n + '_inicio') || '').split(/[T\s]/)[0]
      const fim = String(rec.getString('periodo' + n + '_fim') || '').split(/[T\s]/)[0]
      if (ini && fim && fim >= ini) {
        let cursor = new Date(ini + 'T12:00:00Z')
        const dtFim = new Date(fim + 'T12:00:00Z')
        while (cursor.getTime() <= dtFim.getTime()) {
          const y = cursor.getUTCFullYear()
          const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
          const d = String(cursor.getUTCDate()).padStart(2, '0')
          datas[y + '-' + m + '-' + d] = true
          cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
        }
      }
    }
    try {
      const eventos = $app.findRecordsByFilter(
        'ferias_eventos',
        'periodo_id = "' + rec.id + '"',
        '',
        50,
        0,
      )
      for (let ev = 0; ev < eventos.length; ev++) {
        const evIni = String(eventos[ev].getString('inicio_planejado') || '').split(/[T\s]/)[0]
        const evFim = String(eventos[ev].getString('fim_planejado') || '').split(/[T\s]/)[0]
        if (evIni && evFim && evFim >= evIni) {
          let cursor = new Date(evIni + 'T12:00:00Z')
          const dtFim = new Date(evFim + 'T12:00:00Z')
          while (cursor.getTime() <= dtFim.getTime()) {
            const y = cursor.getUTCFullYear()
            const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
            const d = String(cursor.getUTCDate()).padStart(2, '0')
            datas[y + '-' + m + '-' + d] = true
            cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
          }
        }
      }
    } catch (_) {}

    const chaves = Object.keys(datas)
    if (!chaves.length) {
      return e.next()
    }

    // Propaga SOMENTE para folhas ABERTAS do colaborador (não Fechada/Encerrada)
    const folhas = $app.findRecordsByFilter(
      'ponto_folhas',
      'colaborador_id = "' + colabId + '" && status != "Fechada" && status != "Encerrada"',
      '',
      50,
      0,
    )
    let atualizados = 0
    for (let f = 0; f < folhas.length; f++) {
      const folha = folhas[f]
      for (let k = 0; k < chaves.length; k++) {
        const dataIso = chaves[k]
        let lans = []
        try {
          lans = $app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            'folha_id = "' + folha.id + '" && data = "' + dataIso + '"',
            '',
            1,
            0,
          )
        } catch (_) {
          continue
        }
        for (let l = 0; l < lans.length; l++) {
          const lanc = lans[l]
          if (lanc.getString('tipo_dia') === 'afastado') {
            continue
          }
          lanc.set('tipo_dia', 'ferias')
          lanc.set('eh_folga', false)
          lanc.set('justificativa', 'Férias programadas')
          try {
            $app.save(lanc)
            atualizados++
          } catch (errSave) {
            console.log('[FERIAS-CICLO] Falha ao salvar lançamento de férias:', errSave)
          }
        }
      }
    }
    if (atualizados > 0) {
      console.log(
        '[FERIAS-CICLO] Férias programadas: ' +
          atualizados +
          ' dia(s) marcados como ferias em folhas abertas do colaborador ' +
          colabId,
      )
    }
    return e.next()
  } catch (erro) {
    console.log('[FERIAS-CICLO] Falha ao propagar férias programadas (fail-open):', erro)
    return e.next()
  }
}, 'ferias_periodos')
