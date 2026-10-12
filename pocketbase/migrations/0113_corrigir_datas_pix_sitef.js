migrate(
  (app) => {
    // Corrige registros de conciliacao_lancamentos com ultima_fonte_importada = 'pix_cielo'
    // cuja data tem dia=09 e mês=01..12 (formato invertido pelo parser antigo: YYYY-MM-09).
    // Nova data = 2026-09-{mês antigo}, nova chave_dedup = `${loja_id}_2026-09-${mês antigo}`.
    // Se já existir registro com a nova chave_dedup, mescla valores de pixTef e remove o antigo.
    // Senão, atualiza data e chave_dedup.
    // Idempotente (rodar 2x não muda nada).
    try {
      const records = app.findRecordsByFilter(
        'conciliacao_lancamentos',
        "ultima_fonte_importada = 'pix_cielo' && data >= '2026-01-09 00:00:00.000Z' && data <= '2026-12-09 23:59:59.999Z'",
        'data',
        1000,
        0,
      )

      for (let i = 0; i < records.length; i++) {
        const rec = records[i]
        const dataStr = rec.get('data') || '' // ex: "2026-01-09 00:00:00.000Z"
        const dataApenas = String(dataStr).split(/[T\s]/)[0] // "2026-01-09"
        const partes = dataApenas.split('-')

        // Checa se o dia é 09 e o ano é 2026
        if (partes.length === 3 && partes[0] === '2026' && partes[2] === '09') {
          const mesAntigo = partes[1] // "01" .. "12"
          const diaNovo = mesAntigo // dia vira o mês antigo (ex: "01" .. "12")
          const mesNovo = '09' // mês correto é setembro
          const anoNovo = '2026'

          const novaDataIso = `${anoNovo}-${mesNovo}-${diaNovo}`
          const novaDataPb = `${novaDataIso} 00:00:00.000Z`
          const lojaId = rec.get('loja_id')
          const novaChaveDedup = `${lojaId}_${novaDataIso}`

          // Se já está com a nova chave e data correta (ex: rodada idempotente), pula
          if (rec.get('chave_dedup') === novaChaveDedup && dataApenas === novaDataIso) {
            continue
          }

          // Busca se já existe um registro com a nova chave_dedup
          let recDestino = null
          try {
            recDestino = app.findFirstRecordByData(
              'conciliacao_lancamentos',
              'chave_dedup',
              novaChaveDedup,
            )
          } catch (_) {
            recDestino = null
          }

          if (recDestino && recDestino.id !== rec.id) {
            // Já existe registro com a nova chave: mescla os valores de pixTef e remove o antigo
            let valoresDestino = {}
            try {
              valoresDestino = JSON.parse(JSON.stringify(recDestino.get('valores') || {}))
            } catch (_) {
              valoresDestino = {}
            }

            let valoresOrigem = {}
            try {
              valoresOrigem = JSON.parse(JSON.stringify(rec.get('valores') || {}))
            } catch (_) {
              valoresOrigem = {}
            }

            const pixOrigem = Number(valoresOrigem.pixTef) || 0
            if (pixOrigem > 0) {
              valoresDestino.pixTef = pixOrigem
            }

            // Recalcula totalDia do destino
            let total = 0
            const keys = Object.keys(valoresDestino)
            for (let k = 0; k < keys.length; k++) {
              const kName = keys[k]
              if (kName !== 'totalDia') {
                total += Number(valoresDestino[kName]) || 0
              }
            }
            valoresDestino.totalDia = Math.round(total * 100) / 100

            // Mescla taxas_operadoras se houver
            let taxasDestino = {}
            try {
              taxasDestino = JSON.parse(JSON.stringify(recDestino.get('taxas_operadoras') || {}))
            } catch (_) {
              taxasDestino = {}
            }
            let taxasOrigem = {}
            try {
              taxasOrigem = JSON.parse(JSON.stringify(rec.get('taxas_operadoras') || {}))
            } catch (_) {
              taxasOrigem = {}
            }
            if (taxasOrigem.pix_cielo) {
              taxasDestino.pix_cielo = taxasOrigem.pix_cielo
            }

            recDestino.set('valores', valoresDestino)
            recDestino.set('taxas_operadoras', taxasDestino)
            recDestino.set('ultima_fonte_importada', 'pix_cielo')
            app.save(recDestino)

            // Remove o registro antigo com data errada
            app.delete(rec)
          } else {
            // Não existe outro registro com a nova chave_dedup: atualiza a data e a chave
            rec.set('data', novaDataPb)
            rec.set('chave_dedup', novaChaveDedup)
            app.save(rec)
          }
        }
      }
    } catch (err) {
      console.log('Erro na migração 0113_corrigir_datas_pix_sitef:', err)
      throw err
    }
  },
  (app) => {
    // Reversão não é necessária para migração corretiva idempotente de dados corrompidos
  },
)
