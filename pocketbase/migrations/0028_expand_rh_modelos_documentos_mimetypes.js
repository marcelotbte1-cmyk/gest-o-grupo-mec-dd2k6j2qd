migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (colModelos) {
      const arquivoField = colModelos.fields.getByName('arquivo')
      if (arquivoField) {
        // Amplia os mimeTypes aceitos para cobrir todas as variações de upload de navegadores,
        // incluindo docx (.docx, zip, octet-stream), doc, xlsx, pptx, pdf, txt, imagens
        arquivoField.mimeTypes = [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'application/octet-stream',
          'application/x-zip-compressed',
          'application/zip',
          'text/plain',
          'text/csv',
          'image/jpeg',
          'image/png',
          'image/webp',
        ]
        // Garantir tamanho adequado (15MB) e não-obrigatório
        arquivoField.maxSize = 15728640
        arquivoField.required = false
        arquivoField.maxSelect = 1
      }
      app.save(colModelos)
    }
  },
  (app) => {
    try {
      const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
      if (colModelos) {
        const arquivoField = colModelos.fields.getByName('arquivo')
        if (arquivoField) {
          arquivoField.mimeTypes = [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'text/plain',
            'image/jpeg',
            'image/png',
          ]
          app.save(colModelos)
        }
      }
    } catch (_) {}
  },
)
