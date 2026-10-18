migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const raw = res.raw

      // Look for PK\x01\x02 central directory where filename is workbook.xml
      let wbEntry = ''
      for (let i = 0; i < raw.length - 46; i++) {
        if (
          raw.charCodeAt(i) === 0x50 &&
          raw.charCodeAt(i + 1) === 0x4b &&
          raw.charCodeAt(i + 2) === 0x01 &&
          raw.charCodeAt(i + 3) === 0x02
        ) {
          const comp = raw.charCodeAt(i + 10) | (raw.charCodeAt(i + 11) << 8)
          const compSize =
            raw.charCodeAt(i + 20) |
            (raw.charCodeAt(i + 21) << 8) |
            (raw.charCodeAt(i + 22) << 16) |
            (raw.charCodeAt(i + 23) << 24)
          const uncompSize =
            raw.charCodeAt(i + 24) |
            (raw.charCodeAt(i + 25) << 8) |
            (raw.charCodeAt(i + 26) << 16) |
            (raw.charCodeAt(i + 27) << 24)
          const fnLen = raw.charCodeAt(i + 28) | (raw.charCodeAt(i + 29) << 8)
          const extraLen = raw.charCodeAt(i + 30) | (raw.charCodeAt(i + 31) << 8)
          const commentLen = raw.charCodeAt(i + 32) | (raw.charCodeAt(i + 33) << 8)
          const localOffset =
            raw.charCodeAt(i + 42) |
            (raw.charCodeAt(i + 43) << 8) |
            (raw.charCodeAt(i + 44) << 16) |
            (raw.charCodeAt(i + 45) << 24)
          const fn = raw.substr(i + 46, fnLen)
          if (fn.indexOf('workbook.xml') !== -1 && fn.indexOf('rels') === -1) {
            wbEntry =
              'fn=' +
              fn +
              ' comp=' +
              comp +
              ' cSize=' +
              compSize +
              ' uSize=' +
              uncompSize +
              ' offset=' +
              localOffset
            break
          }
        }
      }

      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'WB_ENTRY_' + wbEntry.slice(0, 80),
        marca: 'Cacau Show',
        ativo: false,
        observacoes: wbEntry,
      })
      app.save(r)
    } catch (e) {}
  },
  (app) => {},
)
