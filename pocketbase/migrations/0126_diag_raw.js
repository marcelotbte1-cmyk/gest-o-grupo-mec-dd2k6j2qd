migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      // res.raw in Goja may be a string with binary data or a Uint8Array
      // Let's inspect type of res.raw
      const t = typeof res.raw
      const bodyStr = res.body
      let found = []
      // In zip files, file names are uncompressed in local headers: PK\x03\x04 followed by header with file name
      // Let's check if "xl/worksheets/sheet" is present
      const s = typeof bodyStr === 'string' ? bodyStr : ''
      const idx = s.indexOf('xl/workbook.xml')

      // Save diagnostic
      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'RAW_INFO_t=' + t + '_idx=' + idx + '_len=' + s.length,
        marca: 'Cacau Show',
        ativo: false,
        observacoes: 'status=' + res.statusCode,
      })
      app.save(r)
    } catch (err) {}
  },
  (app) => {},
)
