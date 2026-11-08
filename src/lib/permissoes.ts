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

export type SubmoduloPermissao =
  | 'colaboradores'
  | 'contratos'
  | 'contratos_locacao'
  | 'despesas'
  | 'cartao_empresa'
  | 'compras'
  | 'logistica'
  | 'manutencao'
  | 'ferias'
  | 'folgas'
  | 'documentos'
  | 'ponto'
  | 'holerites'
  | 'fechamentos'
  | 'metas'
  | 'impostos'
  | 'cadastros_gerais'
  | 'politica_salarial'
  | 'resumo_contabilidade'
  | 'relatorio_gestao'
  | 'mapa_ferias'
  | 'administracao_rh'
  | 'ocorrencias'
  | 'conciliacao_pdv'
  | 'conciliacao_diaria'
  | 'importacoes'
  | 'recebiveis'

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

export const SUBMODULOS_CONFIG: {
  id: SubmoduloPermissao
  nome: string
  descricao: string
}[] = [
  {
    id: 'colaboradores',
    nome: 'Colaboradores',
    descricao: 'Cadastro mestre de colaboradores, dados pessoais e prontuário',
  },
  {
    id: 'contratos',
    nome: 'Contratos de Trabalho',
    descricao: 'Contratos de experiência, prorrogações e rescisões de colaboradores',
  },
  {
    id: 'contratos_locacao',
    nome: 'Contratos de Locação',
    descricao: 'Gestão de contratos imobiliários das lojas, reajustes e alertas de renovatória',
  },
  {
    id: 'despesas',
    nome: 'Despesas e Fornecedores',
    descricao: 'Grupos, descrições, fornecedores e lançamentos mensais de despesas por loja',
  },
  {
    id: 'cartao_empresa',
    nome: 'Cartão da Empresa',
    descricao:
      'Comprovação de compras com cartão corporativo, fechamento mensal por competência e rateio DRE',
  },
  {
    id: 'compras',
    nome: 'Compras',
    descricao: 'Gestão e lançamentos de pedidos e solicitações de compras por loja',
  },
  {
    id: 'logistica',
    nome: 'Logística',
    descricao: 'Gestão e controle de remessas, transferências e entregas entre lojas e matriz',
  },
  {
    id: 'manutencao',
    nome: 'Manutenção',
    descricao: 'Controle de manutenções preventivas e corretivas com cálculo de prazos por loja',
  },
  {
    id: 'ferias',
    nome: 'Férias',
    descricao: 'Períodos aquisitivos, concessões e mapa de férias',
  },
  {
    id: 'folgas',
    nome: 'Folgas',
    descricao: 'Controle de saldo, concessões e créditos de folgas',
  },
  {
    id: 'documentos',
    nome: 'Documentos',
    descricao: 'Upload e gestão de documentos do colaborador e modelos RH',
  },
  {
    id: 'ponto',
    nome: 'Folha de Ponto',
    descricao: 'Lançamentos, conferência e fechamento de folha de ponto',
  },
  {
    id: 'holerites',
    nome: 'Holerites',
    descricao: 'Importação de demonstrativos de pagamento, envio para assinatura e arquivamento',
  },
  {
    id: 'fechamentos',
    nome: 'Fechamentos',
    descricao: 'Fechamentos de caixa diários, turnos e conferências',
  },
  {
    id: 'metas',
    nome: 'Planejamento de Metas',
    descricao: 'Metas mensais, histórico ano anterior, distribuição diária e acompanhamento',
  },
  {
    id: 'impostos',
    nome: 'Impostos',
    descricao: 'Controle do Simples Nacional, DARF, RBT12 e teto por CNPJ',
  },
  {
    id: 'cadastros_gerais',
    nome: 'Cadastros Gerais',
    descricao: 'Lojas, CNPJs/Empresas, PDVs, Meios de Pagamento e Regras',
  },
  {
    id: 'politica_salarial',
    nome: 'Política Salarial',
    descricao:
      'Configuração de parâmetros de remuneração por loja e perfil, benefícios e sindicatos',
  },
  {
    id: 'resumo_contabilidade',
    nome: 'Resumo para Contabilidade',
    descricao: 'Apuração e fechamento contábil mensal de rubricas e encargos por colaborador',
  },
  {
    id: 'relatorio_gestao',
    nome: 'Relatório de Gestão de Colaboradores',
    descricao:
      'Quadro consolidado de colaboradores, vínculos, contratos de experiência e auditoria',
  },
  {
    id: 'mapa_ferias',
    nome: 'Mapa de Férias',
    descricao: 'Calendário visual e escala mensal de períodos de férias da equipe',
  },
  {
    id: 'administracao_rh',
    nome: 'Administração RH',
    descricao: 'Gestão de tabelas auxiliares de RH, cargos, situações e tipos de movimentação',
  },
  {
    id: 'ocorrencias',
    nome: 'Ocorrências',
    descricao:
      'Registro e acompanhamento de sobras, faltas, sangrias e inconsistências operacionais',
  },
  {
    id: 'conciliacao_pdv',
    nome: 'Conciliação PDV',
    descricao: 'Conferência e batimento de vendas entre sistemas de frente de caixa e financeiro',
  },
  {
    id: 'conciliacao_diaria',
    nome: 'Conciliação Diária',
    descricao: 'Cruzamento loja × dia de Dinheiro (Envelope/Extrato) e Cartão (Liquidação/Extrato)',
  },
  {
    id: 'importacoes',
    nome: 'Importações',
    descricao:
      'Importação em lote de planilhas de fechamento, contratos de locação e dados contábeis',
  },
  {
    id: 'recebiveis',
    nome: 'Recebíveis',
    descricao: 'Controle de transações de cartões/adquirentes e previsão de liquidações',
  },
]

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

export const PERMISSOES_PADRAO: MatrizPermissoes = {
  Administrador: {
    colaboradores: { visualizar: true, criar: true, editar: true, excluir: true },
    contratos: { visualizar: true, criar: true, editar: true, excluir: true },
    contratos_locacao: { visualizar: true, criar: true, editar: true, excluir: true },
    despesas: { visualizar: true, criar: true, editar: true, excluir: true },
    cartao_empresa: { visualizar: true, criar: true, editar: true, excluir: true },
    compras: { visualizar: true, criar: true, editar: true, excluir: true },
    logistica: { visualizar: true, criar: true, editar: true, excluir: true },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: true },
    ferias: { visualizar: true, criar: true, editar: true, excluir: true },
    folgas: { visualizar: true, criar: true, editar: true, excluir: true },
    documentos: { visualizar: true, criar: true, editar: true, excluir: true },
    ponto: { visualizar: true, criar: true, editar: true, excluir: true },
    holerites: { visualizar: true, criar: true, editar: true, excluir: true },
    fechamentos: { visualizar: true, criar: true, editar: true, excluir: true },
    metas: { visualizar: true, criar: true, editar: true, excluir: true },
    impostos: { visualizar: true, criar: true, editar: true, excluir: true },
    cadastros_gerais: { visualizar: true, criar: true, editar: true, excluir: true },
    politica_salarial: { visualizar: true, criar: true, editar: true, excluir: true },
    resumo_contabilidade: { visualizar: true, criar: true, editar: true, excluir: true },
    relatorio_gestao: { visualizar: true, criar: true, editar: true, excluir: true },
    mapa_ferias: { visualizar: true, criar: true, editar: true, excluir: true },
    administracao_rh: { visualizar: true, criar: true, editar: true, excluir: true },
    ocorrencias: { visualizar: true, criar: true, editar: true, excluir: true },
    conciliacao_pdv: { visualizar: true, criar: true, editar: true, excluir: true },
    conciliacao_diaria: { visualizar: true, criar: true, editar: true, excluir: true },
    importacoes: { visualizar: true, criar: true, editar: true, excluir: true },
    recebiveis: { visualizar: true, criar: true, editar: true, excluir: true },
  },
  Financeiro: {
    colaboradores: { visualizar: true, criar: true, editar: true, excluir: true },
    contratos: { visualizar: true, criar: true, editar: true, excluir: false },
    contratos_locacao: { visualizar: true, criar: true, editar: true, excluir: true },
    despesas: { visualizar: true, criar: true, editar: true, excluir: true },
    cartao_empresa: { visualizar: true, criar: true, editar: true, excluir: true },
    compras: { visualizar: true, criar: true, editar: true, excluir: true },
    logistica: { visualizar: true, criar: true, editar: true, excluir: true },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: true },
    ferias: { visualizar: true, criar: true, editar: true, excluir: false },
    folgas: { visualizar: true, criar: true, editar: true, excluir: false },
    documentos: { visualizar: true, criar: true, editar: true, excluir: false },
    ponto: { visualizar: true, criar: true, editar: true, excluir: false },
    holerites: { visualizar: true, criar: true, editar: true, excluir: false },
    fechamentos: { visualizar: true, criar: true, editar: true, excluir: true },
    metas: { visualizar: true, criar: true, editar: true, excluir: true },
    impostos: { visualizar: true, criar: true, editar: true, excluir: true },
    cadastros_gerais: { visualizar: true, criar: true, editar: true, excluir: true },
    politica_salarial: { visualizar: true, criar: true, editar: true, excluir: false },
    resumo_contabilidade: { visualizar: true, criar: true, editar: true, excluir: true },
    relatorio_gestao: { visualizar: true, criar: true, editar: true, excluir: false },
    mapa_ferias: { visualizar: true, criar: true, editar: true, excluir: false },
    administracao_rh: { visualizar: true, criar: true, editar: true, excluir: false },
    ocorrencias: { visualizar: true, criar: true, editar: true, excluir: true },
    conciliacao_pdv: { visualizar: true, criar: true, editar: true, excluir: true },
    conciliacao_diaria: { visualizar: true, criar: true, editar: true, excluir: true },
    importacoes: { visualizar: true, criar: true, editar: true, excluir: true },
    recebiveis: { visualizar: true, criar: true, editar: true, excluir: true },
  },
  'Auxiliar Financeiro': {
    colaboradores: { visualizar: true, criar: false, editar: false, excluir: false },
    contratos: { visualizar: true, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: true, criar: true, editar: false, excluir: false },
    cartao_empresa: { visualizar: true, criar: true, editar: false, excluir: false },
    compras: { visualizar: true, criar: true, editar: true, excluir: false },
    logistica: { visualizar: true, criar: true, editar: true, excluir: false },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: false },
    ferias: { visualizar: true, criar: false, editar: false, excluir: false },
    folgas: { visualizar: true, criar: false, editar: false, excluir: false },
    documentos: { visualizar: true, criar: true, editar: false, excluir: false },
    ponto: { visualizar: true, criar: false, editar: false, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: true, criar: true, editar: true, excluir: false },
    metas: { visualizar: true, criar: false, editar: false, excluir: false },
    impostos: { visualizar: true, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: true, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: true, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: true, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: true, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: true, criar: true, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: true, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: true, criar: true, editar: true, excluir: false },
    importacoes: { visualizar: true, criar: true, editar: false, excluir: false },
    recebiveis: { visualizar: true, criar: false, editar: false, excluir: false },
  },
  'Gerente de Loja': {
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: false, criar: false, editar: false, excluir: false },
    compras: { visualizar: false, criar: false, editar: false, excluir: false },
    logistica: { visualizar: false, criar: false, editar: false, excluir: false },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: { visualizar: true, criar: true, editar: true, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: true, criar: true, editar: true, excluir: false },
    metas: { visualizar: true, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
  },
  Funcionário: {
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: false, criar: false, editar: false, excluir: false },
    compras: { visualizar: false, criar: false, editar: false, excluir: false },
    logistica: { visualizar: false, criar: false, editar: false, excluir: false },
    manutencao: { visualizar: false, criar: false, editar: false, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: { visualizar: true, criar: false, editar: true, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: false, criar: false, editar: false, excluir: false },
    metas: { visualizar: false, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
  },
  RH: {
    colaboradores: { visualizar: true, criar: true, editar: true, excluir: true },
    contratos: { visualizar: true, criar: true, editar: true, excluir: true },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: false, criar: false, editar: false, excluir: false },
    compras: { visualizar: false, criar: false, editar: false, excluir: false },
    logistica: { visualizar: false, criar: false, editar: false, excluir: false },
    manutencao: { visualizar: false, criar: false, editar: false, excluir: false },
    ferias: { visualizar: true, criar: true, editar: true, excluir: true },
    folgas: { visualizar: true, criar: true, editar: true, excluir: true },
    documentos: { visualizar: true, criar: true, editar: true, excluir: true },
    ponto: { visualizar: true, criar: true, editar: true, excluir: true },
    holerites: { visualizar: true, criar: true, editar: true, excluir: true },
    fechamentos: { visualizar: false, criar: false, editar: false, excluir: false },
    metas: { visualizar: false, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: true, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: true, criar: true, editar: true, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: true, criar: true, editar: true, excluir: false },
    mapa_ferias: { visualizar: true, criar: true, editar: true, excluir: true },
    administracao_rh: { visualizar: true, criar: true, editar: true, excluir: false },
    ocorrencias: { visualizar: true, criar: true, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: true, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: true, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: true, criar: false, editar: false, excluir: false },
  },
  Loja: {
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: false, criar: false, editar: false, excluir: false },
    compras: { visualizar: false, criar: false, editar: false, excluir: false },
    logistica: { visualizar: false, criar: false, editar: false, excluir: false },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: { visualizar: true, criar: true, editar: true, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: true, criar: true, editar: true, excluir: false },
    metas: { visualizar: true, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
  },
  'Responsável pelas Compras': {
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: true, criar: true, editar: true, excluir: false },
    compras: { visualizar: true, criar: true, editar: true, excluir: false },
    logistica: { visualizar: true, criar: true, editar: true, excluir: false },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: { visualizar: false, criar: false, editar: false, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: false, criar: false, editar: false, excluir: false },
    metas: { visualizar: false, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
  },
  'Compras/Logística': {
    colaboradores: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos: { visualizar: false, criar: false, editar: false, excluir: false },
    contratos_locacao: { visualizar: false, criar: false, editar: false, excluir: false },
    despesas: { visualizar: false, criar: false, editar: false, excluir: false },
    cartao_empresa: { visualizar: true, criar: false, editar: false, excluir: false },
    compras: { visualizar: true, criar: true, editar: true, excluir: false },
    logistica: { visualizar: true, criar: true, editar: true, excluir: false },
    manutencao: { visualizar: true, criar: true, editar: true, excluir: false },
    ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    folgas: { visualizar: false, criar: false, editar: false, excluir: false },
    documentos: { visualizar: false, criar: false, editar: false, excluir: false },
    ponto: { visualizar: false, criar: false, editar: false, excluir: false },
    holerites: { visualizar: false, criar: false, editar: false, excluir: false },
    fechamentos: { visualizar: false, criar: false, editar: false, excluir: false },
    metas: { visualizar: false, criar: false, editar: false, excluir: false },
    impostos: { visualizar: false, criar: false, editar: false, excluir: false },
    cadastros_gerais: { visualizar: false, criar: false, editar: false, excluir: false },
    politica_salarial: { visualizar: false, criar: false, editar: false, excluir: false },
    resumo_contabilidade: { visualizar: false, criar: false, editar: false, excluir: false },
    relatorio_gestao: { visualizar: false, criar: false, editar: false, excluir: false },
    mapa_ferias: { visualizar: false, criar: false, editar: false, excluir: false },
    administracao_rh: { visualizar: false, criar: false, editar: false, excluir: false },
    ocorrencias: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_pdv: { visualizar: false, criar: false, editar: false, excluir: false },
    conciliacao_diaria: { visualizar: false, criar: false, editar: false, excluir: false },
    importacoes: { visualizar: false, criar: false, editar: false, excluir: false },
    recebiveis: { visualizar: false, criar: false, editar: false, excluir: false },
  },
}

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

  if (p === 'administrador' || p === 'admin') return 'Administrador'
  if (p === 'financeiro') return 'Financeiro'
  if (p.includes('auxiliar')) return 'Auxiliar Financeiro'
  if (p === 'compras/logística' || p === 'compras/logistica') return 'Compras/Logística'
  if (p.includes('compras') || p.includes('comprador')) return 'Responsável pelas Compras'
  if (p === 'rh') return 'RH'
  if (p.includes('gerente')) return 'Gerente de Loja'
  if (p === 'funcionário' || p === 'funcionario') return 'Funcionário'

  // Verificar se bate com algum perfil customizado em cache
  const customMatch = _perfisCustomizadosCache.find(
    (c) => c.key.toLowerCase() === p || c.nome.toLowerCase() === p,
  )
  if (customMatch) {
    return customMatch.key
  }

  // Se não encontrar, retorna a string trimmed preservada (caso seja perfil customizado recém-criado)
  return trimmed
}

/**
 * Carrega a matriz de permissões atual (tentando banco -> localStorage -> default)
 */
export async function getMatrizPermissoes(): Promise<MatrizPermissoes> {
  // 1. Tentar ler do banco (parametros_rh)
  try {
    const registro = await pb
      .collection('parametros_rh')
      .getFirstListItem(`chave = '${PARAM_CHAVE}'`)
    if (registro?.valor) {
      const parsed = JSON.parse(registro.valor)
      if (typeof parsed === 'object') {
        const mesclada = mesclarComPadrao(parsed)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mesclada))
        return mesclada
      }
    }
  } catch {
    // Registro pode não existir ainda no banco, segue para cache/padrão
  }

  // 2. Tentar ler do localStorage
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

  // 3. Fallback padrão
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
  const p = normalizarPerfil(perfil).toLowerCase()
  return p === 'gerente de loja' || p === 'loja' || p === 'funcionário' || p === 'funcionario'
}

/**
 * Lista dos 6 módulos estritamente permitidos para usuários de loja e gerentes:
 * 1. Início (/)
 * 2. Fechamento Diário (/fechamento/novo, /fechamento/editar/:id, /fechamento/:id)
 * 3. Histórico de Fechamento (/fechamentos)
 * 4. Caixinha (/caixinha)
 * 5. Metas (/metas)
 * 6. Folha de Ponto (/rh/folhas-ponto, /rh/folhas-ponto/:id)
 */
export const SUBMODULOS_PERMITIDOS_LOJA_GERENTE: SubmoduloPermissao[] = [
  'fechamentos',
  'metas',
  'ponto',
  'manutencao',
]

/**
 * Verifica se uma rota do aplicativo é permitida para perfil de loja/gerente
 */
export function rotaPermitidaLojaGerente(pathname: string): boolean {
  const p = pathname.toLowerCase().split('?')[0].split('#')[0]

  if (p === '/' || p === '') return true
  if (p === '/fechamento/novo') return true
  if (p.startsWith('/fechamento/editar/')) return true
  if (p.startsWith('/fechamento/') && !p.startsWith('/fechamento-auditoria')) return true
  if (p === '/fechamentos') return true
  if (p === '/caixinha') return true
  if (p === '/metas') return true
  if (p === '/rh/folhas-ponto') return true
  if (p.startsWith('/rh/folhas-ponto/')) return true
  if (p === '/rh/holerites') return true
  if (p === '/manutencao') return true

  // Módulos restritos para perfil estrito de loja/gerente
  if (p === '/cartao-empresa') return false
  if (p === '/compras') return false
  if (p === '/logistica') return false

  return false
}
