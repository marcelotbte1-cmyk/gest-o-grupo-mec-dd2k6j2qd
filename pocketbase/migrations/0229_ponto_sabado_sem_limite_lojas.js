/// <reference path="../pb_data/types.d.ts" />
// 0229 — Ponto: exceção de sábado sem limite de 4h, por loja (Bloco 3 L08).
// Cria o campo bool 'ponto_sabado_sem_limite' na coleção 'lojas' (padrão false
// — sábado reduzido 4h/240min nas demais lojas de rua) e marca a Cacau Show
// Santa Teresinha ("Loja 08", apelidos L08/L8), que abre sábado até 21h.
// Idempotente: o campo só é criado se ainda não existir e o flag da loja só é
// setado se ainda estiver vazio/false.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('lojas')
    if (!collection.fields.getByName('ponto_sabado_sem_limite')) {
      collection.fields.add(new BoolField({ name: 'ponto_sabado_sem_limite' }))
      app.save(collection)
    }

    // Marca a L08 (Cacau Show Santa Teresinha) por código/apelidos, de forma
    // resiliente a variações de código: procura nas lojas cujo código ou
    // apelidos casem com L08 / Loja 08 / Santa Teresinha.
    const lojas = app.findRecordsByFilter('lojas', '', '', 0, 0)
    for (const loja of lojas) {
      const codigo = String(loja.get('codigo') || '').toUpperCase()
      const nome = String(loja.get('nome') || '').toUpperCase()
      const apelidos = (loja.get('apelidos') || []).map((a) => String(a).toUpperCase())
      const casa =
        codigo === 'LOJA 08' ||
        codigo === 'L08' ||
        apelidos.includes('L08') ||
        apelidos.includes('L8') ||
        apelidos.includes('CACAU SHOW SANTA TERESINHA') ||
        nome.includes('SANTA TERESINHA')
      if (casa && !loja.get('ponto_sabado_sem_limite')) {
        loja.set('ponto_sabado_sem_limite', true)
        app.save(loja)
      }
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('lojas')
    const campo = collection.fields.getByName('ponto_sabado_sem_limite')
    if (campo) {
      collection.fields.removeByName('ponto_sabado_sem_limite')
      app.save(collection)
    }
  },
)
