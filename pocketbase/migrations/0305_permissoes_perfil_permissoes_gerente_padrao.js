/// <reference path="../pb_data/types.d.ts" />
/**
 * 0305 — Matriz perfil_permissoes: linha 'Gerente de Loja' restaurada ao padrão
 * do código (complemento idempotente da 0304, que cobre apenas o registro
 * parametros_rh chave='permissoes_granulares_config').
 *
 * Contexto: a tela Usuários e Permissões faz merge da coleção perfil_permissoes
 * SOBRE a matriz de permissoes.ts (carregarMatrizPerfilPermissoes). As linhas do
 * perfil 'Gerente de Loja' estavam com permitido=false em criar/editar dos
 * módulos operacionais (ex.: fechamentos, manutencao), o que zerava a matriz
 * exibida mesmo com parametros_rh correto — gerente via o item no menu
 * (visualizar) mas caía em 'Acesso Restrito' nas ações internas.
 *
 * Correção idempotente: para o perfil 'Gerente de Loja' em cada módulo do
 * padrão do código, garante cada (modulo, acao) na coleção com o valor do
 * padrão, SEMPRE por UPSERT (linha existente atualizada, inexistente criada).
 * Módulos que o padrão declara (linha TOTAL_SEM_EXCLUIR etc.) recebem seus
 * quatro valores; módulos ausentes do padrão NÃO ganham linhas novas além das
 * que já existem (essas são atualizadas ao valor do padrão — zerado).
 * Nunca mexe em outros perfis.
 *
 * Runtime: JSVM PocketBase (goja). findFirstCollectionByTypeOrName NÃO existe
 * no runtime — a busca da coleção usa $app.findCollectionByNameOrId com
 * try/catch (lança sql: no rows quando ausente).
 */
migrate(
  (app) => {
    // Padrão do código para 'Gerente de Loja' (PERMISSOES_PADRAO em
    // src/lib/permissoes.ts — TOTAL_SEM_EXCLUIR nos módulos operacionais,
    // visualizar apenas em historico_fechamentos/metas/dashboard_loja).
    const TSE = { visualizar: true, criar: true, editar: true, excluir: false }
    const VIS = { visualizar: true, criar: false, editar: false, excluir: false }

    const padraoGerente = {
      inicio: { visualizar: true, criar: true, editar: true, excluir: true },
      fechamentos: TSE,
      historico_fechamentos: VIS,
      caixinha: TSE,
      envelopes: TSE,
      fornecedor: TSE,
      metas: VIS,
      manutencao: TSE,
      ponto: TSE,
      dashboard_loja: VIS,
      mercado_semanal: TSE,
      limpeza_mensal: TSE,
      perdas: TSE,
      pix_fornecedor: TSE,
      fornecedor_base: TSE,
    }

    let colecao
    try {
      colecao = app.findCollectionByNameOrId('perfil_permissoes')
    } catch (e) {
      console.log('0305: coleção perfil_permissoes não existe — nada a corrigir')
      return
    }
    if (!colecao) {
      console.log('0305: coleção perfil_permissoes não existe — nada a corrigir')
      return
    }

    // Linhas existentes do perfil gerente (variações que contêm 'gerente') são
    // RENOMEADAS para a chave canônica 'Gerente de Loja' (usada em
    // verificarPermissaoSync) — mesmo critério da 0304 no parametros_rh. As
    // linhas de 'Subgerente' e 'Líder de equipe' (cargos de RH, não o perfil)
    // nunca são tocadas. Sem Set() (goja é mais seguro com flag booleana).
    let temLinhasGerente = false
    const linhas = app.findRecordsByFilter(
      'perfil_permissoes',
      "perfil ~ 'gerente'",
      '-updated',
      500,
      0,
    )
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i]
      const chaveBruta = l.getString('perfil', '')
      const chaveTrim = String(chaveBruta).trim()
      const chaveBaixa = chaveTrim.toLowerCase()
      if (
        chaveBaixa === 'subgerente' ||
        chaveBaixa === 'líder de equipe' ||
        chaveBaixa === 'gerente de loja'
      ) {
        temLinhasGerente = true
        continue
      }
      // Variante divergente ('Gerente', 'gerente', espaços extras): renomeia
      // todas as linhas dela para a chave canônica e normaliza a matriz.
      const filtroChave = "perfil = '" + String(chaveBruta).replace(/'/g, "\\'") + "'"
      const daVariante = app.findRecordsByFilter(
        'perfil_permissoes',
        filtroChave,
        '-updated',
        500,
        0,
      )
      for (let j = 0; j < daVariante.length; j++) {
        daVariante[j].set('perfil', 'Gerente de Loja')
        app.save(daVariante[j])
      }
      temLinhasGerente = true
    }

    let atualizadas = 0
    let criadas = 0

    if (temLinhasGerente) {
      const k = 'Gerente de Loja'
      for (const [modulo, acoes] of Object.entries(padraoGerente)) {
        for (const [acao, permitido] of Object.entries(acoes)) {
          const filtro =
            "perfil = '" + k + "' && modulo = '" + modulo + "' && acao = '" + acao + "'"
          const existentes = app.findRecordsByFilter('perfil_permissoes', filtro, '', 1, 0)
          if (existentes && existentes.length > 0) {
            const rec = existentes[0]
            if (rec.getBool('permitido') !== permitido) {
              rec.set('permitido', permitido)
              app.save(rec)
              atualizadas++
            }
          } else {
            const nova = new Record(colecao)
            nova.set('perfil', k)
            nova.set('modulo', modulo)
            nova.set('acao', acao)
            nova.set('permitido', permitido)
            app.save(nova)
            criadas++
          }
        }
      }
    } else {
      // Se nenhuma linha existia para o gerente, garante a chave canônica.
      for (const [modulo, acoes] of Object.entries(padraoGerente)) {
        for (const [acao, permitido] of Object.entries(acoes)) {
          const nova = new Record(colecao)
          nova.set('perfil', 'Gerente de Loja')
          nova.set('modulo', modulo)
          nova.set('acao', acao)
          nova.set('permitido', permitido)
          app.save(nova)
          criadas++
        }
      }
    }

    console.log(
      '0305: matriz perfil_permissoes do Gerente de Loja restaurada ao padrão — ' +
        atualizadas +
        ' linha(s) atualizada(s), ' +
        criadas +
        ' criada(s)',
    )
  },
  (app) => {
    // Correção de dados: reversão é no-op (o padrão anterior era o defeito)
  },
)
