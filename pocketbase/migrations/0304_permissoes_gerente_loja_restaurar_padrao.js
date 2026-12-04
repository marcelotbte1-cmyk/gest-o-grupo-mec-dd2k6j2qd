/// <reference path="../pb_data/types.d.ts" />
/**
 * 0304 — Reparação da linha 'Gerente de Loja' na matriz de permissões granulares.
 *
 * Contexto: o registro parametros_rh chave='permissoes_granulares_config' foi
 * gravado com a linha do perfil 'Gerente de Loja' parcialmente zerada nas
 * colunas de ação (criar/editar=false) mesmo nos módulos operacionais em que o
 * padrão do código (PERMISSOES_PADRAO em src/lib/permissoes.ts) é
 * visualizar/criar/editar=true e excluir=false. Resultado: menu visível
 * (gate por visualizar) mas ações/rotas internas em 'Acesso Restrito'.
 *
 * Correção idempotente: restaura a linha do perfil que normaliza para
 * 'Gerente de Loja' exatamente ao padrão do código. Se a linha já estiver
 * igual ao padrão, nada é gravado (no-op). Nunca mexe em outras linhas.
 */
migrate(
  (app) => {
    const registros = app.findRecordsByFilter(
      'parametros_rh',
      "chave = 'permissoes_granulares_config'",
      '',
      1,
      0,
    )
    if (!registros || registros.length === 0) {
      console.log('0304: registro permissoes_granulares_config não existe — nada a corrigir')
      return
    }
    const registro = registros[0]
    const valor = registro.getString('valor', '')
    if (!valor) {
      console.log('0304: valor vazio — nada a corrigir')
      return
    }

    let matriz
    try {
      matriz = JSON.parse(valor)
    } catch (e) {
      console.log('0304: valor não é JSON válido — ignorado')
      return
    }
    if (!matriz || typeof matriz !== 'object' || Array.isArray(matriz)) return

    // Padrão do código para 'Gerente de Loja' (PERMISSOES_PADRAO, com o módulo
    // Início sempre ativo via aplicarInicioSempreAtivo)
    const TSE = { visualizar: true, criar: true, editar: true, excluir: false }
    const VIS = { visualizar: true, criar: false, editar: false, excluir: false }
    const NADA = { visualizar: false, criar: false, editar: false, excluir: false }

    const linhaPadrao = {}
    const totalSemExcluir = [
      'fechamentos',
      'caixinha',
      'envelopes',
      'fornecedor',
      'ponto',
      'manutencao',
      'mercado_semanal',
      'limpeza_mensal',
      'perdas',
      'pix_fornecedor',
      'fornecedor_base',
    ]
    const visualizarApenas = ['historico_fechamentos', 'metas', 'dashboard_loja']
    const nada = [
      'conciliacao_diaria',
      'ocorrencias',
      'impostos',
      'contratos_locacao',
      'despesas',
      'cartao_empresa',
      'compras',
      'logistica',
      'conciliacao_pdv',
      'importacoes',
      'recebiveis',
      'colaboradores',
      'contratos',
      'documentos',
      'holerites',
      'politica_salarial',
      'resumo_contabilidade',
      'relatorio_gestao',
      'folgas',
      'ferias',
      'mapa_ferias',
      'administracao_rh',
      'dashboard_financeiro',
      'dashboard_executivo',
      'cadastros_gerais',
      'usuarios_permissoes',
      'aparencia',
      'auditoria',
    ]
    totalSemExcluir.forEach((m) => (linhaPadrao[m] = { ...TSE }))
    visualizarApenas.forEach((m) => (linhaPadrao[m] = { ...VIS }))
    nada.forEach((m) => (linhaPadrao[m] = { ...NADA }))
    // Início é sempre TOTAL a qualquer usuário logado (decisão do usuário)
    linhaPadrao['inicio'] = { visualizar: true, criar: true, editar: true, excluir: true }

    // Chaves que normalizam para 'Gerente de Loja' (ex.: 'Gerente', 'gerente')
    const chavesGerente = Object.keys(matriz).filter((k) =>
      String(k).toLowerCase().includes('gerente'),
    )
    if (chavesGerente.length === 0) {
      console.log('0304: nenhuma linha de gerente encontrada na matriz — nada a corrigir')
      return
    }

    const iguais = (a, b) => JSON.stringify(a) === JSON.stringify(b)

    let mudou = false
    chavesGerente.forEach((k) => {
      const antes = matriz[k]
        ? {
            fechamentos: matriz[k]['fechamentos'] || null,
            caixinha: matriz[k]['caixinha'] || null,
            ponto: matriz[k]['ponto'] || null,
            manutencao: matriz[k]['manutencao'] || null,
          }
        : null
      const jaOk =
        antes &&
        iguais(antes.fechamentos, linhaPadrao['fechamentos']) &&
        iguais(antes.caixinha, linhaPadrao['caixinha']) &&
        iguais(antes.ponto, linhaPadrao['ponto']) &&
        iguais(antes.manutencao, linhaPadrao['manutencao']) &&
        iguais(
          JSON.stringify(Object.keys(matriz[k]).sort()),
          JSON.stringify(Object.keys(linhaPadrao).sort()),
        )
      if (jaOk && k === 'Gerente de Loja') {
        console.log('0304: linha Gerente de Loja já está no padrão — no-op')
        return
      }
      console.log('0304 ANTES[' + k + ']=' + JSON.stringify(antes))
      matriz[k] = JSON.parse(JSON.stringify(linhaPadrao))
      if (k !== 'Gerente de Loja') {
        // chave divergente: move para a chave canônica usada em verificarPermissaoSync
        matriz['Gerente de Loja'] = matriz[k]
        delete matriz[k]
        console.log('0304: linha renomeada para chave canônica "Gerente de Loja"')
      }
      mudou = true
      console.log(
        '0304 DEPOS[Gerente de Loja] fechamentos=' +
          JSON.stringify(linhaPadrao['fechamentos']) +
          ' caixinha=' +
          JSON.stringify(linhaPadrao['caixinha']),
      )
    })

    if (!mudou) return

    registro.set('valor', JSON.stringify(matriz))
    app.save(registro)
    console.log('0304: matriz persistida com a linha Gerente de Loja restaurada ao padrão')
  },
  (app) => {
    // Correção de dados: reversão é no-op (o padrão anterior era o defeito)
  },
)
