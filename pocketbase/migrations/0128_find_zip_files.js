migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const raw = res.raw
      // Find all filenames in the zip by looking for PK\x01\x02 (central directory header)
      // Central directory header signature: 0x50, 0x4B, 0x01, 0x02
      // filename length is at offset 28 (2 bytes little endian)
      // extra field length at offset 30 (2 bytes)
      // comment length at offset 32 (2 bytes)
      // filename starts at offset 46
      let files = []
      for (let i = 0; i < raw.length - 46; i++) {
        if (
          raw.charCodeAt(i) === 0x50 &&
          raw.charCodeAt(i + 1) === 0x4b &&
          raw.charCodeAt(i + 2) === 0x01 &&
          raw.charCodeAt(i + 3) === 0x02
        ) {
          const fnLen = raw.charCodeAt(i + 28) | (raw.charCodeAt(i + 29) << 8)
          const extraLen = raw.charCodeAt(i + 30) | (raw.charCodeAt(i + 31) << 8)
          const commentLen = raw.charCodeAt(i + 32) | (raw.charCodeAt(i + 33) << 8)
          const fn = raw.substr(i + 46, fnLen)
          files.push(fn)
          i += 45 + fnLen + extraLen + commentLen
        }
      }

      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'ZIP_FILES_' + files.length,
        marca: 'Cacau Show',
        ativo: false,
        observacoes: JSON.stringify(files.slice(0, 40)).slice(0, 500),
      })
      app.save(r)
    } catch (e) {}
  },
  (app) => {},
)
