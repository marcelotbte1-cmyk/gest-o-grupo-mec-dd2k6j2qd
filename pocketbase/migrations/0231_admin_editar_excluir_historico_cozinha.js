// 0231 — Bloco B: edição/exclusão pelo Administrador no Histórico + Cozinha como pseudo-loja
//
// 1) Regras de API: Administrador autenticado pode update/delete em
//    compras_pedidos, compras_pedido_itens, limpeza_pedidos e
//    limpeza_pedido_itens. Padrão da 0230: NUNCA @request.auth.loja_id (users
//    não tem esse campo — quebra o batch com 400); vínculo de loja via
//    @collection.usuarios_lojas. Isolamento das lojas mantido.
// 2) Seed idempotente da pseudo-loja Cozinha: codigo 'COZ', nome 'Cozinha',
//    local_tipo 'Loja de Rua', empresa_id da Retaguarda, qtd_caixas 0 —
//    criada apenas se não existir registro com codigo 'COZ'.
// 3) Opção 'Cozinha' nos selects de perfil (usuarios_lojas e users), para
//    contas de cozinha lançarem pedidos igual às lojas.

migrate(
  (app) => {
    // ---------- 1) Regras update/delete para o Administrador ----------
    const regraAdmin = "@request.auth.id != '' && @request.auth.perfil = 'Administrador'"

    const regraEscritorioPedidos =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || " +
      "@request.auth.perfil = 'Compras' || @request.auth.perfil = 'Compras/MNT' || @request.auth.perfil = 'Compras/Mnt'"

    const regraVinculoPedido =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id'

    const regraVinculoViaPedido =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id'

    const aplicar = (nomeColecao, regraVinculo) => {
      const col = app.findCollectionByNameOrId(nomeColecao)
      const regraBase =
        "@request.auth.id != '' && (" + regraEscritorioPedidos + ' || ' + regraVinculo + ')'
      // update/delete: admin (novo) OU regra existente (escritório ou loja vinculada)
      col.updateRule = '(' + regraAdmin + ') || ' + regraBase
      col.deleteRule = '(' + regraAdmin + ') || ' + regraBase
      app.save(col)
    }

    aplicar('compras_pedidos', regraVinculoPedido)
    aplicar('compras_pedido_itens', regraVinculoViaPedido)
    aplicar('limpeza_pedidos', regraVinculoPedido)
    aplicar('limpeza_pedido_itens', regraVinculoViaPedido)

    // ---------- 2) Seed idempotente da pseudo-loja Cozinha ----------
    try {
      const jaExiste = app.findFirstRecordByData('lojas', 'codigo', 'COZ')
      if (jaExiste) {
        console.log('0231: loja COZ (Cozinha) já existe — seed ignorado.')
      }
    } catch (_) {
      try {
        let empresaRetaguardaId = null
        try {
          const lojaRet = app.findFirstRecordByData('lojas', 'codigo', 'RET')
          if (lojaRet) {
            empresaRetaguardaId = lojaRet.get('empresa_id')
          }
        } catch (_) {}

        if (!empresaRetaguardaId) {
          try {
            const empresas = app.findRecordsByFilter('empresas', '1 = 1', 'razao_social', 1, 0)
            if (empresas.length > 0) {
              empresaRetaguardaId = empresas[0].id
            }
          } catch (_) {}
        }

        const lojasCol = app.findCollectionByNameOrId('lojas')
        const cozinha = new Record(lojasCol)
        cozinha.set('codigo', 'COZ')
        cozinha.set('nome', 'Cozinha')
        cozinha.set('segmento', 'Doceria e Cafeteria')
        cozinha.set('local_tipo', 'Loja de Rua')
        cozinha.set('qtd_caixas', 0)
        cozinha.set('percentual_gis', 0)
        cozinha.set('modulo_telemetria', false)
        cozinha.set('modulo_fornecedor', false)
        if (empresaRetaguardaId) {
          cozinha.set('empresa_id', empresaRetaguardaId)
        }
        app.save(cozinha)
        console.log('0231: loja COZ (Cozinha) criada.')
      } catch (errSeed) {
        console.log('0231: erro ao criar loja COZ:', errSeed)
      }
    }

    // ---------- 3) Opção 'Cozinha' nos selects de perfil ----------
    const incluirOpcaoCozinha = (nomeColecao, campo) => {
      try {
        const col = app.findCollectionByNameOrId(nomeColecao)
        const f = col.fields.getByName(campo)
        if (f && f.type === 'select' && Array.isArray(f.values) && !f.values.includes('Cozinha')) {
          f.values.push('Cozinha')
          app.save(col)
        }
      } catch (err) {
        console.log(`0231: aviso ao incluir opção Cozinha em ${nomeColecao}.${campo}:`, err)
      }
    }
    incluirOpcaoCozinha('usuarios_lojas', 'perfil')
    incluirOpcaoCozinha('users', 'perfil')
  },
  (app) => {
    // down: restaura update/delete nas regras da 0230 e remove a loja COZ
    const regraEscritorio =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || " +
      "@request.auth.perfil = 'Compras' || @request.auth.perfil = 'Compras/MNT' || @request.auth.perfil = 'Compras/Mnt'"

    const regraVinculoPedido =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id'

    const regraVinculoViaPedido =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id'

    const restaurar = (nomeColecao, regraVinculo) => {
      const col = app.findCollectionByNameOrId(nomeColecao)
      const regraBase =
        "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraVinculo + ')'
      col.updateRule = regraBase
      col.deleteRule = regraBase
      app.save(col)
    }

    restaurar('compras_pedidos', regraVinculoPedido)
    restaurar('compras_pedido_itens', regraVinculoViaPedido)
    restaurar('limpeza_pedidos', regraVinculoPedido)
    restaurar('limpeza_pedido_itens', regraVinculoViaPedido)

    try {
      const cozinha = app.findFirstRecordByData('lojas', 'codigo', 'COZ')
      if (cozinha) {
        app.delete(cozinha)
      }
    } catch (_) {}
  },
)
