// CONFIGURAÇÕES DE APARÊNCIA — create robusto (correção do 400 "Failed to create record").
// A coleção tem exatamente um campo obrigatório (chave, text) e um índice UNIQUE
// nela (idx_conf_aparencia_chave). O front (src/services/aparencia.ts) só tenta
// create depois de um 404 na busca por chave = "tema_padrao", mas o create ainda
// assim podia voltar 400 por três motivos, todos tratados aqui:
//   1. payload sem chave (campo required) -> estampa 'tema_padrao';
//   2. atualizado_por_id inválido (relation users) -> limpa o campo;
//   3. conflito do índice único (registro 'tema_padrao' já existe, ex.: duas
//      abas criando ao mesmo tempo) -> aplica as cores no registro EXISTENTE
//      e devolve ele com 200, em vez de 400.
// FAIL-OPEN: erro interno do hook nunca impede o create (segue fluxo normal).
onRecordCreate((e) => {
  try {
    // 1. chave obrigatória: estampa o valor padrão quando vier vazio
    let chave = ''
    try {
      chave = String(e.record.getString('chave') || '').trim()
    } catch (_) {
      chave = ''
    }
    if (!chave) {
      chave = 'tema_padrao'
      try {
        e.record.set('chave', chave)
      } catch (_) {}
    }

    // 2. atualizado_por_id: relation users — valor que não resolve para um
    // usuário existente é limpo (não pode derrubar o create com 400).
    try {
      const relId = String(e.record.getString('atualizado_por_id') || '').trim()
      if (relId) {
        let existe = true
        try {
          $app.findRecordById('users', relId)
        } catch (_) {
          existe = false
        }
        if (!existe) {
          e.record.set('atualizado_por_id', '')
        }
      }
    } catch (_) {}

    // 3. conflito de chave única: atualiza o registro existente e devolve ele.
    let existing = null
    try {
      existing = $app.findFirstRecordByFilter(
        'configuracoes_aparencia',
        'chave = "' + chave.replace(/"/g, '') + '"',
      )
    } catch (_) {
      existing = null
    }
    if (existing && existing.id !== e.record.id) {
      const campos = [
        'cor_fundo',
        'cor_primaria',
        'cor_sidebar_fundo',
        'cor_sidebar_texto',
        'cor_erro',
        'atualizado_por_nome',
      ]
      for (let i = 0; i < campos.length; i++) {
        try {
          const v = e.record.getString(campos[i])
          if (v) {
            existing.set(campos[i], v)
          }
        } catch (_) {}
      }
      try {
        const relId2 = String(e.record.getString('atualizado_por_id') || '').trim()
        if (relId2) {
          existing.set('atualizado_por_id', relId2)
        }
      } catch (_) {}
      try {
        $app.unsafe().save(existing)
        return e.json(200, {
          id: existing.id,
          chave: existing.getString('chave'),
          cor_fundo: existing.getString('cor_fundo'),
          cor_primaria: existing.getString('cor_primaria'),
          cor_sidebar_fundo: existing.getString('cor_sidebar_fundo'),
          cor_sidebar_texto: existing.getString('cor_sidebar_texto'),
          cor_erro: existing.getString('cor_erro'),
          atualizado_por_nome: existing.getString('atualizado_por_nome'),
          updated: existing.getString('updated'),
        })
      } catch (erroMerge) {
        console.warn(
          'configuracoes_aparencia: falha ao mesclar create duplicado, segue fluxo normal',
          erroMerge,
        )
      }
    }

    return e.next()
  } catch (erroInterno) {
    console.warn('configuracoes_aparencia: aviso interno (create segue)', erroInterno)
    return e.next()
  }
}, 'configuracoes_aparencia')
