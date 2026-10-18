migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const bytes = res.raw // byte array or string

      // Parse zip central directory to find sheet names or inspect workbook.xml
      // In ZIP, look for 'xl/workbook.xml'
      // Let's do a simple string search in the raw bytes for sheet names or .xml files!
      // raw might be a string or Array. Let's convert to string if possible or search slice
      let str = ''
      if (typeof bytes === 'string') {
        str = bytes
      } else if (bytes && bytes.length) {
        // slice portions
        const maxL = Math.min(bytes.length, 500000)
        let chars = []
        for (let i = 0; i < maxL; i++) {
          const c = bytes[i]
          if (c >= 32 && c <= 126) chars.push(String.fromCharCode(c))
          else chars.push(' ')
        }
        str = chars.join('')
      }

      // Search for <sheet name="..."
      let sheetNames = []
      const sheetRegex = /<sheet[^>]*name="([^"]+)"/g
      let match
      while ((match = sheetRegex.exec(str)) !== null) {
        sheetNames.push(match[1])
      }

      // Also look for BOLETOS columns: search for "BOLETO" or "VENCIMENTO" in strings
      const infoRecord = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'SHEETS_' + sheetNames.slice(0, 10).join('|').slice(0, 80),
        marca: 'Cacau Show',
        ativo: false,
        observacoes: JSON.stringify({
          sheets: sheetNames,
          totalSheets: sheetNames.length,
        }).slice(0, 500),
      })
      app.save(infoRecord)
    } catch (err) {
      const errRecord = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'SHEET_ERR_' + (err && err.message ? err.message.slice(0, 30) : 'unknown'),
        marca: 'Cacau Show',
        ativo: false,
        observacoes: '',
      })
      app.save(errRecord)
    }
  },
  (app) => {},
)
