/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0266 — Ponto L08: jornada diária de 7h20 (440 min) de seg a sábado.
 *
 * A L08 (Loja de Rua, hev3e8a658yxv9a, ponto_sabado_sem_limite=true) trabalha
 * 7h20/dia de segunda a sábado fechando 44h semanais (6 × 440 = 2640) — a MESMA
 * base diária do shopping, mas é loja de rua. Cria o campo bool
 * 'ponto_jornada_440' na coleção 'lojas' (padrão false) e marca true APENAS a
 * L08 (por id hev3e8a658yxv9a e por código/apelidos, resiliente a variações).
 *
 * Quando a flag está ativa, obterJornadaDiariaPrevistaMinutos (front) retorna
 * 440 min para TODOS os dias seg–sáb, sobrepondo a regra de rua (480/240) e a
 * exceção de sábado sem limite (480) — ponto_sabado_sem_limite da L08 deixa de
 * ser usado para jornada.
 *
 * Idempotente: campo só é criado se não existir; o flag true só é aplicado à
 * L08 (as demais lojas jamais recebem true) e lojas não-L08 com o flag ativo
 * por engano voltam a false.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('lojas')
    if (!collection.fields.getByName('ponto_jornada_440')) {
      collection.fields.add(new BoolField({ name: 'ponto_jornada_440' }))
      app.save(collection)
    }

    const ehL08 = (loja) => {
      if (String(loja.id || '') === 'hev3e8a658yxv9a') return true
      const codigo = String(loja.get('codigo') || '').toUpperCase()
      const nome = String(loja.get('nome') || '').toUpperCase()
      const apelidos = (loja.get('apelidos') || []).map((a) => String(a).toUpperCase())
      return (
        codigo === 'LOJA 08' ||
        codigo === 'L08' ||
        apelidos.includes('L08') ||
        apelidos.includes('L8') ||
        apelidos.includes('CACAU SHOW SANTA TERESINHA') ||
        nome.includes('SANTA TERESINHA')
      )
    }

    const lojas = app.findRecordsByFilter('lojas', '', '', 0, 0)
    for (const loja of lojas) {
      const deveSer = ehL08(loja)
      if (Boolean(loja.get('ponto_jornada_440')) !== deveSer) {
        loja.set('ponto_jornada_440', deveSer)
        app.save(loja)
      }
    }
    console.log('[0266] ponto_jornada_440 aplicado: true apenas na L08')
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('lojas')
    const campo = collection.fields.getByName('ponto_jornada_440')
    if (campo) {
      collection.fields.removeByName('ponto_jornada_440')
      app.save(collection)
    }
  },
)
