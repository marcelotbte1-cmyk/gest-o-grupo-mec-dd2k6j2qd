///
/// Hook pb_hooks: rota custom em lote para a matriz perfil_permissoes.
/// Rota: POST /backend/v1/perfil-permissoes/lote
/// Autenticação: token do usuário logado (Authorization header) — o SDK do
/// frontend (pb.send com URL absoluta) envia automaticamente.
/// Body: { operacoes: [
///   { perfil, modulo, acao, permitido }            // UPSERT por (perfil,modulo,acao)
///   { id, perfil }                                  // RENAME de linha por id
/// ] }
///
routerAdd(
  'POST',
  '/backend/v1/perfil-permissoes/lote',
  (e) => {
    const info = e.requestInfo()
    const auth = info.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Autenticação obrigatória' })
    }

    const body = info.body || {}
    const operacoes = body.operacoes
    if (!Array.isArray(operacoes) || operacoes.length === 0) {
      return e.json(400, { error: 'Envie operacoes: array não vazio' })
    }
    if (operacoes.length > 2000) {
      return e.json(400, { error: 'Máximo de 2000 operações por lote' })
    }

    const colecao = $app.findCollectionByNameOrId('perfil_permissoes')
    let ok = 0
    const falhas = []

    for (const op of operacoes) {
      try {
        if (op && op.id && typeof op.perfil === 'string') {
          // RENAME de linha existente
          const rec = $app.findRecordById('perfil_permissoes', op.id)
          rec.set('perfil', String(op.perfil))
          $app.save(rec)
          ok++
          continue
        }

        const perfil = op && op.perfil ? String(op.perfil).trim() : ''
        const modulo = op && op.modulo ? String(op.modulo).trim() : ''
        const acao = op && op.acao ? String(op.acao).trim() : ''
        const permitido = op ? Boolean(op.permitido) : false

        if (!perfil || !modulo || !acao) {
          throw new Error('Campos perfil, modulo e acao são obrigatórios')
        }
        if (['visualizar', 'criar', 'editar', 'excluir'].indexOf(acao) === -1) {
          throw new Error('Ação inválida: ' + acao)
        }

        // UPSERT por índice único (perfil, modulo, acao) — nunca deleta a linha.
        const registros = $app.findRecordsByFilter(
          'perfil_permissoes',
          'perfil = {:perfil} && modulo = {:modulo} && acao = {:acao}',
          '',
          1,
          0,
          { perfil: perfil, modulo: modulo, acao: acao },
        )

        let rec
        if (registros.length > 0) {
          rec = registros[0]
        } else {
          rec = new Record(colecao)
          rec.set('perfil', perfil)
          rec.set('modulo', modulo)
          rec.set('acao', acao)
        }
        rec.set('permitido', permitido)
        $app.save(rec)
        ok++
      } catch (erro) {
        falhas.push({
          op:
            op && op.modulo
              ? op.perfil + '/' + op.modulo + '/' + (op.acao || 'rename')
              : 'renomear',
          erro: String(erro && erro.message ? erro.message : erro),
        })
      }
    }

    return e.json(200, { ok: ok, falhas: falhas })
  },
  $apis.requireAuth(),
)
