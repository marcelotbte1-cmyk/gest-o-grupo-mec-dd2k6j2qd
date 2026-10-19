onRecordAfterCreateSuccess((e) => {
  if (
    e.record.collection().name === 'parametros_rh' &&
    e.record.getString('chave') === 'TRIGGER_TEST'
  ) {
    console.log('[TRIGGER_TEST FIRED] Running inspection...')
    try {
      const url =
        'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
      const res = $http.send({
        url: url,
        method: 'GET',
        timeout: 120,
      })

      console.log(
        '[TRIGGER_TEST] Download status:',
        res.statusCode,
        'size:',
        res.raw ? res.raw.length : 0,
      )

      const file = $filesystem.fileFromBytes(res.raw, 'despesas.xlsx')
      const anexoCol = $app.findCollectionByNameOrId('anexos')
      const anexoRec = new Record(anexoCol)
      anexoRec.set('entidade_tipo', 'fornecedor')
      anexoRec.set('entidade_id', 'diag_despesas')
      anexoRec.set('descricao', 'diag_despesas_temp')
      anexoRec.set('arquivo', file)
      $app.save(anexoRec)

      const { markdown, truncated } = $documents.toMarkdown({ record: anexoRec, field: 'arquivo' })
      console.log(
        '[TRIGGER_TEST] Markdown length:',
        markdown ? markdown.length : 0,
        'truncated:',
        truncated,
      )

      // Procurar "Consumo" ou "6.981" ou "Divulgação" no markdown
      const paramCol = $app.findCollectionByNameOrId('parametros_rh')

      // Quebrar em linhas e encontrar as linhas de L6 Consumo e L11 Divulgação
      const lines = (markdown || '').split('\n')
      const linesL6 = []
      const linesL11 = []
      let capturingL6 = false
      let capturingL11 = false

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (line.includes('DESPESAS - L6') || line.includes('L6')) {
          capturingL6 = true
        }
        if (line.includes('DESPESAS - L11') || line.includes('L11')) {
          capturingL11 = true
        }

        if (
          capturingL6 &&
          (line.includes('Consumo') ||
            line.includes('CONSUMO') ||
            line.includes('6.981') ||
            line.includes('7.181') ||
            line.includes('200'))
        ) {
          linesL6.push(`[${i}] ${line}`)
          if (linesL6.length > 50) capturingL6 = false
        }
        if (
          capturingL11 &&
          (line.includes('Divulga') ||
            line.includes('DIVULGA') ||
            line.includes('365') ||
            line.includes('480') ||
            line.includes('260') ||
            line.includes('220'))
        ) {
          linesL11.push(`[${i}] ${line}`)
          if (linesL11.length > 50) capturingL11 = false
        }
      }

      let pRec = null
      try {
        pRec = $app.findFirstRecordByData('parametros_rh', 'chave', 'DIAG_DUMP_RESULT')
      } catch (_) {
        pRec = new Record(paramCol)
        pRec.set('chave', 'DIAG_DUMP_RESULT')
      }
      pRec.set(
        'valor',
        JSON.stringify({
          linesL6: linesL6.slice(0, 30),
          linesL11: linesL11.slice(0, 30),
          totalMdLines: lines.length,
        }),
      )
      pRec.set('descricao', 'Resumo dump markdown L6 e L11')
      $app.save(pRec)

      $app.delete(anexoRec)
    } catch (err) {
      console.log('[TRIGGER_TEST ERROR]:', err)
    }
  }
  e.next()
})
