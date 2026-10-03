// Executa imediatamente na inicialização para inspecionar
;(() => {
  try {
    const urls = {
      ifood:
        'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-948e3.xlsx',
      cielo:
        'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-3d467.xlsx',
      alelo:
        'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-226fe.xlsx',
    }
    const modelCol = $app.findCollectionByNameOrId('rh_modelos_documentos')
    const paramsCol = $app.findCollectionByNameOrId('parametros_rh')

    for (const key of ['ifood', 'cielo', 'alelo']) {
      try {
        const res = $http.send({ url: urls[key], method: 'GET' })
        let docRec = null
        try {
          docRec = $app.findFirstRecordByData('rh_modelos_documentos', 'nome', 'TEMP_FILE_' + key)
        } catch (_) {}
        if (!docRec) {
          docRec = new Record(modelCol)
          docRec.set('nome', 'TEMP_FILE_' + key)
          docRec.set('categoria', 'TEMP_INSPECT')
        }
        docRec.set('arquivo', $filesystem.fileFromBytes(res.body, key + '.xlsx'))
        $app.save(docRec)

        const mdRes = $documents.toMarkdown({ record: docRec, field: 'arquivo' })
        const md = mdRes.markdown || ''

        let paramRec = null
        try {
          paramRec = $app.findFirstRecordByData('parametros_rh', 'chave', 'SYNC_MD_' + key)
        } catch (_) {}
        if (!paramRec) {
          paramRec = new Record(paramsCol)
          paramRec.set('chave', 'SYNC_MD_' + key)
        }
        paramRec.set('valor', md.slice(0, 15000))
        paramRec.set('descricao', 'MD len=' + md.length + ' trunc=' + !!mdRes.truncated)
        $app.save(paramRec)

        if (md.length > 15000) {
          let p2 = null
          try {
            p2 = $app.findFirstRecordByData('parametros_rh', 'chave', 'SYNC_MD_' + key + '_p2')
          } catch (_) {}
          if (!p2) {
            p2 = new Record(paramsCol)
            p2.set('chave', 'SYNC_MD_' + key + '_p2')
          }
          p2.set('valor', md.slice(15000, 30000))
          p2.set('descricao', 'MD part 2')
          $app.save(p2)
        }
      } catch (innerErr) {
        let errRec = null
        try {
          errRec = $app.findFirstRecordByData('parametros_rh', 'chave', 'SYNC_ERR_' + key)
        } catch (_) {}
        if (!errRec) {
          errRec = new Record(paramsCol)
          errRec.set('chave', 'SYNC_ERR_' + key)
        }
        errRec.set('valor', (innerErr.message || String(innerErr)).slice(0, 5000))
        $app.save(errRec)
      }
    }
  } catch (topErr) {
    console.error('[SYNC_BOOT_ERR]', topErr)
  }
})()

routerAdd('GET', '/backend/v1/custom-inspect', (e) => {
  const q = e.request.url.query().get('key') || 'ifood'
  const offset = parseInt(e.request.url.query().get('offset') || '0', 10)
  const limit = parseInt(e.request.url.query().get('limit') || '40', 10)

  const rec = $app.findFirstRecordByData('rh_modelos_documentos', 'nome', 'TEMP_FILE_' + q)
  const mdRes = $documents.toMarkdown({ record: rec, field: 'arquivo' })
  const md = mdRes.markdown || ''

  const lines = md.split('\n')
  const sliced = lines.slice(offset, offset + limit)

  return e.json(200, {
    key: q,
    totalLines: lines.length,
    offset: offset,
    limit: limit,
    lines: sliced,
  })
})

// Cron job temporário para inspecionar os 3 arquivos XLSX
cronAdd('inspect_temp_xlsx', '* * * * *', () => {
  const paramsCol = $app.findCollectionByNameOrId('parametros_rh')

  for (const key of ['ifood', 'cielo', 'alelo']) {
    try {
      const rec = $app.findFirstRecordByData('rh_modelos_documentos', 'nome', 'TEMP_FILE_' + key)
      const mdRes = $documents.toMarkdown({ record: rec, field: 'arquivo' })
      const md = mdRes.markdown || ''
      const lines = md.split('\n').filter((l) => l.trim().length > 0)

      // Encontra linhas de tabela (| ... |)
      const tableLines = lines.filter((l) => l.startsWith('|') && l.endsWith('|'))

      // Cabeçalho da tabela: primeira linha que não é só separador (| --- | --- |)
      let headerLine = ''
      let headerIdx = -1
      for (let i = 0; i < tableLines.length; i++) {
        const l = tableLines[i]
        if (!l.includes('---')) {
          headerLine = l
          headerIdx = i
          break
        }
      }

      const headers = headerLine
        .split('|')
        .map((s) => s.trim())
        .filter((s, idx, arr) => idx > 0 && idx < arr.length - 1)

      // Linhas de dados (após separador)
      const dataRows = []
      for (let i = headerIdx + 1; i < tableLines.length; i++) {
        const l = tableLines[i]
        if (l.includes('---')) continue
        const cells = l
          .split('|')
          .map((s) => s.trim())
          .slice(1, -1)
        if (cells.length > 0) {
          dataRows.push(cells)
        }
      }

      // Estatísticas por coluna
      const colStats = {}
      headers.forEach((h, colIdx) => {
        const vals = dataRows.map((r) => r[colIdx]).filter((v) => v !== '' && v !== undefined)
        const setVals = Array.from(new Set(vals))
        colStats[h] = {
          colIdx: colIdx,
          totalRows: vals.length,
          distinctCount: setVals.length,
          samples: setVals.slice(0, 10),
        }
      })

      // Amostra de 3 linhas inteiras
      const sampleRowsNamed = dataRows.slice(0, 3).map((r) => {
        const obj = {}
        headers.forEach((h, idx) => {
          obj[h] = r[idx]
        })
        return obj
      })

      const info = {
        key: key,
        totalMdLines: lines.length,
        totalTableRows: tableLines.length,
        dataRowCount: dataRows.length,
        headers: headers,
        sampleRowsNamed: sampleRowsNamed,
        nonTableHead: lines.filter((l) => !l.startsWith('|')).slice(0, 15),
      }

      let pRes = null
      try {
        pRes = $app.findFirstRecordByData('parametros_rh', 'chave', 'ANALISE_DET_' + key)
      } catch (_) {}
      if (!pRes) {
        pRes = new Record(paramsCol)
        pRes.set('chave', 'ANALISE_DET_' + key)
      }
      pRes.set('valor', JSON.stringify(info).slice(0, 15000))
      pRes.set('descricao', 'Analise detalhada ' + key)
      $app.save(pRes)

      // Salva colStats separadamente
      let pCols = null
      try {
        pCols = $app.findFirstRecordByData('parametros_rh', 'chave', 'COLS_' + key)
      } catch (_) {}
      if (!pCols) {
        pCols = new Record(paramsCol)
        pCols.set('chave', 'COLS_' + key)
      }
      pCols.set('valor', JSON.stringify({ headers: headers, colStats: colStats }).slice(0, 15000))
      pCols.set('descricao', 'Colunas e stats ' + key)
      $app.save(pCols)
    } catch (errAnalise) {
      let pErr = null
      try {
        pErr = $app.findFirstRecordByData('parametros_rh', 'chave', 'ERR_ANALISE_' + key)
      } catch (_) {}
      if (!pErr) {
        pErr = new Record(paramsCol)
        pErr.set('chave', 'ERR_ANALISE_' + key)
      }
      pErr.set('valor', (errAnalise.message || String(errAnalise)).slice(0, 5000))
      $app.save(pErr)
    }
  }
})
