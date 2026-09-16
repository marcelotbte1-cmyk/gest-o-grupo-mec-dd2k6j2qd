/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (colModelos) {
      const arquivoField = colModelos.fields.getByName('arquivo')
      if (arquivoField) {
        // Deixar mimeTypes vazio desabilita o validador restritivo de MIME type no PocketBase,
        // permitindo qualquer anexo (.docx exportado de Google Docs/LibreOffice, pdf, doc, imagens, etc.)
        // sem rejeições de validação 400.
        arquivoField.mimeTypes = []
        arquivoField.maxSize = 20971520 // 20MB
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
          ]
          app.save(colModelos)
        }
      }
    } catch (_) {}
  },
)
