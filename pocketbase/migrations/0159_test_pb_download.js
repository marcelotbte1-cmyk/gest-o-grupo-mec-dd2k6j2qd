migrate(
  (app) => {
    const res1 = $http.send({
      url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/grupo-de-despesas-d3201.xlsx',
      method: 'GET',
    })
    const res2 = $http.send({
      url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/fornecedores-88336.xlsx',
      method: 'GET',
    })

    const tempCol = app.findCollectionByNameOrId('configuracoes_aparencia')
    const rec = new Record(tempCol)
    rec.set('chave', 'temp_xlsx_dump_' + Date.now())
    // Let's store raw or length in config_customizada
    const txt1 = res1.raw ? res1.raw.slice(0, 500) : ''
    const txt2 = res2.raw ? res2.raw.slice(0, 500) : ''
    rec.set('cor_fundo', 'len1:' + (res1.raw ? res1.raw.length : 0) + ',s1:' + res1.statusCode)
    rec.set('cor_primaria', 'len2:' + (res2.raw ? res2.raw.length : 0) + ',s2:' + res2.statusCode)
    function toHex(str) {
      var hex = ''
      for (var i = 0; i < str.length; i++) {
        var code = str.charCodeAt(i) & 0xff
        var h = code.toString(16)
        if (h.length < 2) h = '0' + h
        hex += h
      }
      return hex
    }
    const f1 = $files.newFileFromBytes(res1.raw, 'grupos.xlsx')
    const f2 = $files.newFileFromBytes(res2.raw, 'fornecedores.xlsx')

    const modCol = app.findCollectionByNameOrId('rh_modelos_documentos')
    const recDoc1 = new Record(modCol)
    recDoc1.set('nome', 'TEMP_XLSX_GRUPOS')
    recDoc1.set('arquivo', f1)
    app.save(recDoc1)

    const recDoc2 = new Record(modCol)
    recDoc2.set('nome', 'TEMP_XLSX_FORNECEDORES')
    recDoc2.set('arquivo', f2)
    app.save(recDoc2)

    rec.set('cor_sidebar_fundo', 'saved_records:' + recDoc1.id + ',' + recDoc2.id)
    app.save(rec)
  },
  (app) => {},
)
