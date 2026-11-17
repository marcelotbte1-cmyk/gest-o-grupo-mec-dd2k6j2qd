// API rules do Mercado Semanal incluem o perfil customizado 'Compras/MNT'.
//
// Sintoma: usuário do perfil customizado 'Compras/MNT' tem acesso ao módulo
// /mercado-semanal na matriz de permissões (perfil customizado é tratado como
// escritório em ehPerfilLojaOuGerente), mas o PocketBase recusa o save do
// Catálogo de Itens com 400 — as API rules das coleções do módulo filtram pelo
// NOME EXATO do perfil e não incluem 'Compras/MNT':
//   - compras_catalogo_itens (create/update): só 'Administrador','Financeiro',
//     'Responsável pelas Compras','Compras'; delete ainda mais restrito.
//   - compras_pedidos / compras_pedido_itens: mesmo filtro nos writes.
//   - compras_auditoria: create já aberto a qualquer autenticado (nada a mudar).
// Observação: não existe coleção 'compras_faltantes' — itens faltantes ficam em
// compras_pedido_itens (situacao='Faltante'), coberta aqui.
//
// Novo estado (mesmas condições de 'Compras', em TODAS as abas do módulo):
//   - 'Compras/MNT' (e variante 'Compras/Mnt') listado junto de 'Compras'
//     em list/view/create/update das três coleções;
//   - delete de compras_catalogo_itens passa a aceitar o perfil também
//     (objetivo: acesso total ao módulo, criar/editar/excluir);
//   - delete de compras_pedidos/compras_pedido_itens inalterado
//     (Administrador, Financeiro e vínculo de loja — fluxo 'Meu Pedido').
//
// Idempotente: sobrescreve as rules com o mesmo valor.

const PERFIS_COMPRAS_MNT =
  "@request.auth.perfil = 'Compras' || @request.auth.perfil = 'Compras/MNT' || @request.auth.perfil = 'Compras/Mnt'"

migrate(
  (app) => {
    // 1. compras_catalogo_itens — acesso total: criar, editar e EXCLUIR
    const cat = app.findCollectionByNameOrId('compras_catalogo_itens')
    const regraCatEscrita = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || ${PERFIS_COMPRAS_MNT})`
    cat.createRule = regraCatEscrita
    cat.updateRule = regraCatEscrita
    cat.deleteRule = regraCatEscrita
    app.save(cat)
    console.log('[0226] compras_catalogo_itens: create/update/delete com Compras/MNT')

    // 2. compras_pedidos — Pedidos da Semana / Meu Pedido / Histórico
    const ped = app.findCollectionByNameOrId('compras_pedidos')
    const branchLoja =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id'
    const perfisLeitura =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras'"
    ped.listRule = `@request.auth.id != '' && (${perfisLeitura} || ${PERFIS_COMPRAS_MNT} || ${branchLoja})`
    ped.viewRule = ped.listRule
    ped.createRule = `@request.auth.id != '' && (${perfisLeitura} || ${PERFIS_COMPRAS_MNT} || ${branchLoja})`
    ped.updateRule = ped.createRule
    app.save(ped)
    console.log('[0226] compras_pedidos: regras com Compras/MNT')

    // 3. compras_pedido_itens — itens do pedido (inclui Faltante)
    const itens = app.findCollectionByNameOrId('compras_pedido_itens')
    const branchLojaItens = '@request.auth.loja_id = pedido_id.loja_id'
    itens.listRule = `@request.auth.id != '' && (${perfisLeitura} || ${PERFIS_COMPRAS_MNT} || ${branchLojaItens})`
    itens.viewRule = itens.listRule
    itens.createRule = `@request.auth.id != '' && (${perfisLeitura} || ${PERFIS_COMPRAS_MNT} || ${branchLojaItens})`
    itens.updateRule = itens.createRule
    // delete: mantém quem já excluía + perfil 'Compras/MNT' (acesso total)
    itens.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ${PERFIS_COMPRAS_MNT} || ${branchLojaItens})`
    app.save(itens)
    console.log('[0226] compras_pedido_itens: regras com Compras/MNT')
  },
  (app) => {
    const cat = app.findCollectionByNameOrId('compras_catalogo_itens')
    const regraCatOriginal =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')"
    cat.createRule = regraCatOriginal
    cat.updateRule = regraCatOriginal
    cat.deleteRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"
    app.save(cat)

    const ped = app.findCollectionByNameOrId('compras_pedidos')
    const regraLeituraPed =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
    const regraEscritaPed =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
    ped.listRule = regraLeituraPed
    ped.viewRule = regraLeituraPed
    ped.createRule = regraEscritaPed
    ped.updateRule = regraEscritaPed
    app.save(ped)

    const itens = app.findCollectionByNameOrId('compras_pedido_itens')
    const regraLeituraItens =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @request.auth.loja_id = pedido_id.loja_id)"
    const regraEscritaItens =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @request.auth.loja_id = pedido_id.loja_id)"
    itens.listRule = regraLeituraItens
    itens.viewRule = regraLeituraItens
    itens.createRule = regraEscritaItens
    itens.updateRule = regraEscritaItens
    itens.deleteRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.loja_id = pedido_id.loja_id)"
    app.save(itens)
  },
)
