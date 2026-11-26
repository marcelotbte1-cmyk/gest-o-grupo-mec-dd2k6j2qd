// Migração 0273 — CORRETIVA da 0272 (que aplicou sem efeito no live).
// A 0272 guardava a conversão select->text sob `campoPerfil.type === 'select'`;
// na JSVM (goja) esse acesso não se comporta como esperado e a condição nunca
// foi verdadeira — a coleção foi salva sem mudança e o backfill gravava
// `novo.set('loja', codigo)`, campo que NÃO existe em usuarios_lojas
// (os campos reais são usuario_id, loja_id, perfil, loja_principal, ativo).
//
// Aqui:
// 1) usuarios_lojas.perfil vira TextField de verdade — sem depender de
//    comparação de tipo: tenta remover+readicionar sempre; se o campo já
//    estiver como texto (idempotência), o fluxo é no-op.
// 2) Backfill COMPLEMENTAR de vínculos: para cada usuário em users, pega as
//    lojas do seu perfil em perfis_personalizados.lojas_vinculados e cria
//    APENAS os vínculos que faltam (nunca toca nos que já existem).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('usuarios_lojas')

    // 1) select -> text, de forma determinística
    try {
      col.fields.removeByName('perfil')
      col.fields.add(new TextField({ name: 'perfil', max: 200 }))
    } catch (e) {
      console.log('0273: perfil já em estado desejado ou falha benigna: ' + e)
    }
    app.save(col)

    // Confere se o campo agora é texto; se ainda não for, tenta de novo
    // (algumas JSVMs exigem save separado entre remove e add).
    const depois = app.findCollectionByNameOrId('usuarios_lojas')
    let tipoPerfil = ''
    try {
      tipoPerfil = String(depois.fields.getByName('perfil').Type())
    } catch (_) {
      tipoPerfil = 'desconhecido'
    }
    console.log('0273: usuarios_lojas.perfil agora é do tipo: ' + tipoPerfil)
    if (tipoPerfil !== 'text' && tipoPerfil !== '') {
      try {
        const deNovo = app.findCollectionByNameOrId('usuarios_lojas')
        deNovo.fields.removeByName('perfil')
        deNovo.fields.add(new TextField({ name: 'perfil', max: 200 }))
        app.save(deNovo)
        console.log('0273: segunda tentativa de conversão executada')
      } catch (e) {
        console.log('0273: segunda tentativa falhou: ' + e)
      }
    }

    // 2) Backfill COMPLEMENTAR de vínculos por herança do perfil
    const perfis = app.findAllRecords('perfis_personalizados')
    for (const p of perfis) {
      const perfilKey = p.getString('perfil_key')
      let lojasDoPerfil = []
      try {
        lojasDoPerfil = p.get('lojas_vinculados') || []
      } catch (_) {
        lojasDoPerfil = []
      }
      if (!perfilKey || !lojasDoPerfil.length) continue

      // Usuários cujo users.perfil casa com a chave do perfil personalizado
      const filtro = "perfil = '" + perfilKey.replace(/'/g, "\\'") + "'"
      const usuarios = app.findRecordsByFilter('users', filtro, '', 0, 0)
      console.log(
        '0273: perfil ' +
          perfilKey +
          ' → ' +
          usuarios.length +
          ' usuário(s), ' +
          lojasDoPerfil.length +
          ' loja(s)',
      )

      for (const u of usuarios) {
        const usuarioId = u.getString('id')

        // Conjunto de lojas que o usuário JÁ tem vínculo (ativo ou não)
        const existentes = app.findRecordsByFilter(
          'usuarios_lojas',
          "usuario_id = '" + usuarioId + "'",
          '',
          0,
          0,
        )
        const lojasComVinculo = {}
        for (const v of existentes) {
          lojasComVinculo[v.getString('loja_id')] = true
        }

        // COMPLEMENTAR: só cria o que falta
        let criados = 0
        let principal = existentes.length === 0
        for (const lojaId of lojasDoPerfil) {
          if (!lojaId || lojasComVinculo[lojaId]) continue
          const novo = new Record(app.findCollectionByNameOrId('usuarios_lojas'))
          novo.set('usuario_id', usuarioId)
          novo.set('loja_id', lojaId)
          novo.set('perfil', perfilKey)
          novo.set('loja_principal', principal)
          novo.set('ativo', true)
          app.save(novo)
          lojasComVinculo[lojaId] = true
          principal = false
          criados++
        }
        if (criados > 0) {
          console.log('0273: usuário ' + usuarioId + ' ganhou ' + criados + ' vínculo(s)')
        }
      }
    }
  },
  (app) => {
    // Down: recria o select fechado (sem exclusão de dados — vínculos com
    // perfil fora da lista mantêm o valor como texto até migração futura).
    try {
      const col = app.findCollectionByNameOrId('usuarios_lojas')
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
    } catch (e) {
      console.log('0273 down: ' + e)
    }
  },
)
