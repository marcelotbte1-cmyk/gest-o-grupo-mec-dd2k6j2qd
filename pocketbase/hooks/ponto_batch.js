/// <reference path="../../pb_data/types.d.ts" />

// SALVAR EM LOTE — folha de ponto (correção do 429 "Too Many Requests" do autosave).
//
// O autosave antigo gravava CADA dia como um PATCH separado (uma folha = ~30
// requisições); com todas as lojas preenchendo no mesmo horário o rate limit do
// PocketBase estourava e o dado digitado se perdia. Esta rota recebe TODOS os
// dias alterados de uma folha numa ÚNICA requisição e persiste dentro de uma
// transação.
//
// TODAS as validações existentes continuam valendo, pois cada gravação passa
// pelos hooks de registro (ponto_bloqueio.js): janela de contrato (0261), dia
// futuro, férias (0262) e tranca D+1 — qualquer recusa em um dia aborta o lote
// inteiro com 400 e a mensagem original do bloqueio.

const PONTO_BATCH_CAMPOS = [
  'tipo_dia',
  'tipo_atestado',
  'atestado_dias',
  'atestado_referencia',
  'horas_justificadas_minutos',
  'horas_compensar_minutos',
  'eh_feriado',
  'nome_feriado',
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

routerAdd('POST', '/backend/v1/ponto/batch', (e) => {
  if (!e.auth) {
    return e.json(401, { message: 'Não autenticado.' })
  }

  const info = $apis.requestInfo(e)
  const body = (info && info.body) || {}
  const folhaId = String(body.folha_id || '')
  const dias = Array.isArray(body.dias) ? body.dias : []
  if (!folhaId || dias.length === 0) {
    return e.json(400, { message: 'folha_id e dias são obrigatórios.' })
  }
  if (dias.length > 40) {
    return e.json(400, { message: 'Lote muito grande (máximo de 40 dias por requisição).' })
  }

  try {
    const folha = $app.findRecordById('ponto_folhas', folhaId)
    if (!folha) {
      return e.json(404, { message: 'Folha de ponto não encontrada.' })
    }

    const gravados = []
    $app.runTransaction((tx) => {
      for (let i = 0; i < dias.length; i++) {
        const dia = dias[i] || {}
        const id = String(dia.id || '')
        if (!id) continue
        let rec = null
        try {
          rec = tx.findRecordById('ponto_lancamentos_diarios', id)
        } catch {
          continue
        }
        if (!rec || String(rec.get('folha_id') || '') !== folhaId) continue

        // JSVM não aceita objeto em Record.set(): campo a campo.
        for (let c = 0; c < PONTO_BATCH_CAMPOS.length; c++) {
          const campo = PONTO_BATCH_CAMPOS[c]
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

        tx.save(rec) // dispara os hooks de bloqueio — falha em um dia aborta o lote
        gravados.push({ id: id })
      }
    })

    return e.json(200, { ok: true, gravados: gravados })
  } catch (err) {
    const msg = String((err && err.message) || err || 'Falha ao salvar o lote de dias.')
    return e.json(400, { message: msg })
  }
})
