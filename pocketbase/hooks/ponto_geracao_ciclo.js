// Job agendado (cronAdd) e endpoint HTTP para geração automática/manual das folhas de ponto do ciclo 26->25
// Regras obrigatórias do Grupo MeC:
// 1. Cron diário às 06:00 BRT (09:00 UTC): no dia 26 de cada mês (ou primeiro dia útil seguinte se dia 26 cair em sábado/domingo).
// 2. Colaboradores elegíveis: ativos, com loja atuante, excluindo lideranças/gerentes sem folha (Controle de Folgas).
// 3. Carga horária: L3/L4/L5 somente 8h; L6 somente 8h; L01 6h ou 8h; demais respeitam histórico/cargo/cadastro.
// 4. Hora diferenciada (banco_tipo 'feriado' = 100%): FASE 2 (v0.0.979, vigência 14/12/26) — na escala 5x2 o FERIADO é o ÚNICO dia com 100%, tanto em loja de rua quanto de shopping (domingo de rua é dia COMUM); na 12/36 mantém-se a regra antiga: rua = domingo + feriado, shopping = só feriado.
// 5. Idempotente: pula colaboradores que já possuam folha no ciclo (por repasse de fechamento ou batida do dia 25).
// 6. Auditoria registrada na collection 'auditoria' (entidade: 'ponto_folhas') com total por loja.
// 7. Notificação criada na collection 'notificacoes' com resumo para o painel de pendências do RH.

// Registra endpoint HTTP autenticado (RH / Admin) para acionamento sob demanda ou pelo botão da listagem
routerAdd('POST', '/backend/v1/ponto/gerar-ciclo', (e) => {
  const body = e.requestInfo().body || {}
  const lojaIdFiltro = (body.loja_id || body.lojaId || '').toString().trim()
  const compAno = Number(body.competencia_ano || body.competenciaAno)
  const compMes = Number(body.competencia_mes || body.competenciaMes)

  const agora = new Date()
  let anoAlvo = compAno
  let mesAlvo = compMes

  if (!anoAlvo || !mesAlvo) {
    // Se não informados, calcula o ciclo padrão
    // Se hoje é dia >= 26, a nova folha é para o mês seguinte
    const diaHoje = agora.getDate()
    const mesHoje = agora.getMonth() + 1
    const anoHoje = agora.getFullYear()
    if (diaHoje >= 26) {
      mesAlvo = mesHoje + 1
      anoAlvo = anoHoje
      if (mesAlvo > 12) {
        mesAlvo = 1
        anoAlvo += 1
      }
    } else {
      mesAlvo = mesHoje
      anoAlvo = anoHoje
    }
  }

  // Identificar usuário autenticado que disparou
  let usuarioId = ''
  let usuarioNome = 'Sistema Automático'
  try {
    if (e.auth?.id) {
      usuarioId = e.auth.id
      usuarioNome = e.auth.getString('name') || e.auth.getString('email') || 'Usuário RH'
    } else {
      const adminUsers = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
      if (adminUsers.length > 0) {
        usuarioId = adminUsers[0].id
        usuarioNome = adminUsers[0].getString('name') || 'Administrador'
      }
    }
  } catch (_) {}

  // Lógica de cálculo dos feriados móveis para o ano
  function calcularFeriadosMoveisAno(ano) {
    const a = ano % 19
    const b = Math.floor(ano / 100)
    const c = ano % 100
    const d = Math.floor(b / 4)
    const e2 = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e2 + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const mesPascoa = Math.floor((h + l - 7 * m + 114) / 31)
    const diaPascoa = ((h + l - 7 * m + 114) % 31) + 1

    const pascoa = new Date(Date.UTC(ano, mesPascoa - 1, diaPascoa, 12, 0, 0))
    const carnaval = new Date(pascoa.getTime() - 47 * 24 * 60 * 60 * 1000)
    const sextaSanta = new Date(pascoa.getTime() - 2 * 24 * 60 * 60 * 1000)
    const corpusChristi = new Date(pascoa.getTime() + 60 * 24 * 60 * 60 * 1000)

    function iso(d) {
      const y = d.getUTCFullYear()
      const mon = String(d.getUTCMonth() + 1).padStart(2, '0')
      const day = String(d.getUTCDate()).padStart(2, '0')
      return `${y}-${mon}-${day}`
    }

    const map = {}
    map[iso(carnaval)] = 'Carnaval'
    map[iso(sextaSanta)] = 'Sexta-feira Santa'
    map[iso(pascoa)] = 'Páscoa'
    map[iso(corpusChristi)] = 'Corpus Christi'
    return map
  }

  function obterNomeFeriado(dataIso) {
    const mmdd = dataIso.slice(5)
    const fixos = {
      '01-01': 'Confraternização Universal',
      '04-21': 'Tiradentes',
      '05-01': 'Dia do Trabalho',
      '09-07': 'Independência do Brasil',
      '10-12': 'Nossa Senhora Aparecida',
      '11-02': 'Finados',
      '11-15': 'Proclamação da República',
      '11-20': 'Dia da Consciência Negra',
      '12-25': 'Natal',
    }
    if (fixos[mmdd]) return fixos[mmdd]

    const ano = parseInt(dataIso.slice(0, 4), 10)
    const moveis = calcularFeriadosMoveisAno(ano)
    return moveis[dataIso] || null
  }

  function gerarDatasCiclo(ano, mes) {
    const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    let mesAnt = mes - 1
    let anoAnt = ano
    if (mesAnt === 0) {
      mesAnt = 12
      anoAnt -= 1
    }

    const dtInicio = new Date(Date.UTC(anoAnt, mesAnt - 1, 26, 12, 0, 0))
    const dtFim = new Date(Date.UTC(ano, mes - 1, 25, 12, 0, 0))

    const lista = []
    let cursor = new Date(dtInicio.getTime())
    let ordem = 1

    while (cursor.getTime() <= dtFim.getTime()) {
      const y = cursor.getUTCFullYear()
      const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
      const d = String(cursor.getUTCDate()).padStart(2, '0')
      const dataIso = `${y}-${m}-${d}`
      const diaSemanaIndex = cursor.getUTCDay()
      const feriadoNome = obterNomeFeriado(dataIso)

      lista.push({
        dataIso: dataIso,
        diaSemana: diasSemana[diaSemanaIndex],
        diaOrdem: ordem++,
        ehFeriado: Boolean(feriadoNome),
        nomeFeriado: feriadoNome || '',
      })

      cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
    }
    return lista
  }

  const datasCiclo = gerarDatasCiclo(anoAlvo, mesAlvo)
  const dtInicioIso = datasCiclo[0].dataIso
  const dtFimIso = datasCiclo[datasCiclo.length - 1].dataIso

  let mmAntStr = String(mesAlvo - 1 === 0 ? 12 : mesAlvo - 1).padStart(2, '0')
  let mmAtualStr = String(mesAlvo).padStart(2, '0')
  const tituloFolha = `Folha de Ponto de 26/${mmAntStr} a 25/${mmAtualStr}`

  // Carregar lojas
  let lojas = []
  try {
    lojas = $app.findRecordsByFilter('lojas', '1=1', 'codigo', 100, 0)
  } catch (err) {
    return e.json(500, { error: 'Erro ao carregar lojas: ' + err })
  }

  const mapaLojas = {}
  for (let i = 0; i < lojas.length; i++) {
    const l = lojas[i]
    mapaLojas[l.id] = {
      id: l.id,
      codigo: l.getString('codigo'),
      nome: l.getString('nome'),
      local_tipo: l.getString('local_tipo'),
    }
  }

  // Carregar cargos: elegível para FOLHA DE PONTO somente quando
  // cargos.perfil_politica_chave é 'funcionario' ou 'confeiteira'.
  // Gerentes, supervisores, áreas e escritório (cargo de confiança) NÃO têm folha.
  const cargosElegiveisPonto = {}
  const PERFIS_COM_FOLHA = { funcionario: true, confeiteira: true }
  try {
    const cargos = $app.findRecordsByFilter('cargos', '1=1', '', 200, 0)
    for (let i = 0; i < cargos.length; i++) {
      const c = cargos[i]
      const perfilChave = (c.getString('perfil_politica_chave') || '').trim()
      const nomeLower = (c.getString('nome') || '').toLowerCase().trim()
      if (PERFIS_COM_FOLHA[perfilChave]) {
        cargosElegiveisPonto[c.id] = true
      } else if (!perfilChave && !nomeLower.includes('gerente')) {
        // Cargo sem perfil_politica_chave e sem nome de gerente: mantém o
        // comportamento anterior (elegível) para não derrubar folhas legítimas.
        cargosElegiveisPonto[c.id] = true
      }
    }
  } catch (_) {}

  // FÉRIAS PROGRAMADAS: coleta os dias dentro dos períodos de férias com
  // situacao 'Programado' do colaborador (periodo1/2/3 + ferias_eventos).
  // Esses dias são marcados como tipo_dia 'ferias', eh_folga false,
  // justificativa 'Férias programadas' — sem contar falta nem
  // creditar/debitar saldo de horas (o cálculo do front trata 'ferias' no
  // bloco B.2 de pontoCalculos.ts: horas zeradas, saldo zero).
  function coletarDatasFeriasProgramadas(colaboradorId) {
    const mapa = {}
    try {
      // Mesmo critério do front (pontoDiaFuturoFerias.ts): períodos em QUALQUER
      // situação ('Dentro do prazo', 'A vencer', 'Programado', 'Usufruído'...)
      // marcam férias — caso Leonardo L07: período 'Dentro do prazo' 16-30/11.
      const periodos = $app.findRecordsByFilter(
        'ferias_periodos',
        `colaborador_id = "${colaboradorId}"`,
        '',
        50,
        0,
      )
      for (let p = 0; p < periodos.length; p++) {
        const per = periodos[p]
        for (let n = 1; n <= 3; n++) {
          const ini = String(per.getString(`periodo${n}_inicio`) || '').split(/[T\s]/)[0]
          const fim = String(per.getString(`periodo${n}_fim`) || '').split(/[T\s]/)[0]
          if (ini && fim && fim >= ini) {
            let cursor = new Date(ini + 'T12:00:00Z')
            const dtFim = new Date(fim + 'T12:00:00Z')
            while (cursor.getTime() <= dtFim.getTime()) {
              const y = cursor.getUTCFullYear()
              const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
              const d = String(cursor.getUTCDate()).padStart(2, '0')
              mapa[`${y}-${m}-${d}`] = true
              cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        }
        try {
          const eventos = $app.findRecordsByFilter(
            'ferias_eventos',
            `periodo_id = "${per.id}"`,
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
                mapa[`${y}-${m}-${d}`] = true
                cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
              }
            }
          }
        } catch (_) {}
      }
    } catch (errFerias) {
      console.log(`[PONTO] Falha ao consultar férias programadas de ${colaboradorId}:`, errFerias)
    }
    return mapa
  }

  // Carregar colaboradores ativos
  let filtroColabs = 'situacao = "Ativo"'
  if (lojaIdFiltro && lojaIdFiltro !== 'todas') {
    filtroColabs += ` && loja_atuante_id = "${lojaIdFiltro}"`
  }

  let colabs = []
  try {
    colabs = $app.findRecordsByFilter('colaboradores', filtroColabs, 'nome_completo', 500, 0)
  } catch (err) {
    return e.json(500, { error: 'Erro ao listar colaboradores: ' + err })
  }

  const pontoFolhasCol = $app.findCollectionByNameOrId('ponto_folhas')
  const pontoLancCol = $app.findCollectionByNameOrId('ponto_lancamentos_diarios')

  let totalCriadas = 0
  let totalPuladas = 0
  const resumoPorLoja = {}

  // Processar cada colaborador elegível
  for (let i = 0; i < colabs.length; i++) {
    const colab = colabs[i]
    const cargoId = colab.getString('cargo_id')
    const lojaAtuanteId = colab.getString('loja_atuante_id')

    // 1. Validar se loja existe
    if (!lojaAtuanteId || !mapaLojas[lojaAtuanteId]) {
      continue
    }

    // 2. Regra de Elegibilidade: cargo_confianca é a fonte da verdade da exclusão da folha de ponto.
    // Cargo com perfil_politica_chave fora de funcionario/confeiteira (gerente,
    // supervisor, áreas, escritório) NÃO tem folha de ponto.
    const ehCargoConfianca = colab.getBool('cargo_confianca') === true
    const cargoElegivel = !cargoId || cargosElegiveisPonto[cargoId] === true
    if (ehCargoConfianca || !cargoElegivel) {
      continue
    }

    const lojaInfo = mapaLojas[lojaAtuanteId]
    const lojaCod = lojaInfo.codigo || ''
    const lojaNomeExibicao = `${lojaCod} - ${lojaInfo.nome}`

    if (!resumoPorLoja[lojaNomeExibicao]) {
      resumoPorLoja[lojaNomeExibicao] = { criadas: 0, puladas: 0 }
    }

    // 3. Idempotência: verificar se já existe folha para este colaborador nesta competência
    let jaExiste = false
    try {
      const existentes = $app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colab.id}" && competencia_ano = ${anoAlvo} && competencia_mes = ${mesAlvo}`,
        '',
        1,
        0,
      )
      if (existentes && existentes.length > 0) {
        jaExiste = true
      }
    } catch (_) {}

    if (jaExiste) {
      totalPuladas++
      resumoPorLoja[lojaNomeExibicao].puladas++
      continue
    }

    // 4. Determinar jornada correta:
    // - L3, L4, L5, L6: estritamente 8h
    // - L01: aceita 6h ou 8h (se tiver folha anterior 6h mantém 6h, caso contrário padrão 8h)
    // - Demais lojas: busca folha anterior ou padrão 8h
    let tipoJornada = '8h'
    const apenas8h = [
      'L03',
      'L04',
      'L05',
      'L3',
      'L4',
      'L5',
      'Loja 03',
      'Loja 04',
      'Loja 05',
      'Loja 06',
      'L6',
      'L06',
    ].some((prefix) => lojaCod.toUpperCase().includes(prefix.toUpperCase()))

    if (apenas8h) {
      tipoJornada = '8h'
    } else {
      // Tentar herdar a jornada do ciclo anterior do colaborador
      let mesAntComp = mesAlvo - 1
      let anoAntComp = anoAlvo
      if (mesAntComp === 0) {
        mesAntComp = 12
        anoAntComp -= 1
      }
      try {
        const fAnt = $app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colab.id}" && competencia_ano = ${anoAntComp} && competencia_mes = ${mesAntComp}`,
          '',
          1,
          0,
        )
        if (fAnt.length > 0) {
          const jAnt = fAnt[0].getString('tipo_jornada')
          if (jAnt === '6h' || jAnt === '8h') {
            tipoJornada = jAnt
          }
        }
      } catch (_) {}
    }

    // 5. Verificar saldos repassados da folha do mês anterior
    let mesAntComp = mesAlvo - 1
    let anoAntComp = anoAlvo
    if (mesAntComp === 0) {
      mesAntComp = 12
      anoAntComp -= 1
    }

    let saldoInicialNormal = 0
    let saldoInicialFeriado = 0
    try {
      const fAnt = $app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colab.id}" && competencia_ano = ${anoAntComp} && competencia_mes = ${mesAntComp}`,
        '',
        1,
        0,
      )
      if (fAnt.length > 0) {
        saldoInicialNormal = fAnt[0].getInt('saldo_repassado_normal_minutos') || 0
        saldoInicialFeriado = fAnt[0].getInt('saldo_repassado_feriado_minutos') || 0
      }
    } catch (_) {}

    // 6. Criar o registro mestre ponto_folhas
    const novaFolha = new Record(pontoFolhasCol)
    novaFolha.set('colaborador_id', colab.id)
    novaFolha.set('loja_atuante_id', lojaAtuanteId)
    novaFolha.set('competencia_ano', anoAlvo)
    novaFolha.set('competencia_mes', mesAlvo)
    novaFolha.set('periodo_inicio', dtInicioIso)
    novaFolha.set('periodo_fim', dtFimIso)
    novaFolha.set('titulo', tituloFolha)
    novaFolha.set('tipo_jornada', tipoJornada)
    novaFolha.set('status', 'Em preenchimento')
    novaFolha.set('saldo_inicial_normal_minutos', saldoInicialNormal)
    novaFolha.set('saldo_inicial_feriado_minutos', saldoInicialFeriado)
    novaFolha.set('saldo_normal_minutos', saldoInicialNormal)
    novaFolha.set('saldo_feriado_minutos', saldoInicialFeriado)
    novaFolha.set('total_horas_trabalhadas_minutos', 0)
    novaFolha.set('observacoes', `Folha gerada para o ciclo ${mesAlvo}/${anoAlvo}.`)

    $app.save(novaFolha)

    // 6.1 Férias programadas do colaborador para este ciclo
    const datasFeriasProgramadas = coletarDatasFeriasProgramadas(colab.id)

    // 6.2 Identificar afastamento aberto para o colaborador
    let afastamentoAbertoDataVig = null
    let afastamentoMotivo = ''
    try {
      const movs = $app.findRecordsByFilter(
        'colaborador_movimentacoes',
        `colaborador_id = "${colab.id}" && (tipo = "Afastamento" || tipo = "Retorno de afastamento")`,
        'data_vigencia,created',
        100,
        0,
      )
      for (let m = 0; m < movs.length; m++) {
        const mv = movs[m]
        const tipoMv = mv.getString('tipo')
        const vig = (mv.getString('data_vigencia') || '').split(/[T\s]/)[0]
        if (tipoMv === 'Afastamento') {
          afastamentoAbertoDataVig = vig
          afastamentoMotivo = mv.getString('motivo') || ''
        } else if (tipoMv === 'Retorno de afastamento') {
          if (vig >= (afastamentoAbertoDataVig || '')) {
            afastamentoAbertoDataVig = null
            afastamentoMotivo = ''
          }
        }
      }
    } catch (errMov) {
      console.log(`[PONTO] Falha ao verificar afastamentos de ${colab.id}:`, errMov)
    }

    // 7. Criar os lançamentos diários com regras de shopping x rua
    const isLojaShopping = lojaInfo.local_tipo === 'Loja de Shopping'
    // FASE 2 (v0.0.979, vigência 14/12/26): na 5x2 o FERIADO é o ÚNICO dia com
    // 100% — domingo de loja de RUA é dia COMUM, igual ao shopping. A 12/36
    // (escala_5x2 false/vazio) mantém a regra antiga de rua intacta.
    const escala5x2Loja = Boolean(lojaInfo.escala_5x2)

    for (let d = 0; d < datasCiclo.length; d++) {
      const item = datasCiclo[d]
      let bancoTipoInicial = 'normal'
      if (escala5x2Loja) {
        // 5x2: só feriado é banco 'feriado' (100%), rua e shopping iguais
        bancoTipoInicial = item.ehFeriado ? 'feriado' : 'normal'
      } else if (isLojaShopping) {
        // 12/36 Shopping: domingo trabalhado é dia COMUM (normal), só feriado é 100%
        bancoTipoInicial = item.ehFeriado ? 'feriado' : 'normal'
      } else {
        // 12/36 Rua: domingos e feriados vão para banco 'feriado' (regra antiga mantida)
        bancoTipoInicial = item.diaSemana === 'DOM' || item.ehFeriado ? 'feriado' : 'normal'
      }

      const ehAfastado =
        Boolean(afastamentoAbertoDataVig) && item.dataIso > afastamentoAbertoDataVig
      const ehDiaFerias = !ehAfastado && Boolean(datasFeriasProgramadas[item.dataIso])

      const lanc = new Record(pontoLancCol)
      lanc.set('folha_id', novaFolha.id)
      lanc.set('data', item.dataIso)
      lanc.set('dia_semana', item.diaSemana)
      lanc.set('dia_ordem', item.diaOrdem)
      lanc.set('eh_feriado', item.ehFeriado)
      lanc.set('nome_feriado', item.nomeFeriado || '')
      lanc.set(
        'tipo_dia',
        ehAfastado
          ? 'afastado'
          : ehDiaFerias
            ? 'ferias'
            : item.diaSemana === 'DOM'
              ? 'folga'
              : 'trabalho',
      )
      lanc.set('eh_folga', ehAfastado || ehDiaFerias ? false : item.diaSemana === 'DOM')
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
      lanc.set('banco_tipo', bancoTipoInicial)
      lanc.set('inconsistencias', '[]')
      lanc.set(
        'justificativa',
        ehAfastado
          ? afastamentoMotivo
            ? `Afastamento: ${afastamentoMotivo}`
            : 'Afastamento'
          : ehDiaFerias
            ? 'Férias programadas'
            : '',
      )
      $app.save(lanc)
    }

    totalCriadas++
    resumoPorLoja[lojaNomeExibicao].criadas++
  }

  // 8. Gravar auditoria detalhada do lote criado
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    audit.set('usuario_id', usuarioId)
    audit.set('entidade', 'ponto_folhas')
    audit.set('registro_id', `lote_ciclo_${anoAlvo}_${mesAlvo}`)
    audit.set('campo', 'GERAÇÃO AUTOMÁTICA/MANUAL DE FOLHAS DE PONTO DO CICLO')
    audit.set('valor_anterior', '')
    audit.set(
      'valor_novo',
      JSON.stringify({
        competencia_ano: anoAlvo,
        competencia_mes: mesAlvo,
        total_criadas: totalCriadas,
        total_puladas_existentes: totalPuladas,
        resumo_por_loja: resumoPorLoja,
        origem: body.origem || 'manual_rh',
      }),
    )
    audit.set(
      'justificativa',
      `Geração de folhas do ciclo ${mesAlvo}/${anoAlvo} (${totalCriadas} criadas, ${totalPuladas} existentes puladas). Disparado por ${usuarioNome}.`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('Falha ao registrar auditoria da geração do ciclo:', errAudit)
  }

  // 9. Notificar o RH com o resumo
  try {
    const notifCol = $app.findCollectionByNameOrId('notificacoes')
    const notif = new Record(notifCol)
    notif.set('titulo', `Folhas de Ponto do Ciclo ${mesAlvo}/${anoAlvo} Geradas`)
    notif.set(
      'descricao',
      `Ciclo ${mesAlvo}/${anoAlvo}: ${totalCriadas} nova(s) folha(s) de ponto criada(s) com sucesso. ${totalPuladas} já existiam e foram preservadas.`,
    )
    notif.set('perfil_alvo', 'Administrador,RH')
    notif.set('lida', false)
    notif.set('link', `/rh/folhas-ponto?ano=${anoAlvo}&mes=${mesAlvo}`)
    $app.save(notif)
  } catch (errNotif) {
    console.log('Falha ao criar notificacao de geracao de ciclo:', errNotif)
  }

  return e.json(200, {
    success: true,
    competencia_ano: anoAlvo,
    competencia_mes: mesAlvo,
    total_criadas: totalCriadas,
    total_puladas: totalPuladas,
    resumo_por_loja: resumoPorLoja,
  })
})

// Cron job diário: roda às 06:00 BRT (09:00 UTC) todo dia.
// Avalia se a data de hoje é o "dia 26 ou próximo dia útil caso o dia 26 tenha caído em sábado/domingo".
cronAdd('ponto_gerar_folhas_ciclo_diario', '0 9 * * *', () => {
  const agora = new Date()
  const diaHoje = agora.getUTCDate()
  const mesHoje = agora.getUTCMonth() + 1
  const anoHoje = agora.getUTCFullYear()
  const diaSemanaHoje = agora.getUTCDay() // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado

  // Regra de disparo:
  // - Se diaHoje === 26 e diaSemana não é sábado(6) nem domingo(0) -> DISPARA
  // - Se dia 26 foi sábado (diaHoje === 28, segunda-feira) -> DISPARA
  // - Se dia 26 foi domingo (diaHoje === 27, segunda-feira) -> DISPARA
  // Em qualquer outro dia, não é a data de virada de ciclo -> retorna sem executar.
  let ehDiaDeDisparo = false
  if (diaHoje === 26 && diaSemanaHoje !== 0 && diaSemanaHoje !== 6) {
    ehDiaDeDisparo = true
  } else if (diaHoje === 28 && diaSemanaHoje === 1) {
    // 28 é segunda -> 26 foi sábado
    ehDiaDeDisparo = true
  } else if (diaHoje === 27 && diaSemanaHoje === 1) {
    // 27 é segunda -> 26 foi domingo
    ehDiaDeDisparo = true
  }

  if (!ehDiaDeDisparo) {
    return
  }

  // FÉRIAS PROGRAMADAS: coleta os dias dentro dos períodos de férias com
  // situacao 'Programado' do colaborador (periodo1/2/3 + ferias_eventos).
  // Mesma marcação do endpoint: tipo_dia 'ferias', eh_folga false,
  // justificativa 'Férias programadas' — sem contar falta nem movimentar saldo.
  function coletarDatasFeriasProgramadasCron(colaboradorId) {
    const mapa = {}
    try {
      const periodos = $app.findRecordsByFilter(
        'ferias_periodos',
        `colaborador_id = "${colaboradorId}"`,
        '',
        50,
        0,
      )
      for (let p = 0; p < periodos.length; p++) {
        const per = periodos[p]
        for (let n = 1; n <= 3; n++) {
          const ini = String(per.getString(`periodo${n}_inicio`) || '').split(/[T\s]/)[0]
          const fim = String(per.getString(`periodo${n}_fim`) || '').split(/[T\s]/)[0]
          if (ini && fim && fim >= ini) {
            let cursor = new Date(ini + 'T12:00:00Z')
            const dtFim = new Date(fim + 'T12:00:00Z')
            while (cursor.getTime() <= dtFim.getTime()) {
              const y = cursor.getUTCFullYear()
              const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
              const d = String(cursor.getUTCDate()).padStart(2, '0')
              mapa[`${y}-${m}-${d}`] = true
              cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        }
        try {
          const eventos = $app.findRecordsByFilter(
            'ferias_eventos',
            `periodo_id = "${per.id}"`,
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
                mapa[`${y}-${m}-${d}`] = true
                cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
              }
            }
          }
        } catch (_) {}
      }
    } catch (errFerias) {
      console.log(`[CRON] Falha ao consultar férias programadas de ${colaboradorId}:`, errFerias)
    }
    return mapa
  }

  console.log(
    `[CRON] Executando geração automática de folhas do ciclo em ${diaHoje}/${mesHoje}/${anoHoje}...`,
  )

  // O novo ciclo que se inicia em 26 do mês corrente encerra em 25 do mês seguinte.
  // Portanto, a competência (mês de fechamento) é o mês seguinte.
  let compMes = mesHoje + 1
  let compAno = anoHoje
  if (compMes > 12) {
    compMes = 1
    compAno += 1
  }

  function calcularFeriadosMoveis(ano) {
    const a = ano % 19
    const b = Math.floor(ano / 100)
    const c = ano % 100
    const d = Math.floor(b / 4)
    const e2 = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e2 + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const mesPascoa = Math.floor((h + l - 7 * m + 114) / 31)
    const diaPascoa = ((h + l - 7 * m + 114) % 31) + 1

    const pascoa = new Date(Date.UTC(ano, mesPascoa - 1, diaPascoa, 12, 0, 0))
    const carnaval = new Date(pascoa.getTime() - 47 * 24 * 60 * 60 * 1000)
    const sextaSanta = new Date(pascoa.getTime() - 2 * 24 * 60 * 60 * 1000)
    const corpusChristi = new Date(pascoa.getTime() + 60 * 24 * 60 * 60 * 1000)

    function iso(d) {
      const y = d.getUTCFullYear()
      const mon = String(d.getUTCMonth() + 1).padStart(2, '0')
      const day = String(d.getUTCDate()).padStart(2, '0')
      return `${y}-${mon}-${day}`
    }

    const map = {}
    map[iso(carnaval)] = 'Carnaval'
    map[iso(sextaSanta)] = 'Sexta-feira Santa'
    map[iso(pascoa)] = 'Páscoa'
    map[iso(corpusChristi)] = 'Corpus Christi'
    return map
  }

  function obterNomeFeriadoCron(dataIso) {
    const mmdd = dataIso.slice(5)
    const fixos = {
      '01-01': 'Confraternização Universal',
      '04-21': 'Tiradentes',
      '05-01': 'Dia do Trabalho',
      '09-07': 'Independência do Brasil',
      '10-12': 'Nossa Senhora Aparecida',
      '11-02': 'Finados',
      '11-15': 'Proclamação da República',
      '11-20': 'Dia da Consciência Negra',
      '12-25': 'Natal',
    }
    if (fixos[mmdd]) return fixos[mmdd]
    const ano = parseInt(dataIso.slice(0, 4), 10)
    const moveis = calcularFeriadosMoveis(ano)
    return moveis[dataIso] || null
  }

  function gerarDatasCicloCron(ano, mes) {
    const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    let mesAnt = mes - 1
    let anoAnt = ano
    if (mesAnt === 0) {
      mesAnt = 12
      anoAnt -= 1
    }

    const dtInicio = new Date(Date.UTC(anoAnt, mesAnt - 1, 26, 12, 0, 0))
    const dtFim = new Date(Date.UTC(ano, mes - 1, 25, 12, 0, 0))

    const lista = []
    let cursor = new Date(dtInicio.getTime())
    let ordem = 1

    while (cursor.getTime() <= dtFim.getTime()) {
      const y = cursor.getUTCFullYear()
      const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
      const d = String(cursor.getUTCDate()).padStart(2, '0')
      const dataIso = `${y}-${m}-${d}`
      const diaSemanaIndex = cursor.getUTCDay()
      const feriadoNome = obterNomeFeriadoCron(dataIso)

      lista.push({
        dataIso: dataIso,
        diaSemana: diasSemana[diaSemanaIndex],
        diaOrdem: ordem++,
        ehFeriado: Boolean(feriadoNome),
        nomeFeriado: feriadoNome || '',
      })

      cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
    }
    return lista
  }

  const datasCiclo = gerarDatasCicloCron(compAno, compMes)
  const dtInicioIso = datasCiclo[0].dataIso
  const dtFimIso = datasCiclo[datasCiclo.length - 1].dataIso

  let mmAntStr = String(compMes - 1 === 0 ? 12 : compMes - 1).padStart(2, '0')
  let mmAtualStr = String(compMes).padStart(2, '0')
  const tituloFolha = `Folha de Ponto de 26/${mmAntStr} a 25/${mmAtualStr}`

  let lojas = []
  try {
    lojas = $app.findRecordsByFilter('lojas', '1=1', 'codigo', 100, 0)
  } catch (err) {
    console.log('[CRON] Erro ao carregar lojas:', err)
    return
  }

  const mapaLojas = {}
  for (let i = 0; i < lojas.length; i++) {
    const l = lojas[i]
    mapaLojas[l.id] = {
      id: l.id,
      codigo: l.getString('codigo'),
      nome: l.getString('nome'),
      local_tipo: l.getString('local_tipo'),
    }
  }

  const cargosElegiveisPontoCron = {}
  const PERFIS_COM_FOLHA_CRON = { funcionario: true, confeiteira: true }
  try {
    const cargos = $app.findRecordsByFilter('cargos', '1=1', '', 200, 0)
    for (let i = 0; i < cargos.length; i++) {
      const c = cargos[i]
      const perfilChave = (c.getString('perfil_politica_chave') || '').trim()
      const nomeLower = (c.getString('nome') || '').toLowerCase().trim()
      if (PERFIS_COM_FOLHA_CRON[perfilChave]) {
        cargosElegiveisPontoCron[c.id] = true
      } else if (!perfilChave && !nomeLower.includes('gerente')) {
        // Cargo sem perfil_politica_chave e sem nome de gerente: mantém o
        // comportamento anterior (elegível) para não derrubar folhas legítimas.
        cargosElegiveisPontoCron[c.id] = true
      }
    }
  } catch (_) {}

  let colabs = []
  try {
    colabs = $app.findRecordsByFilter(
      'colaboradores',
      'situacao = "Ativo"',
      'nome_completo',
      500,
      0,
    )
  } catch (err) {
    console.log('[CRON] Erro ao carregar colaboradores:', err)
    return
  }

  const pontoFolhasCol = $app.findCollectionByNameOrId('ponto_folhas')
  const pontoLancCol = $app.findCollectionByNameOrId('ponto_lancamentos_diarios')

  let totalCriadas = 0
  let totalPuladas = 0
  const resumoPorLoja = {}

  for (let i = 0; i < colabs.length; i++) {
    const colab = colabs[i]
    const cargoId = colab.getString('cargo_id')
    const lojaAtuanteId = colab.getString('loja_atuante_id')

    if (!lojaAtuanteId || !mapaLojas[lojaAtuanteId]) continue

    // Regra de Elegibilidade: cargo_confianca é a fonte da verdade da exclusão da folha.
    // Cargo com perfil_politica_chave fora de funcionario/confeiteira NÃO tem folha.
    const cronCargoConfianca = colab.getBool('cargo_confianca') === true
    const cronCargoElegivel = !cargoId || cargosElegiveisPontoCron[cargoId] === true
    if (cronCargoConfianca || !cronCargoElegivel) continue

    const lojaInfo = mapaLojas[lojaAtuanteId]
    const lojaCod = lojaInfo.codigo || ''
    const lojaNomeExibicao = `${lojaCod} - ${lojaInfo.nome}`

    if (!resumoPorLoja[lojaNomeExibicao]) {
      resumoPorLoja[lojaNomeExibicao] = { criadas: 0, puladas: 0 }
    }

    // Idempotência
    let jaExiste = false
    try {
      const existentes = $app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colab.id}" && competencia_ano = ${compAno} && competencia_mes = ${compMes}`,
        '',
        1,
        0,
      )
      if (existentes && existentes.length > 0) {
        jaExiste = true
      }
    } catch (_) {}

    if (jaExiste) {
      totalPuladas++
      resumoPorLoja[lojaNomeExibicao].puladas++
      continue
    }

    // Regra L3/L4/L5/L6: somente 8h
    let tipoJornada = '8h'
    const apenas8h = [
      'L03',
      'L04',
      'L05',
      'L3',
      'L4',
      'L5',
      'Loja 03',
      'Loja 04',
      'Loja 05',
      'Loja 06',
      'L6',
      'L06',
    ].some((prefix) => lojaCod.toUpperCase().includes(prefix.toUpperCase()))

    if (apenas8h) {
      tipoJornada = '8h'
    } else {
      let mesAntComp = compMes - 1
      let anoAntComp = compAno
      if (mesAntComp === 0) {
        mesAntComp = 12
        anoAntComp -= 1
      }
      try {
        const fAnt = $app.findRecordsByFilter(
          'ponto_folhas',
          `colaborador_id = "${colab.id}" && competencia_ano = ${anoAntComp} && competencia_mes = ${mesAntComp}`,
          '',
          1,
          0,
        )
        if (fAnt.length > 0) {
          const jAnt = fAnt[0].getString('tipo_jornada')
          if (jAnt === '6h' || jAnt === '8h') {
            tipoJornada = jAnt
          }
        }
      } catch (_) {}
    }

    // Saldos repassados
    let mesAntComp = compMes - 1
    let anoAntComp = compAno
    if (mesAntComp === 0) {
      mesAntComp = 12
      anoAntComp -= 1
    }
    let saldoInicialNormal = 0
    let saldoInicialFeriado = 0
    try {
      const fAnt = $app.findRecordsByFilter(
        'ponto_folhas',
        `colaborador_id = "${colab.id}" && competencia_ano = ${anoAntComp} && competencia_mes = ${mesAntComp}`,
        '',
        1,
        0,
      )
      if (fAnt.length > 0) {
        saldoInicialNormal = fAnt[0].getInt('saldo_repassado_normal_minutos') || 0
        saldoInicialFeriado = fAnt[0].getInt('saldo_repassado_feriado_minutos') || 0
      }
    } catch (_) {}

    const novaFolha = new Record(pontoFolhasCol)
    novaFolha.set('colaborador_id', colab.id)
    novaFolha.set('loja_atuante_id', lojaAtuanteId)
    novaFolha.set('competencia_ano', compAno)
    novaFolha.set('competencia_mes', compMes)
    novaFolha.set('periodo_inicio', dtInicioIso)
    novaFolha.set('periodo_fim', dtFimIso)
    novaFolha.set('titulo', tituloFolha)
    novaFolha.set('tipo_jornada', tipoJornada)
    novaFolha.set('status', 'Em preenchimento')
    novaFolha.set('saldo_inicial_normal_minutos', saldoInicialNormal)
    novaFolha.set('saldo_inicial_feriado_minutos', saldoInicialFeriado)
    novaFolha.set('saldo_normal_minutos', saldoInicialNormal)
    novaFolha.set('saldo_feriado_minutos', saldoInicialFeriado)
    novaFolha.set('total_horas_trabalhadas_minutos', 0)
    novaFolha.set(
      'observacoes',
      `Folha gerada automaticamente pelo job agendado em ${diaHoje}/${mesHoje}/${anoHoje}.`,
    )
    $app.save(novaFolha)

    // Férias programadas do colaborador para este ciclo
    const datasFeriasProgramadas = coletarDatasFeriasProgramadasCron(colab.id)

    // Verificar se há afastamento aberto para o colaborador
    let cronAfastamentoAbertoDataVig = null
    let cronAfastamentoMotivo = ''
    try {
      const movs = $app.findRecordsByFilter(
        'colaborador_movimentacoes',
        `colaborador_id = "${colab.id}" && (tipo = "Afastamento" || tipo = "Retorno de afastamento")`,
        'data_vigencia,created',
        100,
        0,
      )
      for (let m = 0; m < movs.length; m++) {
        const mv = movs[m]
        const tipoMv = mv.getString('tipo')
        const vig = (mv.getString('data_vigencia') || '').split(/[T\s]/)[0]
        if (tipoMv === 'Afastamento') {
          cronAfastamentoAbertoDataVig = vig
          cronAfastamentoMotivo = mv.getString('motivo') || ''
        } else if (tipoMv === 'Retorno de afastamento') {
          if (vig >= (cronAfastamentoAbertoDataVig || '')) {
            cronAfastamentoAbertoDataVig = null
            cronAfastamentoMotivo = ''
          }
        }
      }
    } catch (errMov) {
      console.log(`[CRON] Falha ao verificar afastamentos de ${colab.id}:`, errMov)
    }

    const isLojaShopping = lojaInfo.local_tipo === 'Loja de Shopping'
    // FASE 2 (v0.0.979, vigência 14/12/26): na 5x2 o FERIADO é o ÚNICO dia com
    // 100% — domingo de loja de RUA é dia COMUM, igual ao shopping. A 12/36
    // (escala_5x2 false/vazio) mantém a regra antiga de rua intacta.
    const escala5x2Loja = Boolean(lojaInfo.escala_5x2)

    for (let d = 0; d < datasCiclo.length; d++) {
      const item = datasCiclo[d]
      let bancoTipoInicial = 'normal'
      if (escala5x2Loja) {
        // 5x2: só feriado é banco 'feriado' (100%), rua e shopping iguais
        bancoTipoInicial = item.ehFeriado ? 'feriado' : 'normal'
      } else if (isLojaShopping) {
        // 12/36 Shopping: domingo trabalhado é dia COMUM (normal), só feriado é 100%
        bancoTipoInicial = item.ehFeriado ? 'feriado' : 'normal'
      } else {
        // 12/36 Rua: domingos e feriados vão para banco 'feriado' (regra antiga mantida)
        bancoTipoInicial = item.diaSemana === 'DOM' || item.ehFeriado ? 'feriado' : 'normal'
      }

      const ehAfastado =
        Boolean(cronAfastamentoAbertoDataVig) && item.dataIso > cronAfastamentoAbertoDataVig
      const ehDiaFerias = !ehAfastado && Boolean(datasFeriasProgramadas[item.dataIso])

      const lanc = new Record(pontoLancCol)
      lanc.set('folha_id', novaFolha.id)
      lanc.set('data', item.dataIso)
      lanc.set('dia_semana', item.diaSemana)
      lanc.set('dia_ordem', item.diaOrdem)
      lanc.set('eh_feriado', item.ehFeriado)
      lanc.set('nome_feriado', item.nomeFeriado || '')
      lanc.set(
        'tipo_dia',
        ehAfastado
          ? 'afastado'
          : ehDiaFerias
            ? 'ferias'
            : item.diaSemana === 'DOM'
              ? 'folga'
              : 'trabalho',
      )
      lanc.set('eh_folga', ehAfastado || ehDiaFerias ? false : item.diaSemana === 'DOM')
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
      lanc.set('banco_tipo', bancoTipoInicial)
      lanc.set('inconsistencias', '[]')
      lanc.set(
        'justificativa',
        ehAfastado
          ? cronAfastamentoMotivo
            ? `Afastamento: ${cronAfastamentoMotivo}`
            : 'Afastamento'
          : ehDiaFerias
            ? 'Férias programadas'
            : '',
      )
      $app.save(lanc)
    }

    totalCriadas++
    resumoPorLoja[lojaNomeExibicao].criadas++
  }

  // Auditoria
  try {
    let adminId = ''
    const adminUsers = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
    if (adminUsers.length > 0) {
      adminId = adminUsers[0].id
    }

    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    audit.set('usuario_id', adminId)
    audit.set('entidade', 'ponto_folhas')
    audit.set('registro_id', `cron_ciclo_${compAno}_${compMes}`)
    audit.set('campo', 'JOB AGENDADO: CRIAÇÃO AUTOMÁTICA DE FOLHAS DO CICLO')
    audit.set('valor_anterior', '')
    audit.set(
      'valor_novo',
      JSON.stringify({
        competencia_ano: compAno,
        competencia_mes: compMes,
        total_criadas: totalCriadas,
        total_puladas_existentes: totalPuladas,
        resumo_por_loja: resumoPorLoja,
        executado_em: agora.toISOString(),
      }),
    )
    audit.set(
      'justificativa',
      `Job agendado diário do dia 26/próximo dia útil gerou ${totalCriadas} folhas para o ciclo ${compMes}/${compAno} (${totalPuladas} existentes puladas).`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('[CRON] Erro ao gravar auditoria do cron:', errAudit)
  }

  // Notificação RH
  try {
    const notifCol = $app.findCollectionByNameOrId('notificacoes')
    const notif = new Record(notifCol)
    notif.set('titulo', `Job Agendado: Folhas do Ciclo ${compMes}/${compAno} Geradas`)
    notif.set(
      'descricao',
      `O sistema gerou automaticamente ${totalCriadas} folha(s) de ponto para o ciclo ${compMes}/${compAno}. ${totalPuladas} folha(s) já existentes foram preservadas.`,
    )
    notif.set('perfil_alvo', 'Administrador,RH')
    notif.set('lida', false)
    notif.set('link', `/rh/folhas-ponto?ano=${compAno}&mes=${compMes}`)
    $app.save(notif)
  } catch (errNotif) {
    console.log('[CRON] Erro ao criar notificacao do cron:', errNotif)
  }

  console.log(
    `[CRON] Concluído: ${totalCriadas} folhas criadas, ${totalPuladas} puladas para o ciclo ${compMes}/${compAno}.`,
  )
})
