// BLOQUEIO D+1 PELO PREENCHIMENTO — folha de ponto.
// Autoridade no servidor: funcionário comum não altera dia cujo prazo
// (23:59 do dia seguinte ao preenchimento) já passou. RH e Administrador
// podem alterar dias trancados. Gerente de loja não edita folha de funcionário.
// O front (src/services/pontoBloqueio.ts) repete o mesmo cálculo para travar
// os campos na tela antes de o servidor recusar o update.
//
// API correta: em hooks de record CRUD o usuário autenticado vem de e.auth
// (e.requestInfo() NÃO existe neste contexto — causava
// "TypeError: Object has no member 'requestInfo'" e, por isso, TODA gravação
// de ponto caía no catch interno). Mesmo padrão dos hooks contratos_locacao.js,
// despesas_importacao.js e ponto_afastamento.js.
//
// FAIL-OPEN: qualquer falha interna de leitura deste hook NUNCA impede o save —
// só loga aviso. O 400 é devolvido APENAS quando a regra D+1 realmente se
// aplica (funcionário comum editando dia cujo prazo de 23:59 do dia seguinte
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
        const agoraF = new Date()
        const hojeF =
          agoraF.getFullYear() +
          '-' +
          String(agoraF.getMonth() + 1).padStart(2, '0') +
          '-' +
          String(agoraF.getDate()).padStart(2, '0')
        const dataF = String(e.record.getString('data') || '').split(/[T\s]/)[0]
        const tipoDiaF = String(e.record.getString('tipo_dia') || '')
        if (dataF && dataF > hojeF) {
          return e.json(400, 'Dia futuro: só é possível preencher hoje ou dias passados')
        }
        if (tipoDiaF === 'ferias') {
          return e.json(400, 'Dia em período de férias')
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

    // Funcionário comum (inclusive gerente de loja): checa o prazo D+1 por dia
    const agora = new Date()

    // O front nunca envia preenchido_em: o SERVIDOR estampa aqui a data/hora do
    // preenchimento no primeiro update em que o dia ganha batidas (entrada ou
    // saída). Sem isso, o prazo D+1 "do preenchimento" não tem de onde vir.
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

    // prazo = 23:59:59 do dia seguinte à data do preenchimento
    const prazo = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    prazo.setDate(prazo.getDate() + 1)
    prazo.setHours(23, 59, 59, 999)
    if (agora.getTime() > prazo.getTime()) {
      // Reabertura DIRETA por RH/Administrador (B3): o dia com janela própria
      // (reaberto_ate, sem correcao_solicitada) fica editável pelo funcionário
      // ATÉ O FIM de D+1 da reabertura — depois tranca de novo.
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
      // ÚNICO ponto em que o hook recusa o save: regra D+1 realmente aplicável.
      return e.json(
        400,
        'Dia trancado: o prazo de ajuste (até 23:59 do dia seguinte ao preenchimento) já passou. Solicite correção ao gerente ou reabertura por RH/Administrador.',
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
// Gravação de SISTEMA (sem e.auth): ignora o D+1 (fail-open do hook de
// bloqueio) e grava direto via $app.unsafe().save.
// Só toca em folhas abertas ("Em preenchimento" ou "Aberta"); folha
// Fechada/Arquivada não é alterada. FAIL-OPEN: erro nunca impede o agendamento.
onRecordCreate((e) => {
  try {
    const periodo = e.record
    if (String(periodo.getString('situacao') || '') !== 'Programado') {
      return e.next()
    }

    const colabId = String(periodo.getString('colaborador_id') || '')
    if (!colabId) {
      return e.next()
    }

    // Datas planejadas do período: 1º evento (periodo1) e, se houver, 2º e 3º
    const periodosDatas = []
    for (let p = 1; p <= 3; p++) {
      const ini = String(periodo.getString(`periodo${p}_inicio`) || '').split(/[T\s]/)[0]
      const fim = String(periodo.getString(`periodo${p}_fim`) || '').split(/[T\s]/)[0]
      if (ini && fim && fim >= ini) {
        periodosDatas.push({ ini: ini, fim: fim })
      }
    }
    if (periodosDatas.length === 0) {
      return e.next()
    }

    const pontoLancCol = $app.findCollectionByNameOrId('ponto_lancamentos_diarios')

    let folhasAtualizadas = 0
    let diasMarcados = 0

    for (let pi = 0; pi < periodosDatas.length; pi++) {
      const { ini: pIni, fim: pFim } = periodosDatas[pi]

      // Folhas do colaborador cujo período do ciclo (26->25) contém o período de férias
      let folhas = []
      try {
        folhas = $app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colabId}" && periodo_fim >= "${pIni}" && periodo_inicio <= "${pFim}" && (status = "Em preenchimento" || status = "Aberta")`,
          '',
          50,
          0,
        )
      } catch (errFolhas) {
        console.warn('ponto_ferias: falha ao buscar folhas abertas', errFolhas)
        continue
      }

      for (let fi = 0; fi < folhas.length; fi++) {
        const folha = folhas[fi]

        // Limites do ciclo da folha
        let cicloIni = String(folha.getString('periodo_inicio') || '').split(/[T\s]/)[0]
        let cicloFim = String(folha.getString('periodo_fim') || '').split(/[T\s]/)[0]
        if (!cicloIni || !cicloFim) {
          // Fallback: deduz do ciclo 26->25 pela competência
          const anoC = folha.getInt('competencia_ano') || 0
          const mesC = folha.getInt('competencia_mes') || 0
          if (!anoC || !mesC) continue
          let mesAnt = mesC - 1
          let anoAnt = anoC
          if (mesAnt === 0) {
            mesAnt = 12
            anoAnt -= 1
          }
          cicloIni = `${anoAnt}-${String(mesAnt).padStart(2, '0')}-26`
          cicloFim = `${anoC}-${String(mesC).padStart(2, '0')}-25`
        }

        // Interseção do período de férias com o ciclo da folha
        const iniEff = pIni > cicloIni ? pIni : cicloIni
        const fimEff = pFim < cicloFim ? pFim : cicloFim
        if (iniEff > fimEff) continue

        // Lançamentos de dias de trabalho do ciclo dentro do período de férias
        let lancs = []
        try {
          lancs = $app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            `folha_id = "${folha.id}" && data >= "${iniEff}" && data <= "${fimEff}" && (tipo_dia = "trabalho" || tipo_dia = "" || tipo_dia = "folga")`,
            'data',
            100,
            0,
          )
        } catch (errLanc) {
          console.warn('ponto_ferias: falha ao buscar lançamentos do ciclo', errLanc)
          continue
        }

        for (let li = 0; li < lancs.length; li++) {
          const lanc = lancs[li]
          lanc.set('tipo_dia', 'ferias')
          lanc.set('eh_folga', false)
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
          lanc.set('inconsistencias', '[]')
          lanc.set('justificativa', 'Férias programadas')
          $app.unsafe().save(lanc)
          diasMarcados++
        }

        if (lancs.length > 0) {
          folhasAtualizadas++
        }
      }
    }

    if (folhasAtualizadas > 0) {
      console.log(
        `ponto_ferias: férias programadas aplicadas em folhas em andamento — colaborador=${colabId}, folhas=${folhasAtualizadas}, dias=${diasMarcados}`,
      )
    }

    return e.next()
  } catch (erroInterno) {
    // Nunca bloquear o agendamento de férias por erro interno do hook (fail-open)
    console.warn('ponto_ferias: aviso interno (agendamento segue)', erroInterno)
    return e.next()
  }
}, 'ferias_periodos')
