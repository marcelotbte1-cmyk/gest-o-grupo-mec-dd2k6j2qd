migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const raw = res.raw
      // Inspect raw: is it an array, object, string?
      let keys = []
      for (let k in res) {
        keys.push(k)
      }
      const rawLen = raw ? raw.length : -1
      const isArr = Array.isArray(raw)
      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'RAW_TYPE_' + typeof raw + '_len=' + rawLen + '_isArr=' + isArr,
        marca: 'Cacau Show',
        ativo: false,
        observacoes:
          'resKeys=' +
          keys.join(',') +
          ' rawType=' +
          (raw && raw.constructor ? raw.constructor.name : 'null'),
      })
      app.save(r)
    } catch (e) {}
  },
  (app) => {},
)
