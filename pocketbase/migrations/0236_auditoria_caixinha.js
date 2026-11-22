/// <reference path="../pb_data/types.d.ts" />
// Migração 0236 — Auditoria financeira do Caixinha (mesma mecânica do Cartão Empresa)
// Campos de auditoria/destinação/grupo de despesas em caixinha_movimentos. Idempotente.
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('caixinha_movimentos')
      if (!col) {
        console.log('[migration 0236] Coleção caixinha_movimentos não encontrada.')
        return
      }

      const colGrupos = app.findCollectionByNameOrId('despesas_grupos')
      const colDescricoes = app.findCollectionByNameOrId('despesas_descricoes')
      const colLojas = app.findCollectionByNameOrId('lojas')
      const colUsers = app.findCollectionByNameOrId('users')

      const adicoes = [
        [
          'status_auditoria',
          col.fields.getByName('status_auditoria')
            ? null
            : new SelectField({
                name: 'status_auditoria',
                values: ['Lancado', 'Auditado'],
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'classificacao',
          col.fields.getByName('classificacao')
            ? null
            : new SelectField({
                name: 'classificacao',
                values: ['Despesa', 'CMV'],
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'grupo_id',
          col.fields.getByName('grupo_id') || !colGrupos
            ? null
            : new RelationField({
                name: 'grupo_id',
                collectionId: colGrupos.id,
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'descricao_id',
          col.fields.getByName('descricao_id') || !colDescricoes
            ? null
            : new RelationField({
                name: 'descricao_id',
                collectionId: colDescricoes.id,
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'loja_destino_id',
          col.fields.getByName('loja_destino_id') || !colLojas
            ? null
            : new RelationField({
                name: 'loja_destino_id',
                collectionId: colLojas.id,
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'auditado_por_id',
          col.fields.getByName('auditado_por_id') || !colUsers
            ? null
            : new RelationField({
                name: 'auditado_por_id',
                collectionId: colUsers.id,
                maxSelect: 1,
                required: false,
              }),
        ],
        [
          'auditado_por_nome',
          col.fields.getByName('auditado_por_nome')
            ? null
            : new TextField({ name: 'auditado_por_nome', required: false }),
        ],
        [
          'auditado_em',
          col.fields.getByName('auditado_em')
            ? null
            : new DateField({ name: 'auditado_em', required: false }),
        ],
        [
          'auditoria_fechada_em',
          col.fields.getByName('auditoria_fechada_em')
            ? null
            : new DateField({ name: 'auditoria_fechada_em', required: false }),
        ],
        [
          'despesas_geradas_ids',
          col.fields.getByName('despesas_geradas_ids')
            ? null
            : new JSONField({ name: 'despesas_geradas_ids', required: false, maxSize: 2000000 }),
        ],
      ]

      let alterou = false
      for (const [nome, campo] of adicoes) {
        if (!campo) continue
        col.fields.add(campo)
        alterou = true
        console.log(`[migration 0236] Campo ${nome} adicionado a caixinha_movimentos.`)
      }
      if (alterou) {
        app.save(col)
        console.log('[migration 0236] Auditoria do caixinha aplicada.')
      } else {
        console.log('[migration 0236] Nada a fazer — campos já presentes.')
      }
    } catch (err) {
      console.log('[migration 0236] Erro ao aplicar campos de auditoria:', err)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('caixinha_movimentos')
      if (!col) return
      const nomes = [
        'status_auditoria',
        'classificacao',
        'grupo_id',
        'descricao_id',
        'loja_destino_id',
        'auditado_por_id',
        'auditado_por_nome',
        'auditado_em',
        'auditoria_fechada_em',
        'despesas_geradas_ids',
      ]
      let alterou = false
      for (const nome of nomes) {
        if (col.fields.getByName(nome)) {
          col.fields.removeByName(nome)
          alterou = true
        }
      }
      if (alterou) app.save(col)
    } catch (err) {
      /* ignore */
    }
  },
)
