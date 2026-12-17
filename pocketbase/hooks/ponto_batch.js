/// <reference path="../../pb_data/types.d.ts" />

// SALVAR EM LOTE — folha de ponto (correção do 429 "Too Many Requests" do autosave).
//
// O autosave antigo gravava CADA dia como um PATCH separado (uma folha = ~30
// requisições); com todas as lojas preenchendo no mesmo horário o rate limit do
// PocketBase estourava e o dado digitado se perdia. Esta rota recebe TODOS os
// dias alterados de uma folha numa ÚNICA requisição e persiste registro a
// registro com $app.save(rec), disparando os hooks de registro
// (ponto_bloqueio.js): janela de contrato (0261), dia futuro, férias e tranca
// D+1. SEM runTransaction — a JSVM do PocketBase não expõe $app.runTransaction
// e respondia 400 "Object has no member runTransaction", quebrando o autosave
// de todas as folhas. Um dia recusado pelo bloqueio entra no array 'falhados'
// com {id, mensagem} e os DEMAIS dias continuam sendo gravados; a resposta
// 200 { ok, gravados, falhados } deixa o front marcar só a linha recusada.
//
// JSVM: a lógica fica INLINE dentro do callback (nada de constantes/funções
// top-level referenciadas de dentro do callback — callbacks rodam em pool
// separado e o nome não resolve). `catch (_) {` com binding nomeado (o binding
// opcional `catch {` não é aceito de forma consistente pela JSVM).
//
// CORS: rotas custom /backend/v1/* não recebem os cabeçalhos automáticos do
// PocketBase (que cobrem apenas /api/*). O front em *.goskip.app faz preflight
// OPTIONS e bloqueia o fetch sem Access-Control-Allow-* — sem isso o browser
// lança TypeError e o autosave cai no fallback dia a dia (o 429 volta).

routerAdd('OPTIONS', '/backend/v1/ponto/batch', (e) => {
  const origem = e.request.header.get('Origin') || '*'
  e.response.header().set('Access-Control-Allow-Origin', origem)
  e.response.header().set('Access-Control-Allow-Methods', 'POST,OPTIONS')
  e.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
  e.response.header().set('Access-Control-Max-Age', '86400')
  return e.noContent(204)
})

routerAdd('POST', '/backend/v1/ponto/batch', (e) => {
  const responder = (ev, status, corpo) => {
    const origem = ev.request.header.get('Origin') || '*'
    ev.response.header().set('Access-Control-Allow-Origin', origem)
    ev.response.header().set('Access-Control-Allow-Methods', 'POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  try {
    let auth = null
    try {
      auth = e.auth
    } catch (_) {
      auth = null
    }
    if (!auth) {
      return responder(e, 401, { message: 'Não autenticado.' })
    }

    // requestInfo é método do evento (NÃO $apis.requestInfo — não existe na
    // JSVM do PocketBase v0.23+ e derrubava o deploy do hook com TypeError).
    const info = e.requestInfo()
    const body = (info && info.body) || {}
    const folhaId = String(body.folha_id || '')
    const dias = Array.isArray(body.dias) ? body.dias : []
    if (!folhaId || dias.length === 0) {
      return responder(e, 400, { message: 'folha_id e dias são obrigatórios.' })
    }
    if (dias.length > 40) {
      return responder(e, 400, { message: 'Lote muito grande (máximo de 40 dias por requisição).' })
    }

    const folha = $app.findRecordById('ponto_folhas', folhaId)
    if (!folha) {
      return responder(e, 404, { message: 'Folha de ponto não encontrada.' })
    }

    const gravados = []
    const falhados = []
    for (let i = 0; i < dias.length; i++) {
      const dia = dias[i] || {}
      const id = String(dia.id || '')
      if (!id) continue
      let rec = null
      try {
        rec = $app.findRecordById('ponto_lancamentos_diarios', id)
      } catch (_) {
        falhados.push({ id: id, mensagem: 'Lançamento não encontrado.' })
        continue
      }
      if (!rec || String(rec.getString('folha_id') || '') !== folhaId) {
        falhados.push({ id: id, mensagem: 'Lançamento não pertence à folha informada.' })
        continue
      }

      // JSVM não aceita objeto em Record.set(): campo a campo.
      const campos = [
        'tipo_dia',
        'tipo_atestado',
        'atestado_dias',
        'atestado_referencia',
        'horas_justificadas_minutos',
        'horas_compensar_minutos',
        'eh_feriado',
        'nome_feriado',
        'feriado_opcao',
        'eh_folga',
        'entrada',
        'intervalo1_saida',
        'intervalo1_retorno',
        'intervalo2_saida',
        'intervalo2_retorno',
        'saida',
        'horas_trabalhadas_minutos',
        'jornada_prevista_minutos',
        'credito_minutos',
        'debito_minutos',
        'saldo_dia_minutos',
        'banco_tipo',
        'justificativa',
      ]
      try {
        for (let c = 0; c < campos.length; c++) {
          const campo = campos[c]
          if (dia[campo] === undefined) continue
          rec.set(campo, dia[campo])
        }
        if (dia.inconsistencias !== undefined) {
          // Campo JSON: grava como string marshaled (aceito nativamente).
          rec.set(
            'inconsistencias',
            typeof dia.inconsistencias === 'string'
              ? dia.inconsistencias
              : JSON.stringify(dia.inconsistencias || []),
          )
        }

        // ESTAMPA preenchido_em: o front envia o valor quando o dia ganhou
        // batida. Grava APENAS se o registro está sem estampa — a estampa
        // existente NUNCA é sobrescrita (é a base do prazo D+1 do
        // ponto_bloqueio.js; sobrescrevê-la reabriria dia trancado).
        // (set dentro do onRecordUpdate não persiste nesta JSVM — prova real:
        // zero registros com preenchido_em na base apesar do hook estampar —
        // por isso a estampa agora vem do payload e é gravada AQUI.)
        if (dia.preenchido_em !== undefined) {
          let estampaAtual = ''
          try {
            estampaAtual = String(rec.getString('preenchido_em') || '').trim()
          } catch (_) {
            estampaAtual = ''
          }
          const estampaNova = String(dia.preenchido_em || '').trim()
          if (!estampaAtual && estampaNova) {
            rec.set('preenchido_em', estampaNova)
          }
        }

        $app.save(rec) // dispara os hooks de bloqueio ponto_bloqueio.js por registro
        gravados.push({ id: id })
      } catch (erroDia) {
        // Recusa do hook de bloqueio (Dia trancado, janela de contrato, dia
        // futuro, férias etc.): registra o dia como falhado e CONTINUA os demais.
        falhados.push({
          id: id,
          mensagem: String((erroDia && erroDia.message) || erroDia || 'Falha ao gravar o dia.'),
        })
      }
    }

    // RECALCULAR E PERSISTIR OS SALDOS DA FOLHA (corrige a dessincronização
    // "card do cabeçalho mostra 9:38, banco grava 2:38"): após gravar os dias,
    // soma saldo_dia_minutos dos lançamentos da folha separando dia de
    // dom/feriado, aplica o saldo_inicial e regrava ponto_folhas CAMPO A CAMPO
    // (JSVM não aceita objeto em Record.set() nem runTransaction). Falha aqui
    // NÃO aborta a resposta do lote — os dias já gravados permanecem.
    try {
      let normalMes = 0
      let feriadoMes = 0
      let compensar = 0
      let trabalhado = 0
      let justificado = 0
      let lancamento = null
      try {
        lancamento = $app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          'folha_id = {:fid}',
          'dia_ordem',
          500,
          0,
          { fid: folhaId },
        )
      } catch (_) {
        lancamento = null
      }
      // findRecordsByFilter devolve ARRAY JS simples nesta JSVM — .length() /
      // .get(i) morrem com "Value is not an object: 30" (o número 30 é o
      // próprio valor de .length chamado como função). Igual aos demais hooks
      // ponto_*: usar .length e [i].
      if (lancamento && lancamento.length > 0) {
        for (let i = 0; i < lancamento.length; i++) {
          const l = lancamento[i]
          if (!l) continue
          const sd = l.getInt('saldo_dia_minutos') || 0
          const hc = l.getInt('horas_compensar_minutos') || 0
          const ht = l.getInt('horas_trabalhadas_minutos') || 0
          const hj = l.getInt('horas_justificadas_minutos') || 0
          // FALTA INJUSTIFICADA NUNCA ENTRA no Banco de Horas: a regra do front
          // (recalcularEValidarGrade) já deixa o saldo_dia do dia de falta
          // injustificada em 0 (só falta justificada entra) — aqui é espelho
          // fiel do que os dias gravam, sem regra extra.
          // Mesmo critério do card Banco de Horas e do salvarGradePonto:
          // soma por banco_tipo ('feriado' vs 'normal') — NÃO por eh_feriado.
          const bt = String(l.getString('banco_tipo') || 'normal')
          if (bt === 'feriado') {
            feriadoMes += sd
          } else {
            normalMes += sd
          }
          compensar += hc
          trabalhado += ht
          justificado += hj
        }
      }
      const saldoInicialNormal = folha.getInt('saldo_inicial_normal_minutos') || 0
      const saldoInicialFeriado = folha.getInt('saldo_inicial_feriado_minutos') || 0
      folha.set('saldo_normal_minutos', normalMes + saldoInicialNormal)
      folha.set('saldo_feriado_minutos', feriadoMes + saldoInicialFeriado)
      folha.set('saldo_horas_compensar_minutos', compensar)
      folha.set('total_horas_trabalhadas_minutos', trabalhado)
      folha.set('total_horas_justificadas_minutos', justificado)
      $app.save(folha)
    } catch (erroSaldo) {
      console.warn(
        'ponto_batch: falha ao regravar saldos da folha ' +
          folhaId +
          ': ' +
          String((erroSaldo && erroSaldo.message) || erroSaldo || ''),
      )
    }

    return responder(e, 200, { ok: true, gravados: gravados, falhados: falhados })
  } catch (err) {
    const msg = String((err && err.message) || err || 'Falha ao salvar o lote de dias.')
    return responder(e, 400, { message: msg })
  }
})
