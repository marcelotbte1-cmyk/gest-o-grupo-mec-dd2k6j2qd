// Migração 0272 — SIMPLIFICAR GESTÃO DE ACESSOS.
// 1) usuarios_lojas.perfil: select fechado -> text (aceita qualquer perfil do
//    catálogo, inclusive personalizados como "Compras/Mnt" — fim do erro 400).
// 2) Backfill automático: para cada usuário que só tinha acesso via herança de
//    lojas do perfil (perfis_personalizados.lojas_vinculados) e NÃO tem vínculo
//    manual ativo em usuarios_lojas, cria os vínculos com ativo=true e o perfil
//    do catálogo. Usuários com vínculo manual ficam intocados.
migrate(
  (app) => {
    // 1) select -> text
    const col = app.findCollectionByNameOrId('usuarios_lojas')
    const campoPerfil = col.fields.getByName('perfil')
    if (campoPerfil && campoPerfil.type === 'select') {
      col.fields.removeByName('perfil')
      col.fields.add(
        new TextField({
          name: 'perfil',
          max: 120,
        }),
      )
      app.save(col)
    }

    // 2) Backfill de vínculos por herança do perfil
    const perfis = app.findAllRecords('perfis_personalizados')
    const lojasCache = {}
    for (const p of perfis) {
      const perfilKey = p.getString('perfil_key')
      const lojasVinculados = p.get('lojas_vinculados') || []
      if (!perfilKey || lojasVinculados.length === 0) continue

      // Usuários do catálogo users cujo perfil casa com a chave ou o nome
      const usuarios = app.findRecordsByFilter(
        'users',
        "perfil = '" + perfilKey.replace(/'/g, "\\'") + "'",
        '',
        0,
        0,
      )
      for (const u of usuarios) {
        const usuarioId = u.getString('id')
        // Vínculos atuais (ativos OU inativos) — se já existem, o usuário tem
        // gestão manual e NÃO é tocado pelo backfill.
        const vinculados = app.findRecordsByFilter(
          'usuarios_lojas',
          "usuario_id = '" + usuarioId + "'",
          '',
          1,
          0,
        )
        if (vinculados.length > 0) continue

        let principal = true
        for (const lojaId of lojasVinculados) {
          if (!lojaId) continue
          let codigo = lojasCache[lojaId]
          if (codigo === undefined) {
            try {
              const loja = app.findRecordById('lojas', lojaId)
              codigo = loja.getString('codigo')
            } catch (e) {
              codigo = ''
            }
            lojasCache[lojaId] = codigo
          }
          const novo = new Record(app.findCollectionByNameOrId('usuarios_lojas'))
          novo.set('usuario_id', usuarioId)
          novo.set('loja_id', lojaId)
          novo.set('perfil', perfilKey)
          novo.set('loja', codigo || lojaId)
          novo.set('loja_principal', principal)
          novo.set('ativo', true)
          app.save(novo)
          principal = false
        }
      }
    }
  },
  (app) => {
    // Down: restaura o select fechado (vínculos com perfil fora da lista podem
    // ficar com o valor preservado como texto — sem exclusão de dados).
    const col = app.findCollectionByNameOrId('usuarios_lojas')
    const campoPerfil = col.fields.getByName('perfil')
    if (campoPerfil && campoPerfil.type === 'text') {
      col.fields.removeByName('perfil')
      col.fields.add(
        new SelectField({
          name: 'perfil',
          maxSelect: 1,
          values: [
            'Funcionário',
            'Gerente',
            'Auxiliar financeiro',
            'Financeiro',
            'Administrador',
            'RH',
            'Loja',
            'Gerente de Loja',
            'Compras/Logística',
          ],
        }),
      )
      app.save(col)
    }
  },
)
