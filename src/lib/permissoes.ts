/**
 * Sistema de Permissões Granulares por Perfil e Submódulo
 *
 * Submódulos:
 * - colaboradores: 'Colaboradores'
 * - contratos: 'Contratos'
 * - ferias: 'Férias'
 * - folgas: 'Folgas'
 * - documentos: 'Documentos'
 * - fechamentos: 'Fechamentos'
 * - cadastros_gerais: 'Cadastros Gerais'
 *
 * Ações:
 * - visualizar: boolean
 * - criar: boolean
 * - editar: boolean
 * - excluir: boolean
 *
 * Perfis mapeados:
 * - Administrador (acesso total sempre)
 * - Financeiro
 * - Auxiliar Financeiro (ou 'Auxiliar financeiro')
 * - Gerente de Loja (ou 'Gerente')
 * - RH
 * - Compras/Logística
 */

import pb from '@/lib/pocketbase/client'
import { toast } from '@/hooks/use-toast'
import type { PerfilUsuario } from '@/types'

export type GrupoModuloNavegacao = 'Operação' | 'Gestão' | 'Dashboards' | 'Administração'

export const GRUPOS_NAVEGACAO_ORDEM: GrupoModuloNavegacao[] = [
  'Operação',
  'Gestão',
  'Dashboards',
  'Administração',
]

export type SubmoduloPermissao =
  // Operação
  | 'inicio'
  | 'fechamentos'
  | 'historico_fechamentos'
  | 'conciliacao_diaria'
  | 'caixinha'
  | 'envelopes'
  | 'fornecedor'
  | 'ocorrencias'
  // Gestão
  | 'mercado_semanal'
  | 'limpeza_mensal'
  | 'perdas'
  | 'pix_fornecedor'
  | 'fornecedor_base'
  | 'metas'
  | 'impostos'
  | 'contratos_locacao'
  | 'despesas'
  | 'salarios_mensal'
  | 'cartao_empresa'
  | 'compras'
  | 'logistica'
  | 'manutencao'
  | 'conciliacao_pdv'
  | 'importacoes'
  | 'recebiveis'
  | 'colaboradores'
  | 'contratos'
  | 'documentos'
  | 'ponto'
  | 'holerites'
  | 'politica_salarial'
  | 'resumo_contabilidade'
  | 'relatorio_gestao'
  | 'folgas'
  | 'ferias'
  | 'mapa_ferias'
  | 'administracao_rh'
  // Dashboards
  | 'dashboard_loja'
  | 'dashboard_financeiro'
  | 'dashboard_executivo'
  // Administração
  | 'cadastros_gerais'
  | 'usuarios_permissoes'
  | 'aparencia'
  | 'auditoria'

export interface AcoesPermissao {
  visualizar: boolean
  criar: boolean
  editar: boolean
  excluir: boolean
}

export type PerfilPermissaoKey =
  | 'Administrador'
  | 'Financeiro'
  | 'Auxiliar Financeiro'
  | 'Gerente de Loja'
  | 'Loja'
  | 'RH'
  | (string & {})

export type MatrizPermissoes = Record<string, Record<SubmoduloPermissao, AcoesPermissao>>

export interface PerfilInfo {
  key: string
  nome: string
  descricao: string
  isAdmin: boolean
  isBase?: boolean
}

export type PadroesPorPerfil = Partial<Record<string, AcoesPermissao>>

// Atalhos de ações usados nos padrões por perfil do registro (declarados ANTES
// do registro para não haver referência a constante não inicializada)
const TOTAL_TOTAL: AcoesPermissao = { visualizar: true, criar: true, editar: true, excluir: true }
const TOTAL_SEM_EXCLUIR: AcoesPermissao = {
  visualizar: true,
  criar: true,
  editar: true,
  excluir: false,
}
const VISUALIZAR_APENAS: AcoesPermissao = {
  visualizar: true,
  criar: false,
  editar: false,
  excluir: false,
}
const NADA: AcoesPermissao = { visualizar: false, criar: false, editar: false, excluir: false }

export interface ItemSubmoduloConfig {
  id: SubmoduloPermissao
  nome: string
  descricao: string
  grupo: GrupoModuloNavegacao
  ordem: number
  /**
   * Padrões de permissão por perfil para este módulo. Perfis não listados não
   * recebem acesso por padrão. Declarado UMA vez aqui, junto do módulo — é daqui
   * que PERMISSOES_PADRAO e mesclarComPadrao derivam.
   */
  padroesPerfil?: PadroesPorPerfil
}

/**
 * ============================================================================
 * REGISTRO CENTRAL DE MÓDULOS
 * ============================================================================
 * PARA CRIAR UM MÓDULO NOVO: declare UMA entrada aqui no REGISTRO_MODULOS,
 * escolhendo um id novo (não listado em SubmoduloPermissao), nome, descrição,
 * grupo, ordem e padrões por perfil (padroesPerfil). NADA mais é preciso para
 * a permissão: a matriz de /admin/usuarios, o preenchimento de matrizes já
 * salvas (getMatrizPermissoes/mesclarComPadrao) e o gate de menu/rota
 * (Layout.tsx/App.tsx) são derivados automaticamente deste registro — o módulo
 * já aparece como linha editável por perfil na matriz e pode ser liberado
 * por perfil.
 *
 * Em seguida (parte de UI, por módulo): adicione a rota em App.tsx e o item de
 * menu em Layout.tsx com can('<id>', 'visualizar') — a MESMA can() da matriz
 * que o ProtectedRoute (App.tsx) exige via submoduloDaRota().
 * ============================================================================
 */
const REGISTRO_MODULOS: ItemSubmoduloConfig[] = [
  // ==========================================
  // GESTÃO — MÓDULOS PRÓPRIOS (mercado_semanal e limpeza_mensal)
  // ==========================================
  {
    id: 'mercado_semanal',
    nome: 'Mercado Semanal',
    descricao: 'Pedido semanal de mercado da loja ao escritório (lojas L01, L06 e L11)',
    grupo: 'Gestão',
    ordem: 14.5,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
      'Gerente de Loja': { visualizar: true, criar: true, editar: true, excluir: false },
      'Responsável pelas Compras': TOTAL_SEM_EXCLUIR,
      'Compras/Logística': TOTAL_SEM_EXCLUIR,
    },
  },
  {
    id: 'limpeza_mensal',
    nome: 'Limpeza e Descartável Mensal',
    descricao: 'Pedido mensal de limpeza e descartáveis da loja ao escritório (todas as lojas)',
    grupo: 'Gestão',
    ordem: 14.6,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
      'Gerente de Loja': { visualizar: true, criar: true, editar: true, excluir: false },
      'Responsável pelas Compras': TOTAL_SEM_EXCLUIR,
      'Compras/Logística': TOTAL_SEM_EXCLUIR,
    },
  },
  {
    id: 'perdas',
    nome: 'Perdas',
    descricao:
      'Lançamento de perdas de estoque com fechamento mensal e despesa no grupo Perdas (lojas L06 e L11)',
    grupo: 'Gestão',
    ordem: 14.7,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
      'Gerente de Loja': { visualizar: true, criar: true, editar: true, excluir: false },
    },
  },
  {
    id: 'pix_fornecedor',
    nome: 'Pix Fornecedor',
    descricao:
      'Lançamentos de Pix a fornecedores por loja atuante, com importação XLSX e upsert por chave única (lojas L06 e L11)',
    grupo: 'Gestão',
    ordem: 14.75,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
      'Gerente de Loja': { visualizar: true, criar: true, editar: true, excluir: false },
    },
  },
  {
    id: 'fornecedor_base',
    nome: 'Fornecedor',
    descricao:
      'Base de fornecedores e valores consolidados por fornecedor/mês, com importação XLSX (lojas L06 e L11)',
    grupo: 'Gestão',
    ordem: 14.8,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
      'Gerente de Loja': { visualizar: true, criar: true, editar: true, excluir: false },
    },
  },
  // ==========================================
  // OPERAÇÃO (Ordem idêntica ao menu lateral)
  // ==========================================
  {
    id: 'inicio',
    nome: 'Início',
    descricao: 'Visão geral da loja ativa, atalhos rápidos e comunicados operacionais',
    grupo: 'Operação',
    ordem: 1,
  },
  {
    id: 'fechamentos',
    nome: 'Fechamento Diário',
    descricao: 'Fechamento de caixa diário por turno, conferência de valores e desvios',
    grupo: 'Operação',
    ordem: 2,
  },
  {
    id: 'historico_fechamentos',
    nome: 'Histórico de Fechamentos',
    descricao: 'Consulta, filtros por período e reabertura de fechamentos anteriores',
    grupo: 'Operação',
    ordem: 3,
  },
  {
    id: 'conciliacao_diaria',
    nome: 'Auditoria Cacau Show',
    descricao: 'Cruzamento diário de Dinheiro (Envelope/Extrato) e Cartão (Liquidação/Extrato)',
    grupo: 'Operação',
    ordem: 4,
  },
  {
    id: 'caixinha',
    nome: 'Caixinha',
    descricao: 'Entradas de sangria para caixinha, despesas miúdas de loja e saldo conferido',
    grupo: 'Operação',
    ordem: 5,
  },
  {
    id: 'envelopes',
    nome: 'Envelopes / Depósitos',
    descricao: 'Controle de envelopes lacrados com excedente em dinheiro enviados ao escritório',
    grupo: 'Operação',
    ordem: 6,
  },
  {
    id: 'fornecedor',
    nome: 'Fornecedor',
    descricao: 'Módulo de entregas e conferência rápida de mercadorias no PDV',
    grupo: 'Operação',
    ordem: 7,
  },
  {
    id: 'ocorrencias',
    nome: 'Ocorrências',
    descricao:
      'Registro e acompanhamento de sobras, faltas, sangrias e inconsistências operacionais',
    grupo: 'Operação',
    ordem: 8,
  },

  // ==========================================
  // GESTÃO (Ordem idêntica ao menu lateral)
  // ==========================================
  {
    id: 'metas',
    nome: 'Metas',
    descricao: 'Planejamento de metas mensais, histórico do ano anterior e distribuição diária',
    grupo: 'Gestão',
    ordem: 9,
  },
  {
    id: 'impostos',
    nome: 'Impostos',
    descricao: 'Controle do Simples Nacional, DARF defasado, faturamento base e RBT12 por CNPJ',
    grupo: 'Gestão',
    ordem: 10,
  },
  {
    id: 'contratos_locacao',
    nome: 'Contratos',
    descricao: 'Gestão de contratos imobiliários das lojas, reajustes e alertas de renovatória',
    grupo: 'Gestão',
    ordem: 11,
  },
  {
    id: 'despesas',
    nome: 'Despesas e Fornecedores',
    descricao: 'Lançamentos mensais de despesas, boletos, CMV, grupos e DRE por loja',
    grupo: 'Gestão',
    ordem: 12,
  },
  {
    id: 'salarios_mensal',
    nome: 'Salários',
    descricao:
      'Folha mensal por loja de registro: importação XLSX, pagamento, despesa por loja atuante e lançamento em Despesas',
    grupo: 'Gestão',
    ordem: 12.5,
    padroesPerfil: {
      Administrador: TOTAL_TOTAL,
      Financeiro: TOTAL_TOTAL,
      'Auxiliar Financeiro': TOTAL_SEM_EXCLUIR,
    },
  },
  {
    id: 'cartao_empresa',
    nome: 'Cartão da Empresa',
    descricao: 'Comprovação de compras corporativas, fechamento por fatura e rateio DRE',
    grupo: 'Gestão',
    ordem: 13,
  },
  {
    id: 'compras',
    nome: 'Compras',
    descricao: 'Gestão e lançamentos de pedidos e solicitações de compras por loja',
    grupo: 'Gestão',
    ordem: 14,
  },
  {
    id: 'logistica',
    nome: 'Logística',
    descricao: 'Gestão e controle de remessas, transferências e entregas entre lojas e matriz',
    grupo: 'Gestão',
    ordem: 17,
  },
  {
    id: 'manutencao',
    nome: 'Manutenção',
    descricao: 'Controle de chamados de manutenção preventiva e corretiva com prazos',
    grupo: 'Gestão',
    ordem: 18,
  },
  {
    id: 'conciliacao_pdv',
    nome: 'Conciliação PDV',
    descricao: 'Conferência e batimento de vendas entre sistemas de frente de caixa e adquirentes',
    grupo: 'Gestão',
    ordem: 19,
  },
  {
    id: 'importacoes',
    nome: 'Importações',
    descricao: 'Importação em lote de planilhas de fechamento, contratos e dados contábeis',
    grupo: 'Gestão',
    ordem: 20,
  },
  {
    id: 'recebiveis',
    nome: 'Recebíveis',
    descricao: 'Controle de transações de cartões/adquirentes e previsão de liquidações',
    grupo: 'Gestão',
    ordem: 21,
  },
  {
    id: 'colaboradores',
    nome: 'Colaboradores',
    descricao: 'Cadastro mestre de colaboradores, dados pessoais e prontuário',
    grupo: 'Gestão',
    ordem: 22,
  },
  {
    id: 'contratos',
    nome: 'Contratos de Trabalho',
    descricao: 'Contratos de experiência, prorrogações e rescisões de colaboradores',
    grupo: 'Gestão',
    ordem: 23,
  },
  {
    id: 'documentos',
    nome: 'Documentos',
    descricao: 'Upload e gestão de documentos do colaborador e modelos RH',
    grupo: 'Gestão',
    ordem: 24,
  },
  {
    id: 'ponto',
    nome: 'Folha de Ponto',
    descricao: 'Lançamentos, conferência e fechamento de folha de ponto',
    grupo: 'Gestão',
    ordem: 25,
  },
  {
    id: 'holerites',
    nome: 'Holerites',
    descricao: 'Importação de demonstrativos de pagamento, envio para assinatura e arquivamento',
    grupo: 'Gestão',
    ordem: 26,
  },
  {
    id: 'politica_salarial',
    nome: 'Política Salarial',
    descricao: 'Parâmetros de remuneração por loja e perfil, benefícios e sindicatos',
    grupo: 'Gestão',
    ordem: 27,
  },
  {
    id: 'resumo_contabilidade',
    nome: 'Resumo para Contabilidade',
    descricao: 'Apuração e fechamento contábil mensal de rubricas e encargos por colaborador',
    grupo: 'Gestão',
    ordem: 28,
  },
  {
    id: 'relatorio_gestao',
    nome: 'Relatório de Gestão',
    descricao: 'Quadro consolidado de colaboradores, vínculos, experiência e auditoria',
    grupo: 'Gestão',
    ordem: 29,
  },
  {
    id: 'folgas',
    nome: 'Folgas',
    descricao: 'Controle de saldo, concessões e créditos de folgas',
    grupo: 'Gestão',
    ordem: 30,
  },
  {
    id: 'ferias',
    nome: 'Férias',
    descricao: 'Períodos aquisitivos, concessões e mapa de férias',
    grupo: 'Gestão',
    ordem: 31,
  },
  {
    id: 'mapa_ferias',
    nome: 'Mapa de Férias',
    descricao: 'Calendário visual e escala mensal de períodos de férias da equipe',
    grupo: 'Gestão',
    ordem: 32,
  },
  {
    id: 'administracao_rh',
    nome: 'Administração RH',
    descricao: 'Gestão de tabelas auxiliares de RH, cargos, situações e tipos de movimentação',
    grupo: 'Gestão',
    ordem: 33,
  },

  // ==========================================
  // DASHBOARDS (Ordem idêntica ao menu superior)
  // ==========================================
  {
    id: 'dashboard_loja',
    nome: 'Dashboard da Loja',
    descricao: 'Indicadores operacionais e financeiros da loja ativa',
    grupo: 'Dashboards',
    ordem: 34,
  },
  {
    id: 'dashboard_financeiro',
    nome: 'Dashboard Financeiro',
    descricao: 'Visão consolidada financeira do Grupo MeC entre lojas',
    grupo: 'Dashboards',
    ordem: 35,
  },
  {
    id: 'dashboard_executivo',
    nome: 'Dashboard Executivo',
    descricao: 'Painel executivo de resultados, DRE gerencial e métricas macro',
    grupo: 'Dashboards',
    ordem: 36,
  },

  // ==========================================
  // ADMINISTRAÇÃO (Ordem idêntica ao menu superior)
  // ==========================================
  {
    id: 'cadastros_gerais',
    nome: 'Cadastros e Regras',
    descricao: 'Lojas, CNPJs/Empresas, PDVs, Meios de Pagamento e Regras Fiscais',
    grupo: 'Administração',
    ordem: 37,
  },
  {
    id: 'usuarios_permissoes',
    nome: 'Usuários e Permissões',
    descricao: 'Controle de acessos, perfis base e customizados, e matriz granular',
    grupo: 'Administração',
    ordem: 38,
  },
  {
    id: 'aparencia',
    nome: 'Aparência',
    descricao: 'Personalização visual do sistema, temas e cores do cabeçalho',
    grupo: 'Administração',
    ordem: 39,
  },
  {
    id: 'auditoria',
    nome: 'Trilha de Auditoria',
    descricao: 'Histórico completo de alterações estruturais e ações de usuários no sistema',
    grupo: 'Administração',
    ordem: 40,
  },
]

/**
 * Catálogo público de submódulos, derivado do registro central em ordem de exibição
 */
export const SUBMODULOS_CONFIG: ItemSubmoduloConfig[] = [...REGISTRO_MODULOS].sort(
  (a, b) => a.ordem - b.ordem,
)

export const PERFIS_LISTA: PerfilInfo[] = [
  {
    key: 'Administrador',
    nome: 'Administrador',
    descricao: 'Acesso irrestrito a todos os submódulos e ações operacionais e estruturais',
    isAdmin: true,
    isBase: true,
  },
  {
    key: 'Financeiro',
    nome: 'Financeiro',
    descricao: 'Gestão completa do financeiro e controle pleno das rotinas de colaboradores e RH',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Auxiliar Financeiro',
    nome: 'Auxiliar Financeiro',
    descricao: 'Operação de fechamentos e apoio ao RH (criação e edição sem permissão de exclusão)',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Gerente de Loja',
    nome: 'Gerente de Loja',
    descricao: 'Operação de fechamentos e acesso total às folhas de ponto da SUA loja',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Funcionário',
    nome: 'Funcionário',
    descricao: 'Visualização e preenchimento restrito unicamente à sua própria folha de ponto',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'RH',
    nome: 'RH (Recursos Humanos)',
    descricao:
      'Gestão integral de colaboradores, contratos, férias, folgas, ponto e documentos de RH',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Loja',
    nome: 'Loja',
    descricao:
      'Terminal compartilhado da loja: acesso estrito à Folha de Ponto mediante CPF e PIN do colaborador',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Responsável pelas Compras',
    nome: 'Responsável pelas Compras',
    descricao: 'Lançamento de compras corporativas e notas fiscais no Cartão da Empresa',
    isAdmin: false,
    isBase: true,
  },
  {
    key: 'Compras/Logística',
    nome: 'Compras/Logística',
    descricao: 'Gestão de compras corporativas, logística, transferências e manutenção das lojas',
    isAdmin: false,
    isBase: true,
  },
]

/**
 * Padrões por perfil que NÃO vivem no registro (comportamentos especiais de
 * perfis). Módulos declarados no REGISTRO_MODULOS com padroesPerfil têm
 * prioridade sobre estes valores via espalhamento abaixo.
 */
const PADROES_EXTRAS_POR_PERFIL: Record<
  string,
  Partial<Record<SubmoduloPermissao, AcoesPermissao>>
> = {
  Financeiro: {
    inicio: TOTAL_TOTAL,
    fechamentos: TOTAL_TOTAL,
    historico_fechamentos: TOTAL_TOTAL,
    conciliacao_diaria: TOTAL_TOTAL,
    caixinha: TOTAL_TOTAL,
    envelopes: TOTAL_TOTAL,
    fornecedor: TOTAL_TOTAL,
    ocorrencias: TOTAL_TOTAL,
    metas: TOTAL_TOTAL,
    impostos: TOTAL_TOTAL,
    contratos_locacao: TOTAL_TOTAL,
    despesas: TOTAL_TOTAL,
    cartao_empresa: TOTAL_TOTAL,
    compras: TOTAL_TOTAL,
    logistica: TOTAL_TOTAL,
    manutencao: TOTAL_TOTAL,
    conciliacao_pdv: TOTAL_TOTAL,
    importacoes: TOTAL_TOTAL,
    recebiveis: TOTAL_TOTAL,
    colaboradores: TOTAL_TOTAL,
    contratos: TOTAL_SEM_EXCLUIR,
    documentos: TOTAL_SEM_EXCLUIR,
    ponto: TOTAL_SEM_EXCLUIR,
    holerites: TOTAL_SEM_EXCLUIR,
    politica_salarial: TOTAL_SEM_EXCLUIR,
    resumo_contabilidade: TOTAL_TOTAL,
    relatorio_gestao: TOTAL_SEM_EXCLUIR,
    folgas: TOTAL_SEM_EXCLUIR,
    ferias: TOTAL_SEM_EXCLUIR,
    mapa_ferias: TOTAL_SEM_EXCLUIR,
    administracao_rh: TOTAL_SEM_EXCLUIR,
    dashboard_loja: VISUALIZAR_APENAS,
    dashboard_financeiro: VISUALIZAR_APENAS,
    dashboard_executivo: VISUALIZAR_APENAS,
    cadastros_gerais: TOTAL_TOTAL,
    usuarios_permissoes: VISUALIZAR_APENAS,
    aparencia: VISUALIZAR_APENAS,
    auditoria: VISUALIZAR_APENAS,
  },
  'Auxiliar Financeiro': {
    inicio: VISUALIZAR_APENAS,
    fechamentos: TOTAL_SEM_EXCLUIR,
    historico_fechamentos: VISUALIZAR_APENAS,
    conciliacao_diaria: TOTAL_SEM_EXCLUIR,
    caixinha: TOTAL_SEM_EXCLUIR,
    envelopes: TOTAL_SEM_EXCLUIR,
    fornecedor: VISUALIZAR_APENAS,
    ocorrencias: TOTAL_SEM_EXCLUIR,
    metas: VISUALIZAR_APENAS,
    impostos: VISUALIZAR_APENAS,
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: true, criar: true, editar: false, excluir: false },
    cartao_empresa: { visualizar: true, criar: true, editar: false, excluir: false },
    compras: TOTAL_SEM_EXCLUIR,
    logistica: TOTAL_SEM_EXCLUIR,
    manutencao: TOTAL_SEM_EXCLUIR,
    conciliacao_pdv: VISUALIZAR_APENAS,
    importacoes: { visualizar: true, criar: true, editar: false, excluir: false },
    recebiveis: VISUALIZAR_APENAS,
    colaboradores: VISUALIZAR_APENAS,
    contratos: VISUALIZAR_APENAS,
    documentos: { visualizar: true, criar: true, editar: false, excluir: false },
    ponto: VISUALIZAR_APENAS,
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: VISUALIZAR_APENAS,
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: VISUALIZAR_APENAS,
    folgas: VISUALIZAR_APENAS,
    ferias: VISUALIZAR_APENAS,
    mapa_ferias: VISUALIZAR_APENAS,
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    dashboard_loja: VISUALIZAR_APENAS,
    dashboard_financeiro: VISUALIZAR_APENAS,
    dashboard_executivo: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: VISUALIZAR_APENAS,
  },
  'Gerente de Loja': {
    inicio: VISUALIZAR_APENAS,
    fechamentos: TOTAL_SEM_EXCLUIR,
    historico_fechamentos: VISUALIZAR_APENAS,
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    caixinha: TOTAL_SEM_EXCLUIR,
    envelopes: TOTAL_SEM_EXCLUIR,
    fornecedor: TOTAL_SEM_EXCLUIR,
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    metas: VISUALIZAR_APENAS,
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: false, criar: false, editar: false, excluir: false },
    compras: { visualizar: false, criar: false, editar: false, excluir: false },
    logistica: { visualizar: false, criar: false, editar: false, excluir: false },
    manutencao: TOTAL_SEM_EXCLUIR,
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: TOTAL_SEM_EXCLUIR,
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    dashboard_loja: VISUALIZAR_APENAS,
  },
  Funcionário: {
    inicio: VISUALIZAR_APENAS,
    ponto: { visualizar: true, criar: false, editar: true, excluir: false },
    holerites: { visualizar: true, criar: false, editar: false, excluir: false },
  },
  RH: {
    inicio: VISUALIZAR_APENAS,
    colaboradores: TOTAL_TOTAL,
    contratos: TOTAL_TOTAL,
    documentos: TOTAL_TOTAL,
    ponto: TOTAL_TOTAL,
    holerites: TOTAL_TOTAL,
    politica_salarial: TOTAL_SEM_EXCLUIR,
    relatorio_gestao: TOTAL_SEM_EXCLUIR,
    folgas: TOTAL_TOTAL,
    ferias: TOTAL_TOTAL,
    mapa_ferias: TOTAL_TOTAL,
    administracao_rh: TOTAL_SEM_EXCLUIR,
    ocorrencias: TOTAL_SEM_EXCLUIR,
    conciliacao_pdv: VISUALIZAR_APENAS,
    importacoes: VISUALIZAR_APENAS,
    recebiveis: VISUALIZAR_APENAS,
    cadastros_gerais: VISUALIZAR_APENAS,
    dashboard_loja: VISUALIZAR_APENAS,
  },
  Loja: {
    inicio: VISUALIZAR_APENAS,
    fechamentos: TOTAL_SEM_EXCLUIR,
    historico_fechamentos: VISUALIZAR_APENAS,
    caixinha: TOTAL_SEM_EXCLUIR,
    envelopes: TOTAL_SEM_EXCLUIR,
    fornecedor: TOTAL_SEM_EXCLUIR,
    metas: VISUALIZAR_APENAS,
    ponto: TOTAL_SEM_EXCLUIR,
    manutencao: TOTAL_SEM_EXCLUIR,
    dashboard_loja: VISUALIZAR_APENAS,
  },
  'Responsável pelas Compras': {
    inicio: VISUALIZAR_APENAS,
    cartao_empresa: TOTAL_SEM_EXCLUIR,
    compras: TOTAL_SEM_EXCLUIR,
    logistica: TOTAL_SEM_EXCLUIR,
    manutencao: TOTAL_SEM_EXCLUIR,
  },
  'Compras/Logística': {
    inicio: VISUALIZAR_APENAS,
    cartao_empresa: VISUALIZAR_APENAS,
    compras: TOTAL_SEM_EXCLUIR,
    logistica: TOTAL_SEM_EXCLUIR,
    manutencao: TOTAL_SEM_EXCLUIR,
  },
}

/**
 * Módulo Início é SEMPRE visível a qualquer usuário logado (decisão do usuário):
 * entra como TOTAL em todos os perfis, sobrescrevendo qualquer valor derivado.
 */
const aplicarInicioSempreAtivo = (matriz: MatrizPermissoes): MatrizPermissoes => {
  for (const perfilKey of Object.keys(matriz)) {
    matriz[perfilKey]['inicio'] = { ...TOTAL_TOTAL }
  }
  return matriz
}

/**
 * Matriz padrão derivada DO REGISTRO: para cada perfil, cada submódulo recebe
 * as ações declaradas em padroesPerfil do módulo (registro vence sobre os
 * padrões de comportamento geral), e o que não foi declarado fica zerado.
 * Módulo novo declarado no registro já entra aqui automaticamente.
 */
export const PERMISSOES_PADRAO: MatrizPermissoes = aplicarInicioSempreAtivo(
  (() => {
    const matriz = {} as MatrizPermissoes

    // Perfis base na ordem de exibição
    const chavesPerfis = PERFIS_LISTA.map((p) => p.key)

    for (const chavePerfil of chavesPerfis) {
      const linhaPerfil = {} as Record<SubmoduloPermissao, AcoesPermissao>
      if (chavePerfil === 'Administrador') {
        // Administrador tem SEMPRE acesso total a todos os submódulos
        for (const item of SUBMODULOS_CONFIG) {
          linhaPerfil[item.id] = { ...TOTAL_TOTAL }
        }
      } else {
        const extras = PADROES_EXTRAS_POR_PERFIL[chavePerfil] || {}
        for (const item of SUBMODULOS_CONFIG) {
          linhaPerfil[item.id] = {
            ...(extras[item.id] ||
              item.padroesPerfil?.[chavePerfil] || {
                visualizar: false,
                criar: false,
                editar: false,
                excluir: false,
              }),
          }
        }
      }
      matriz[chavePerfil] = linhaPerfil
    }
    return matriz
  })(),
)

const STORAGE_KEY = 'grupomec_permissoes_granulares_v1'
const PARAM_CHAVE = 'permissoes_granulares_config'
const PARAM_PERFIS_CUSTOM = 'perfis_customizados'
const STORAGE_PERFIS_KEY = 'grupomec_perfis_customizados_v1'
const PARAM_PERFIS_EXCLUIDOS = 'perfis_base_excluidos'
const STORAGE_PERFIS_EXCLUIDOS_KEY = 'grupomec_perfis_base_excluidos_v1'
const PARAM_PERFIS_BASE_EDICOES = 'perfis_base_edicoes'
const STORAGE_PERFIS_BASE_EDICOES_KEY = 'grupomec_perfis_base_edicoes_v1'

// Cache em memória para resolução síncrona rápida de perfis customizados e modificações de base
let _perfisCustomizadosCache: PerfilInfo[] = []
let _perfisBaseExcluidosCache: string[] = []
let _perfisBaseEdicoesCache: Record<string, Partial<PerfilInfo>> = {}

export function setPerfisCustomizadosCache(perfis: PerfilInfo[]) {
  _perfisCustomizadosCache = perfis
}

export function getPerfisCustomizadosCache(): PerfilInfo[] {
  return _perfisCustomizadosCache
}

export function getPerfisBaseExcluidosCache(): string[] {
  return _perfisBaseExcluidosCache
}

export function setPerfisBaseExcluidosCache(chaves: string[]) {
  _perfisBaseExcluidosCache = chaves
}

export function getPerfisBaseEdicoesCache(): Record<string, Partial<PerfilInfo>> {
  return _perfisBaseEdicoesCache
}

export function setPerfisBaseEdicoesCache(edicoes: Record<string, Partial<PerfilInfo>>) {
  _perfisBaseEdicoesCache = edicoes
}

/**
 * Carrega chaves de perfis base excluídos
 */
export async function getPerfisBaseExcluidos(): Promise<string[]> {
  try {
    const registro = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_EXCLUIDOS}'`)
    if (registro?.valor) {
      const parsed = JSON.parse(registro.valor)
      if (Array.isArray(parsed)) {
        _perfisBaseExcluidosCache = parsed
        localStorage.setItem(STORAGE_PERFIS_EXCLUIDOS_KEY, JSON.stringify(parsed))
        return parsed
      }
    }
  } catch {
    // registro ainda não existe no banco
  }

  try {
    const local = localStorage.getItem(STORAGE_PERFIS_EXCLUIDOS_KEY)
    if (local) {
      const parsed = JSON.parse(local)
      if (Array.isArray(parsed)) {
        _perfisBaseExcluidosCache = parsed
        return parsed
      }
    }
  } catch {
    /* intentionally ignored */
  }

  return []
}

/**
 * Salva a lista de chaves de perfis base excluídos
 */
export async function salvarPerfisBaseExcluidos(chaves: string[]): Promise<void> {
  // Administrador NUNCA pode ser excluído
  const sanitizado = Array.from(new Set(chaves.filter((c) => c !== 'Administrador')))
  _perfisBaseExcluidosCache = sanitizado
  const valorJson = JSON.stringify(sanitizado)
  localStorage.setItem(STORAGE_PERFIS_EXCLUIDOS_KEY, valorJson)

  try {
    const registroExistente = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_EXCLUIDOS}'`)
      .catch(() => null)

    if (registroExistente?.id) {
      await pb.collection('parametros_rh').update(registroExistente.id, {
        valor: valorJson,
        descricao: 'Lista de Perfis Base Excluídos do Sistema',
      })
    } else {
      await pb.collection('parametros_rh').create({
        chave: PARAM_PERFIS_EXCLUIDOS,
        valor: valorJson,
        descricao: 'Lista de Perfis Base Excluídos do Sistema',
      })
    }
  } catch (err) {
    console.warn(
      'Não foi possível persistir perfis base excluídos no banco; salvo localmente.',
      err,
    )
  }
}

/**
 * Carrega alterações/edições de descrição e nome em perfis base
 */
export async function getPerfisBaseEdicoes(): Promise<Record<string, Partial<PerfilInfo>>> {
  try {
    const registro = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_BASE_EDICOES}'`)
    if (registro?.valor) {
      const parsed = JSON.parse(registro.valor)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        _perfisBaseEdicoesCache = parsed
        localStorage.setItem(STORAGE_PERFIS_BASE_EDICOES_KEY, JSON.stringify(parsed))
        return parsed
      }
    }
  } catch {
    // registro ainda não existe no banco
  }

  try {
    const local = localStorage.getItem(STORAGE_PERFIS_BASE_EDICOES_KEY)
    if (local) {
      const parsed = JSON.parse(local)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        _perfisBaseEdicoesCache = parsed
        return parsed
      }
    }
  } catch {
    /* intentionally ignored */
  }

  return {}
}

/**
 * Salva edições aplicadas a perfis base (ex: descrição operacional modificada)
 */
export async function salvarPerfisBaseEdicoes(
  edicoes: Record<string, Partial<PerfilInfo>>,
): Promise<void> {
  // Administrador nunca aceita sobreposição de privilégios ou nome
  const sanitizado = { ...edicoes }
  delete sanitizado.Administrador

  _perfisBaseEdicoesCache = sanitizado
  const valorJson = JSON.stringify(sanitizado)
  localStorage.setItem(STORAGE_PERFIS_BASE_EDICOES_KEY, valorJson)

  try {
    const registroExistente = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_BASE_EDICOES}'`)
      .catch(() => null)

    if (registroExistente?.id) {
      await pb.collection('parametros_rh').update(registroExistente.id, {
        valor: valorJson,
        descricao: 'Edições de Perfis Base do Sistema (Descrição / Nome)',
      })
    } else {
      await pb.collection('parametros_rh').create({
        chave: PARAM_PERFIS_BASE_EDICOES,
        valor: valorJson,
        descricao: 'Edições de Perfis Base do Sistema (Descrição / Nome)',
      })
    }
  } catch (err) {
    console.warn(
      'Não foi possível persistir edições de perfis base no banco; salvo localmente.',
      err,
    )
  }
}

/**
 * Carrega lista de perfis customizados do banco / cache
 */
export async function getPerfisCustomizados(): Promise<PerfilInfo[]> {
  try {
    const registro = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_CUSTOM}'`)
    if (registro?.valor) {
      const parsed = JSON.parse(registro.valor)
      if (Array.isArray(parsed)) {
        _perfisCustomizadosCache = parsed
        localStorage.setItem(STORAGE_PERFIS_KEY, JSON.stringify(parsed))
        return parsed
      }
    }
  } catch {
    // registro não existe ainda no banco
  }

  try {
    const local = localStorage.getItem(STORAGE_PERFIS_KEY)
    if (local) {
      const parsed = JSON.parse(local)
      if (Array.isArray(parsed)) {
        _perfisCustomizadosCache = parsed
        return parsed
      }
    }
  } catch {
    /* intentionally ignored */
  }

  return []
}

/**
 * Salva a lista de perfis customizados
 */
export async function salvarPerfisCustomizados(perfis: PerfilInfo[]): Promise<void> {
  _perfisCustomizadosCache = perfis
  const valorJson = JSON.stringify(perfis)
  localStorage.setItem(STORAGE_PERFIS_KEY, valorJson)

  try {
    const registroExistente = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_PERFIS_CUSTOM}'`)
      .catch(() => null)

    if (registroExistente?.id) {
      await pb.collection('parametros_rh').update(registroExistente.id, {
        valor: valorJson,
        descricao: 'Lista de Perfis Customizados do Sistema',
      })
    } else {
      await pb.collection('parametros_rh').create({
        chave: PARAM_PERFIS_CUSTOM,
        valor: valorJson,
        descricao: 'Lista de Perfis Customizados do Sistema',
      })
    }
  } catch (err) {
    console.warn('Não foi possível persistir perfis customizados no banco; salvo localmente.', err)
  }
}

/**
 * Obtém todos os perfis mesclados (base + customizados), respeitando exclusões e edições de perfis base
 */
export async function getTodosPerfis(): Promise<PerfilInfo[]> {
  const [custom, excluidos, edicoes] = await Promise.all([
    getPerfisCustomizados(),
    getPerfisBaseExcluidos(),
    getPerfisBaseEdicoes(),
  ])
  const excluidosSet = new Set(excluidos)
  const customKeys = new Set(custom.map((c) => c.key))

  const baseProcessados = PERFIS_LISTA.filter(
    (p) => !customKeys.has(p.key) && !excluidosSet.has(p.key),
  ).map((p) => {
    const ed = edicoes[p.key]
    if (ed) {
      return {
        ...p,
        nome: ed.nome || p.nome,
        descricao: ed.descricao || p.descricao,
      }
    }
    return p
  })

  return [...baseProcessados, ...custom]
}

/**
 * Retorna todos os perfis síncronos (usando base + cache de customizados, edições e excluídos)
 */
export function getTodosPerfisSync(): PerfilInfo[] {
  const custom = _perfisCustomizadosCache
  const excluidosSet = new Set(_perfisBaseExcluidosCache)
  const edicoes = _perfisBaseEdicoesCache
  const customKeys = new Set(custom.map((c) => c.key))

  const baseProcessados = PERFIS_LISTA.filter(
    (p) => !customKeys.has(p.key) && !excluidosSet.has(p.key),
  ).map((p) => {
    const ed = edicoes[p.key]
    if (ed) {
      return {
        ...p,
        nome: ed.nome || p.nome,
        descricao: ed.descricao || p.descricao,
      }
    }
    return p
  })

  return [...baseProcessados, ...custom]
}

/**
 * Normaliza o perfil do usuário para uma das chaves da matriz (incluindo perfis customizados)
 */
export function normalizarPerfil(perfil?: PerfilUsuario | string | null): string {
  if (!perfil) return 'Gerente de Loja'
  const trimmed = perfil.trim()
  const p = trimmed.toLowerCase()

  // Perfil customizado com nome exato (ex.: 'Compras/MNT') vence as palavras-chave
  // dos perfis base; senão cairia no perfil base 'Responsável pelas Compras'.
  const customMatch = _perfisCustomizadosCache.find(
    (c) => c.key.toLowerCase() === p || c.nome.toLowerCase() === p,
  )
  if (customMatch) {
    return customMatch.key
  }

  if (p === 'administrador' || p === 'admin') return 'Administrador'
  if (p === 'financeiro') return 'Financeiro'
  if (p.includes('auxiliar')) return 'Auxiliar Financeiro'
  if (p === 'compras/logística' || p === 'compras/logistica') return 'Compras/Logística'
  if (p.includes('compras') || p.includes('comprador')) return 'Responsável pelas Compras'
  if (p === 'rh') return 'RH'
  if (p.includes('gerente')) return 'Gerente de Loja'
  if (p === 'funcionário' || p === 'funcionario') return 'Funcionário'

  // Se não encontrar, retorna a string trimmed preservada (caso seja perfil customizado recém-criado)
  return trimmed
}

/**
 * Indicador de origem da matriz atualmente em uso pelo AuthContext (falso quando
 * o último carregamento NÃO veio do banco — ex.: banco offline — e a tela está
 * vendo cache local ou padrão; o rodapé do menu exibe o aviso discreto).
 */
let _ultimoCarregamentoConfiavel = true
export function matrizVemDoBanco(): boolean {
  return _ultimoCarregamentoConfiavel
}

/**
 * Carrega a matriz de permissões: banco (fonte de verdade) -> localStorage
 * (SÓ último recurso, com aviso no console e indicador para o rodapé) ->
 * padrão do código. O fallback local nunca é tratado como verdade: quem o usa
 * deve sinalizar via matrizVemDoBanco().
 */
export async function getMatrizPermissoes(): Promise<MatrizPermissoes> {
  // 1. Banco (parametros_rh) — única fonte de verdade
  try {
    const registro = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_CHAVE}'`)
    if (registro?.valor) {
      const parsed = JSON.parse(registro.valor)
      if (typeof parsed === 'object') {
        const mesclada = mesclarComPadrao(parsed)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mesclada))
        _ultimoCarregamentoConfiavel = true
        return mesclada
      }
    }
  } catch (erroBanco) {
    console.warn(
      'getMatrizPermissoes: banco indisponível ou registro ausente — usando cache local como ÚLTIMO RECURSO (a matriz exibida pode estar defasada).',
      erroBanco,
    )
    _ultimoCarregamentoConfiavel = false
  }

  // 2. localStorage — apenas último recurso (banco falhou/registro ausente)
  try {
    const local = localStorage.getItem(STORAGE_KEY)
    if (local) {
      const parsed = JSON.parse(local)
      if (typeof parsed === 'object') {
        return mesclarComPadrao(parsed)
      }
    }
  } catch {
    // ignora erro de parsing
  }

  // 3. Padrão do código
  return JSON.parse(JSON.stringify(PERMISSOES_PADRAO))
}

/**
 * Salva a matriz de permissões configurada pelo Administrador
 */
export async function salvarMatrizPermissoes(matriz: MatrizPermissoes): Promise<void> {
  // Administrador tem SEMPRE acesso total (imune a bloqueio acidental)
  matriz.Administrador = JSON.parse(JSON.stringify(PERMISSOES_PADRAO.Administrador))

  // Garantir que todos os perfis customizados ou base tenham todas as chaves de submódulos
  for (const pKey of Object.keys(matriz)) {
    if (!matriz[pKey]) {
      matriz[pKey] = {} as Record<SubmoduloPermissao, AcoesPermissao>
    }
    for (const sub of SUBMODULOS_CONFIG.map((s) => s.id)) {
      if (!matriz[pKey][sub]) {
        matriz[pKey][sub] = { visualizar: false, criar: false, editar: false, excluir: false }
      }
    }
  }

  const valorJson = JSON.stringify(matriz)

  // Salva no banco em parametros_rh
  try {
    const registroExistente = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_CHAVE}'`)
      .catch(() => null)

    if (registroExistente?.id) {
      await pb.collection('parametros_rh').update(registroExistente.id, {
        valor: valorJson,
        descricao: 'Configuração de Permissões Granulares por Perfil e Submódulo',
      })
    } else {
      await pb.collection('parametros_rh').create({
        chave: PARAM_CHAVE,
        valor: valorJson,
        descricao: 'Configuração de Permissões Granulares por Perfil e Submódulo',
      })
    }
    // Salvar no localStorage apenas após confirmação de gravação bem-sucedida no banco
    localStorage.setItem(STORAGE_KEY, valorJson)
  } catch (err) {
    console.error('Falha ao persistir permissões no banco:', err)
    toast({
      title: 'Aviso de persistência',
      description: 'Não foi possível salvar no banco — a configuração vale apenas neste navegador.',
      variant: 'destructive',
    })
    // Salva no localStorage como fallback para este navegador avisado
    localStorage.setItem(STORAGE_KEY, valorJson)
    throw err
  }
}

/**
 * Mescla dados parciais com as permissões padrão para garantir todos os campos
 */
function mesclarComPadrao(parcial: any): MatrizPermissoes {
  const base = JSON.parse(JSON.stringify(PERMISSOES_PADRAO)) as MatrizPermissoes

  if (parcial && typeof parcial === 'object') {
    // Mesclar perfis existentes no parcial (inclusive customizados)
    for (const pKey of Object.keys(parcial)) {
      if (!base[pKey]) {
        base[pKey] = {} as Record<SubmoduloPermissao, AcoesPermissao>
        for (const sub of SUBMODULOS_CONFIG.map((s) => s.id)) {
          base[pKey][sub] = { visualizar: false, criar: false, editar: false, excluir: false }
        }
      }

      for (const sub of SUBMODULOS_CONFIG.map((s) => s.id)) {
        if (parcial[pKey]?.[sub]) {
          base[pKey][sub] = {
            visualizar: Boolean(parcial[pKey][sub].visualizar),
            criar: Boolean(parcial[pKey][sub].criar),
            editar: Boolean(parcial[pKey][sub].editar),
            excluir: Boolean(parcial[pKey][sub].excluir),
          }
        }
      }
    }
  }

  // Módulo Início é sempre ativo a qualquer usuário logado (decisão do usuário):
  // reafirmado também sobre matrizes já salvas, para consistência com o menu
  aplicarInicioSempreAtivo(base)

  // Administrador é sempre total
  base.Administrador = JSON.parse(JSON.stringify(PERMISSOES_PADRAO.Administrador))
  return base
}

/**
 * Helper síncrono rápido para verificar permissão no cliente
 */
export function verificarPermissaoSync(
  matriz: MatrizPermissoes,
  perfil: PerfilUsuario | string | null | undefined,
  submodulo: SubmoduloPermissao,
  acao: keyof AcoesPermissao,
  isAdminExplicit = false,
): boolean {
  if (isAdminExplicit) return true
  const perfilKey = normalizarPerfil(perfil)
  if (perfilKey === 'Administrador') return true

  const pPerfil = matriz[perfilKey]
  if (!pPerfil) return false

  const pSub = pPerfil[submodulo]
  if (!pSub) return false

  return Boolean(pSub[acao])
}

/**
 * Retorna true se o perfil é estritamente restrito a operações de loja
 * ('Gerente de Loja', 'Gerente', 'Loja', 'Funcionário')
 */
export function ehPerfilLojaOuGerente(perfil?: PerfilUsuario | string | null): boolean {
  if (!perfil) return false
  // Perfil customizado (ex.: 'Compras/MNT') é de escritório por padrão: segue a matriz
  const brutoLower = perfil.trim().toLowerCase()
  const customMatch = _perfisCustomizadosCache.find(
    (c) => c.key.toLowerCase() === brutoLower || c.nome.toLowerCase() === brutoLower,
  )
  if (customMatch) return false
  const p = normalizarPerfil(perfil).toLowerCase()
  return p === 'gerente de loja' || p === 'loja' || p === 'funcionário' || p === 'funcionario'
}

export interface CarregamentoMatriz {
  matriz: MatrizPermissoes
  /** true quando a matriz exibida NÃO veio do banco (cache local ou padrão). */
  fonteConfiavel: boolean
}

/**
 * Rota do aplicativo -> (submódulo da matriz, ação exigida na ENTRADA da rota).
 *
 * FONTE ÚNICA: a matriz viva (parametros_rh + perfil_permissoes) decidir tudo.
 * A entrada de um módulo é decidida por can(modulo, 'visualizar'); os botões
 * internos (ex.: 'Iniciar Fechamento') por can(modulo, 'criar'|'editar').
 * Lista estática paralela eliminada — era exatamente o caso "item visível no
 * menu mas Acesso Restrito na rota".
 */
export const ROTAS_POR_SUBMODULO: Array<{ prefixo: string; submodulo: SubmoduloPermissao }> = [
  { prefixo: '/fechamento', submodulo: 'fechamentos' },
  { prefixo: '/fechamentos', submodulo: 'historico_fechamentos' },
  { prefixo: '/caixinha', submodulo: 'caixinha' },
  { prefixo: '/envelopes', submodulo: 'envelopes' },
  { prefixo: '/metas', submodulo: 'metas' },
  { prefixo: '/rh/holerites', submodulo: 'holerites' },
  { prefixo: '/rh/folhas-ponto', submodulo: 'ponto' },
  { prefixo: '/manutencao', submodulo: 'manutencao' },
  { prefixo: '/compras-semanais', submodulo: 'mercado_semanal' },
  { prefixo: '/mercado-semanal', submodulo: 'mercado_semanal' },
  { prefixo: '/limpeza-mensal', submodulo: 'limpeza_mensal' },
  { prefixo: '/perdas', submodulo: 'perdas' },
  { prefixo: '/pix-fornecedor', submodulo: 'pix_fornecedor' },
  { prefixo: '/fornecedores-base', submodulo: 'fornecedor_base' },
  { prefixo: '/fornecedor', submodulo: 'fornecedor' },
]

/**
 * Submódulo da matriz correspondente a uma rota (ou null quando a rota não é
 * gatada pela matriz — ex.: Início, módulos de RH de escritório).
 */
export function submoduloDaRota(pathname: string): SubmoduloPermissao | null {
  const p = pathname.toLowerCase().split('?')[0].split('#')[0]
  if (p === '/' || p === '') return null
  // prefixos mais longos primeiro para /fechamentos não cair em /fechamento
  const alvo = [...ROTAS_POR_SUBMODULO].sort((a, b) => b.prefixo.length - a.prefixo.length)
  for (const r of alvo) {
    if (p === r.prefixo || p.startsWith(r.prefixo + '/')) return r.submodulo
  }
  return null
}
