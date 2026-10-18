migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const raw = res.raw

      // Search sharedStrings.xml or decompress xl/workbook.xml
      // Or let's inspect local file headers PK\x03\x04
      // Local header:
      // 0..3: PK\x03\x04
      // 8..9: compression method (0 = uncompressed, 8 = deflate)
      // 18..21: compressed size
      // 22..25: uncompressed size
      // 26..27: filename length
      // 28..29: extra field length
      // 30: filename
      // 30 + fnLen + extraLen: file data

      // Let's find "xl/workbook.xml" local header:
      let wbXml = ''
      for (let i = 0; i < raw.length - 30; i++) {
        if (
          raw.charCodeAt(i) === 0x50 &&
          raw.charCodeAt(i + 1) === 0x4b &&
          raw.charCodeAt(i + 2) === 0x03 &&
          raw.charCodeAt(i + 3) === 0x04
        ) {
          const comp = raw.charCodeAt(i + 8) | (raw.charCodeAt(i + 9) << 8)
          const compSize =
            raw.charCodeAt(i + 18) |
            (raw.charCodeAt(i + 19) << 8) |
            (raw.charCodeAt(i + 20) << 16) |
            (raw.charCodeAt(i + 21) << 24)
          const uncompSize =
            raw.charCodeAt(i + 22) |
            (raw.charCodeAt(i + 23) << 8) |
            (raw.charCodeAt(i + 24) << 16) |
            (raw.charCodeAt(i + 25) << 24)
          const fnLen = raw.charCodeAt(i + 26) | (raw.charCodeAt(i + 27) << 8)
          const extraLen = raw.charCodeAt(i + 28) | (raw.charCodeAt(i + 29) << 8)
          const fn = raw.substr(i + 30, fnLen)
          if (fn === 'xl/workbook.xml') {
            // If comp === 0, it's uncompressed!
            // If comp === 8, it's deflate. In pb_hooks or migrations we don't have zlib, BUT $security or raw string?
            wbXml = 'fn=' + fn + ' comp=' + comp + ' compSize=' + compSize + ' uncomp=' + uncompSize
            break
          }
        }
      }

      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'WB_INFO_' + wbXml.slice(0, 80),
        marca: 'Cacau Show',
        ativo: false,
        observacoes: wbXml,
      })
      app.save(r)
    } catch (e) {}
  },
  (app) => {},
)
