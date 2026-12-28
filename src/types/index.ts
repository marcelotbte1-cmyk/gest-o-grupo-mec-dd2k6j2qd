export type PerfilUsuario =
  | 'Funcionário'
  | 'Gerente'
  | 'Gerente de Loja'
  | 'Loja'
  | 'Auxiliar financeiro'
  | 'Auxiliar Financeiro'
  | 'Financeiro'
  | 'RH'
  | 'Administrador'
  | 'Responsável pelas Compras'
  | 'Compras'
  | (string & {})

export type StatusFechamento =
  | 'Em preenchimento'
  | 'Enviado pela loja'
  | 'Em conferência'
  | 'Conciliado'
  | 'Divergência'
  | 'Corrigido'
  | 'Aprovado'

export interface Empresa {
  id: string
  cnpj: string
  razao_social: string
  nome_fantasia: string
  status: 'Ativo' | 'Inativo'
  observacoes?: string
  created: string
  updated: string
}

export interface Loja {
  id: string
  empresa_id: string
  codigo: string // "Loja 01", etc.
  nome: string
  ponto_sabado_sem_limite?: boolean
  ponto_jornada_440?: boolean
  segmento:
    | 'Franquia Cacau Show'
    | 'Franquia da Havaianas'
    | 'Multimarcas Vestuário'
    | 'Doceria e Cafeteria'
  local_tipo: 'Loja de Shopping' | 'Loja de Rua'
  cidade?: string
  gerente?: string
  responsavel_fechamento?: string
  qtd_caixas?: number
  percentual_gis?: number
  d_plus_deposito?: number
  modulo_fornecedor?: boolean
  modulo_telemetria?: boolean
  token_admissao?: string
  apelidos?: string[]
  escala_5x2?: boolean
  email_envio_metas?: string
  whatsapp_envio_metas?: string
  expand?: {
    empresa_id?: Empresa
  }
  created: string
  updated: string
}

export interface UsuarioLoja {
  id: string
  usuario_id: string
  loja_id: string
  perfil: PerfilUsuario
  loja_principal?: boolean
  ativo?: boolean
  modulo_rh?: boolean
  expand?: {
    loja_id?: Loja
  }
}

// -------------------------------------------------------------
// CONTRATOS DE LOCAÇÃO DE IMÓVEIS (LOJAS)
// -------------------------------------------------------------

export type TipoReajusteContrato = 'indice' | 'percentual_fixo'
export type OrigemDadosContrato = 'planilha' | 'manual'

export interface ContratoLocacao {
  id: string
  loja_id: string
  metragem?: number
  tipo_reajuste?: TipoReajusteContrato
  indice_reajuste?: string // IPCA | IGP-DI | IGP-M
  percentual_reajuste?: number // ex: 0.04 = 4%
  mes_base_reajuste?: string // ex: "jul/2024"
  aluguel_minimo?: number
  aluguel_m2_inicial?: number
  data_inicio?: string
  data_vencimento?: string
  data_negociacao_renovatoria?: string
  reajuste_1?: number
  reajuste_2?: number
  reajuste_3?: number
  reajuste_4?: number
  reajuste_5?: number
  origem_dados?: OrigemDadosContrato
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export type SituacaoContratoLocacao =
  | 'Vencido'
  | 'Renovatória'
  | 'Vigente'
  | 'Sem data de vencimento'

export interface ContratoLocacaoCalculado {
  contrato: ContratoLocacao
  loja?: Loja
  aluguelAtual: number
  aluguelM2Atual: number
  diasAteVencimento: number | null
  diasAteLimiteRenovacao: number | null // vencimento - 240 dias (início da janela renovatória)
  situacaoTexto: string
  situacaoTipo: 'vencido' | 'renovatoria' | 'vigente' | 'sem_data'
  variacaoReajustes: {
    deMinimoParaR1?: number
    deR1ParaR2?: number
    deR2ParaR3?: number
    deR3ParaR4?: number
    deR4ParaR5?: number
  }
}

export interface PDV {
  id: string
  loja_id: string
  codigo: string
  fornecedor?: string
  fundo_fixo?: number
  ativo?: boolean
  expand?: {
    loja_id?: Loja
  }
}

export interface FormaPagamentoAdicional {
  id: string
  loja_id: string
  nome_relatorio: string
  chave_normalizada: string
  tipo: 'cartao' | 'dinheiro' | 'eletronico' | 'outro'
  categoria?: string
  conta_faturamento?: boolean
  bandeiras?: string[]
  ativo?: boolean
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export interface MeioPagamento {
  id: string
  nome: string
  categoria:
    | 'Dinheiro'
    | 'PIX'
    | 'Débito'
    | 'Crédito'
    | 'Voucher/Benefício'
    | 'Ecommerce'
    | 'Interno'
    | 'Outro'
  operador?: string
  ativo?: boolean
}

export interface LojaMeioPagamento {
  id: string
  loja_id: string
  meio_pagamento_id: string
  ativo?: boolean
  compoe_venda?: boolean
  conciliar?: boolean
  adquirente?: 'Cielo' | 'Rede' | 'Itau' | 'Outra' | 'Nenhuma'
  expand?: {
    meio_pagamento_id?: MeioPagamento
  }
}

export interface FechamentoItem {
  id?: string
  fechamento_id?: string
  meio_pagamento_id: string
  valor: number
  origem?: string
  expand?: {
    meio_pagamento_id?: MeioPagamento
  }
}

export interface Fechamento {
  id: string
  loja_id: string
  data: string // YYYY-MM-DD
  pdv_id?: string
  usuario_id: string
  status: StatusFechamento
  total_dia: number
  total_pdv: number
  quantidade_tickets: number
  ticket_medio: number
  valor_gis?: number
  temperatura_loja?: number
  temperatura_estoque?: number
  fundo_esperado?: number
  fundo_contado?: number
  sobra_falta?: number
  fornecedor_saldo?: number
  observacoes?: string
  justificativa?: string
  auditado?: boolean
  valor_final_auditado?: number
  auditado_por_id?: string
  auditado_por_nome?: string
  auditado_em?: string
  expand?: {
    loja_id?: Loja
    pdv_id?: PDV
  }
  created: string
  updated: string
}

export interface CaixinhaMovimento {
  id: string
  loja_id: string
  tipo: 'Entrada' | 'Saída'
  descricao: string
  valor: number
  comprovante?: string
  fechamento_id?: string
  usuario_id?: string
  created: string
}

export interface Envelope {
  id: string
  loja_id: string
  data: string
  valor: number
  protocolo?: string
  status: 'Aberto' | 'Recolhido' | 'Entregue' | 'Depositado' | 'Conciliado'
  forma_destinacao?: 'Entregue via protocolo' | 'Depósito banco'
  deposito_id?: string
  observacoes?: string
  expand?: {
    loja_id?: Loja
  }
  created: string
}

export interface FornecedorMovimento {
  id: string
  loja_id: string
  tipo: 'Entrada' | 'Saída'
  descricao: string
  valor: number
  comprovante?: string
  status_conferencia: 'Pendente' | 'Conferido'
  created: string
}

// ==========================================
// MÓDULO DESPESAS E FORNECEDORES POR LOJA
// ==========================================

export type MarcaDespesa = 'Cacau Show' | 'Pingo Doce' | 'Under Down' | 'Havaianas' | 'Todas'

export interface DespesaGrupo {
  id: string
  nome: string
  marca: MarcaDespesa
  ativo: boolean
  ordem?: number
  observacoes?: string
  excluir_dre?: boolean
  created?: string
  updated?: string
}
export interface DespesaDescricao {
  id: string
  descricao_padronizada: string
  grupo_id?: string
  grupos_nomes?: string[]
  marcas?: string[]
  lojas_codigos?: string[]
  codigos_originais?: string
  variacoes_encontradas?: string
  ativo?: boolean
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    grupo_id?: DespesaGrupo
  }
}

export interface DespesaFornecedor {
  id: string
  nome_padronizado: string
  cnpj?: string
  contato?: string
  marcas?: string[]
  lojas_codigos?: string[]
  variacoes_encontradas?: string
  ativo?: boolean
  observacoes?: string
  created?: string
  updated?: string
}

export interface HistoricoAuditoriaLancamento {
  data: string
  usuario_id?: string
  usuario_nome?: string
  valor_anterior?: number
  valor_novo?: number
  data_anterior?: string
  data_nova?: string
  acao: 'criacao' | 'edicao' | 'exclusao'
  detalhes?: string
}

export type TipoDespesaLancamento = 'despesa' | 'fornecedor'
export type ClassificacaoDespesa = 'CMV' | 'Despesa'
export type PeriodicidadeFiltroDespesa =
  | 'todas'
  | 'a_vista'
  | 'parcelado'
  | 'mensal'
  | 'quinzenal'
  | 'semanal'
  | 'intervalo_dias'

export interface DespesaLancamento {
  id: string
  tipo?: TipoDespesaLancamento // 'despesa' (DRE) ou 'fornecedor' (CMV)
  classificacao?: ClassificacaoDespesa // 'CMV' ou 'Despesa' (padrão 'Despesa')
  loja_id: string
  data: string // "YYYY-MM-DD" — obrigatória, dia do lançamento
  competencia: string // "YYYY-MM" — derivada do dia do lançamento
  ano: number
  mes: number
  grupo_id?: string // obrigatório no fluxo de despesa, nulo em fornecedor
  descricao_id?: string // obrigatório no fluxo de despesa, nulo em fornecedor
  fornecedor_id?: string // obrigatório no fluxo de fornecedor
  fornecedor_nome?: string
  valor: number
  observacao?: string
  qtd_parcelas?: number
  periodicidade?: string
  intervalo_dias?: number
  criado_por_id?: string
  criado_por_nome?: string
  atualizado_por_id?: string
  atualizado_por_nome?: string
  origem_importacao?: boolean
  rateio_id?: string
  historico_auditoria?: HistoricoAuditoriaLancamento[]
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
    grupo_id?: DespesaGrupo
    descricao_id?: DespesaDescricao
    fornecedor_id?: DespesaFornecedor
  }
}

export type StatusDespesaParcela = 'Pendente' | 'Paga'
export type PeriodicidadeParcelamento = 'mensal' | 'personalizado_dias'

export interface DespesaParcela {
  id: string
  lancamento_id: string
  loja_id: string
  tipo?: TipoDespesaLancamento
  classificacao?: ClassificacaoDespesa
  fornecedor_id?: string
  fornecedor_nome?: string
  descricao?: string
  numero_parcela: number
  total_parcelas: number
  identificador_parcela: string // ex: "1/5", "2/5"
  valor: number
  data_vencimento: string // "YYYY-MM-DD"
  status: StatusDespesaParcela
  data_pagamento?: string // "YYYY-MM-DD"
  pago_por_id?: string
  pago_por_nome?: string
  observacao?: string
  origem_importacao?: boolean
  created?: string
  updated?: string
  expand?: {
    lancamento_id?: DespesaLancamento
    loja_id?: Loja
    fornecedor_id?: DespesaFornecedor
  }
}

export interface DreMargemCmv {
  id: string
  competencia: string // "YYYY-MM"
  loja_id: string
  operacao_codigo: string // 'cacau_show' | 'havaianas' | 'pingo_doce' | 'under_down'
  operacao_nome?: string
  margem_cmv_percentual: number // ex: 38.5
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
  created?: string
  updated?: string
}

export interface LinhaDreItem {
  id: string
  data: string
  descricao: string
  lojaCodigo: string
  operacaoCodigo: string
  operacaoNome: string
  valor: number
  origem: string
  tipo: 'faturamento' | 'despesa' | 'cmv'
}

export interface DreOperacaoBloco {
  operacaoCodigo: string
  operacaoNome: string
  faturamento: number
  margemCmvPercentual?: number // pode ser undefined se nenhuma margem cadastrada
  valorCmv: number // faturamento * (margem / 100)
  temMargemDefinida: boolean
}

export type FonteFaturamentoDre = 'fechamentos' | 'metas_distribuicao_diaria'

export interface DreCompetenciaResumo {
  competencia: string
  lojaId: string // 'todas' ou id específico
  faturamentoTotal: number
  fonteFaturamento: FonteFaturamentoDre
  fonteFaturamentoDescricao: string
  operacoes: DreOperacaoBloco[]
  despesasOperacionaisCaixa: number
  cmvTotal: number
  resultadoIlo: number // faturamento - despesasCaixa - cmvTotal
  iloMargemPct: number // resultadoIlo / faturamentoTotal * 100
  temAlgumaMargemDefinida: boolean
  itensFaturamento: LinhaDreItem[]
  itensDespesasCaixa: LinhaDreItem[]
}

export interface PreviewParcelaItem {
  numero: number
  totalParcelas: number
  identificador: string // "1/5"
  dataVencimento: string // "YYYY-MM-DD"
  valor: number
  status: StatusDespesaParcela
}

export interface Meta {
  id: string
  loja_id: string
  nome: string
  periodo: string // YYYY-MM
  valor_meta: number
  tipo_regra: 'crescimento_ano_anterior' | 'valor_fixo' | 'ponto_equilibrio'
  percentual_min?: number
  percentual_max?: number
  fonte?: string
  responsavel?: string
  status: 'Ativa' | 'Inativa'
  expand?: {
    loja_id?: Loja
  }
}

export interface Ocorrencia {
  id: string
  loja_id: string
  tipo:
    | 'Falta de caixa'
    | 'Sobra de caixa'
    | 'Divergência PDV'
    | 'Divergência Cielo'
    | 'Divergência Rede'
    | 'Divergência Itaú'
    | 'PIX'
    | 'Voucher'
    | 'iFood'
    | 'Temperatura irregular'
    | 'Depósito/Envelope divergente'
    | 'Outros'
  categoria:
    | 'Caixa'
    | 'Conciliação'
    | 'Adquirente'
    | 'Banco'
    | 'Pagamento'
    | 'Marketplace'
    | 'Operacional'
    | 'Outro'
  prioridade: 'Alta' | 'Média' | 'Baixa'
  origem: 'Automática' | 'Manual'
  valor?: number
  descricao: string
  responsavel_id?: string
  status: 'Aberta' | 'Em análise' | 'Resolvida'
  justificativa?: string
  fechamento_id?: string
  expand?: {
    loja_id?: Loja
  }
  created: string
}

export interface Regra {
  id: string
  id_regra: string
  escopo: 'Grupo' | 'Loja'
  loja_id?: string
  segmento?: string
  modulo: string
  nome: string
  gatilho?: string
  entrada_fonte?: string
  logica?: string
  parametro?: string
  tolerancia?: number
  prioridade: 'Crítica' | 'Alta' | 'Média' | 'Baixa'
  acao_ok?: string
  acao_divergencia?: string
  status: string
}

export interface AuditoriaRegistro {
  id: string
  usuario_id: string
  entidade: string
  registro_id: string
  campo?: string
  valor_anterior?: string
  valor_novo?: string
  justificativa?: string
  created: string
  expand?: {
    usuario_id?: {
      name?: string
      email?: string
    }
  }
}

export interface ContaBancaria {
  id: string
  loja_id: string
  banco: string
  agencia: string
  conta: string
  tipo_conta?: string
  cnpj_titular?: string
}

export interface Conciliacao {
  id: string
  tipo: 'PDV_Fechamento' | 'Fechamento_Adquirente' | 'Recebivel_Banco' | 'Envelope_Deposito'
  origem_id: string
  destino_id?: string
  origem_valor?: number
  destino_valor?: number
  diferenca?: number
  status: 'Conciliado' | 'Divergência'
  usuario_id?: string
  created: string
}

export interface MovimentacaoBancaria {
  id: string
  conta_bancaria_id?: string
  data: string
  documento?: string
  historico?: string
  tipo: 'Credito' | 'Debito'
  valor: number
  saldo?: number
  conciliado?: boolean
  envelope_id?: string
  fechamento_id?: string
  created?: string
}

export interface Recebivel {
  id: string
  loja_id: string
  adquirente?: string
  data_venda?: string
  data_prevista: string
  valor_bruto?: number
  valor_liquido: number
  status?: string
  created?: string
}

export interface TransacaoAdquirente {
  id: string
  loja_id: string
  adquirente: 'Cielo' | 'Rede' | 'Outra'
  nsu?: string
  bandeira?: string
  parcela?: number
  valor_bruto: number
  taxa?: number
  valor_liquido?: number
  data_transacao: string
  data_recebimento_prevista?: string
  status: 'Previsto' | 'Liquidado' | 'Divergente' | 'Dados incompletos'
  created: string
}

export interface Anexo {
  id: string
  entidade_tipo: 'fechamento' | 'caixinha' | 'envelope' | 'fornecedor' | 'ocorrencia'
  entidade_id: string
  arquivo: string
  descricao?: string
  created: string
  updated: string
}

// ==========================================
// MÓDULO RH (Recursos Humanos)
// ==========================================

export type ModuloAcesso = 'RH' | 'Financeiro' | 'Ambos' | 'Administrador'

export interface Cargo {
  id: string
  nome: string
  perfil_politica_chave?: PerfilPoliticaChave
  ativo: boolean
  created?: string
  updated?: string
}

export type SituacaoColaborador = 'Ativo' | 'Inativo'

export interface Colaborador {
  id: string
  nome_completo: string
  situacao: SituacaoColaborador | string
  cargo_id?: string
  cargo_confianca?: boolean
  loja_atuante_id?: string
  loja_registro_id?: string
  data_admissao?: string
  data_rescisao?: string
  data_nascimento?: string
  cpf?: string // TEXTO — sempre preservando formatação e zeros à esquerda
  rg?: string
  ctps?: string
  ctps_numero?: string
  ctps_serie?: string
  pis?: string
  nacionalidade?: string
  profissao?: string
  celular?: string
  email?: string
  endereco?: string
  endereco_numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  cep?: string
  estado_civil?:
    | 'Solteiro(a)'
    | 'Casado(a)'
    | 'Divorciado(a)'
    | 'Viúvo(a)'
    | 'União Estável'
    | 'Outro'
  possui_filhos?: boolean
  qtd_filhos?: number
  contato_emergencia?: string
  telefone_emergencia?: string
  nome_mae?: string
  expand?: {
    cargo_id?: Cargo
    loja_atuante_id?: Loja
    loja_registro_id?: Loja
  }
  created?: string
  updated?: string
}

export type SituacaoContrato = 'Ativo' | 'Prorrogado' | 'Efetivado' | 'Rescindido' | 'Inativo'

export interface NotificacaoSistema {
  id: string
  titulo: string
  descricao: string
  perfil_alvo?: string
  lida: boolean
  link?: string
  created?: string
  updated?: string
}

export interface ContratoTrabalho {
  id: string
  colaborador_id: string
  data_inicio: string
  primeira_prorrogacao?: string
  segunda_prorrogacao?: string
  contrato_experiencia?: boolean
  situacao: SituacaoContrato | string
  situacao_id?: string
  data_rescisao?: string
  observacoes?: string
  excluido_em?: string
  expand?: {
    colaborador_id?: Colaborador
  }
  created?: string
  updated?: string
}

export interface ItemAuxiliarRH {
  id: string
  nome: string
  ativo: boolean
  created?: string
  updated?: string
}

export type TipoMovimentoFolga = 'Crédito de folga' | 'Concessão' | 'Ajuste' | 'Cancelamento'

export interface FolgaMovimento {
  id: string
  colaborador_id: string
  data: string
  tipo: TipoMovimentoFolga
  qtd_dias: number // Positivo para crédito/ajuste positivo, negativo para concessão ou débito
  motivo?: string
  observacao?: string
  responsavel_id?: string
  expand?: {
    colaborador_id?: Colaborador
    responsavel_id?: {
      name?: string
      email?: string
    }
  }
  created?: string
  updated?: string
}

export type SituacaoFeriasPeriodo =
  | 'Dentro do prazo'
  | 'A vencer'
  | 'Vencido'
  | 'Programado'
  | 'Usufruído'

export interface FeriasPeriodo {
  id: string
  colaborador_id: string
  inicio_aquisitivo: string
  fim_aquisitivo: string
  limite_concessao: string
  situacao: SituacaoFeriasPeriodo
  dias_direito?: number
  periodo1_inicio?: string
  periodo1_fim?: string
  periodo1_dias?: number
  periodo2_inicio?: string
  periodo2_fim?: string
  periodo2_dias?: number
  periodo3_inicio?: string
  periodo3_fim?: string
  periodo3_dias?: number
  abono_pecuniario_dias?: number
  abono_pecuniario_data?: string
  abono_pecuniario_obs?: string
  saldo_restante?: number
  necessita_revisao_manual?: boolean
  historico_migracao?: string
  expand?: {
    colaborador_id?: Colaborador
  }
  created?: string
  updated?: string
}

export interface FeriasEvento {
  id: string
  periodo_id: string
  inicio_planejado?: string
  fim_planejado?: string
  dias_planejados?: number
  venda_abono_dias?: number
  inicio_realizado?: string
  fim_realizado?: string
  dias_realizados?: number
  dias_pendentes?: number
  previsao_utilizacao?: string
  observacao?: string
  expand?: {
    periodo_id?: FeriasPeriodo & {
      expand?: {
        colaborador_id?: Colaborador
      }
    }
  }
  created?: string
  updated?: string
}

export interface DocumentoColaborador {
  id: string
  colaborador_id: string
  arquivo: string
  descricao?: string
  tipo?:
    | 'Documento Pessoal'
    | 'Contrato'
    | 'Exame Admissional/Periódico'
    | 'Atestado'
    | 'Termo'
    | 'Outro'
    | string
  tipo_documento_id?: string
  expand?: {
    colaborador_id?: Colaborador
    tipo_documento_id?: TipoDocumentoRH
  }
  created?: string
  updated?: string
}

export interface ParametroRh {
  id: string
  chave: string
  valor: string
  descricao?: string
  created?: string
  updated?: string
}

export interface TipoDocumentoRH {
  id: string
  nome: string
  descricao?: string
  ativo: boolean
  created?: string
  updated?: string
}

export type CategoriaModeloDocumento =
  | 'Modelos de Contratos de Trabalho'
  | 'Termos Aditivos'
  | 'Modelos de Advertências'
  | 'Modelos de Suspensões'
  | 'Regras e Regulamentos do Grupo MeC'
  | 'Outros Documentos de RH'

export interface ModeloDocumentoRH {
  id: string
  nome: string
  categoria?: CategoriaModeloDocumento | string
  tipo_documento_id?: string
  descricao?: string
  conteudo_modelo?: string
  arquivo?: string
  ativo: boolean
  versao?: string
  usuario_id?: string
  created?: string
  updated?: string
  expand?: {
    usuario_id?: {
      id?: string
      name?: string
      email?: string
    }
    tipo_documento_id?: TipoDocumentoRH
  }
}

export type TipoColaboradorMovimentacao =
  | 'Admissão'
  | 'Alteração de cargo/função'
  | 'Promoção'
  | 'Transferência de Loja Atuante'
  | 'Transferência de Loja de Registro'
  | 'Transferência entre CNPJs'
  | 'Alteração salarial'
  | 'Alteração de jornada/carga horária'
  | 'Afastamento'
  | 'Retorno de afastamento'
  | 'Rescisão'
  | 'Recontratação'
  | 'Alteração contratual'
  | 'Outro'

export type TipoJornadaPonto = '8h' | '6h'
export type EscalaLojaTipo = '3x1' | '2x1' | '6x1' | '3x1_extra' | '3x1_folga_extra'
// StatusFolhaPonto declarada acima

export interface PontoLojaHorario {
  id: string
  loja_id: string
  escala_tipo: EscalaLojaTipo | string
  abre_seg_sab?: string
  fecha_seg_sab?: string
  abre_dom_fer?: string
  fecha_dom_fer?: string
  abre_sab?: string
  fecha_sab?: string
  abre_sex_sab?: string
  fecha_sex_sab?: string
  descricao_jornada?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export type TipoCampanhaPonto = 'abertura' | 'fechamento'

export interface PontoCampanha {
  id: string
  loja_id: string
  ano: number
  data: string
  nome_campanha: string
  tipo?: TipoCampanhaPonto
  horario_abertura?: string
  horario_fechamento?: string
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export type StatusFolhaPonto =
  | 'Em preenchimento'
  | 'Concluída pelo gerente'
  | 'Conferida'
  | 'Em fechamento RH'
  | 'Aguardando assinaturas'
  | 'Fechada'
  | 'Fechada/Arquivada'
  | 'Arquivada'

export type DecisaoSaldoRH =
  | 'repassar_integral'
  | 'repassar_parcial'
  | 'pagar_integral'
  | 'pagar_parcial'
  | 'zerar'

export interface DadosFechamentoPonto {
  fechado_por_id: string
  fechado_por_nome?: string
  fechado_em: string
  decisao_normal: DecisaoSaldoRH
  decisao_feriado: DecisaoSaldoRH
  saldo_final_normal_minutos: number
  saldo_final_feriado_minutos: number
  repassado_normal_minutos: number
  pago_normal_minutos: number
  repassado_feriado_minutos: number
  pago_feriado_minutos: number
  observacoes?: string
}

export interface PontoFolha {
  id: string
  colaborador_id: string
  loja_atuante_id: string
  competencia_ano: number
  competencia_mes: number
  periodo_inicio: string
  periodo_fim: string
  titulo: string
  tipo_jornada: TipoJornadaPonto
  status: StatusFolhaPonto
  saldo_normal_minutos: number
  saldo_feriado_minutos: number
  saldo_horas_compensar_minutos?: number
  total_horas_trabalhadas_minutos: number
  total_horas_justificadas_minutos?: number
  aberta_por_funcionario?: boolean
  saldo_inicial_normal_minutos?: number
  saldo_inicial_feriado_minutos?: number
  saldo_repassado_normal_minutos?: number
  saldo_repassado_feriado_minutos?: number
  saldo_pago_normal_minutos?: number
  saldo_pago_feriado_minutos?: number
  fechado_por_id?: string
  fechado_em?: string
  dados_fechamento?: DadosFechamentoPonto | null
  observacoes?: string
  arquivado_em?: string
  arquivado_por_id?: string
  conferido_por_id?: string
  conferido_em?: string
  // Assinaturas Eletrônicas (Portaria 671/2021)
  assinatura_funcionario_cpf?: string
  assinatura_funcionario_nome?: string
  assinatura_funcionario_em?: string
  assinatura_funcionario_ip?: string
  assinatura_funcionario_token?: string
  assinatura_funcionario_token_expira?: string
  assinatura_funcionario_imagem?: string
  assinatura_funcionario_imagem_url?: string | null

  assinatura_gerente_cpf?: string
  assinatura_gerente_nome?: string
  assinatura_gerente_em?: string
  assinatura_gerente_ip?: string
  assinatura_gerente_token?: string
  assinatura_gerente_token_expira?: string
  assinatura_gerente_usuario_id?: string
  assinatura_gerente_imagem?: string
  assinatura_gerente_imagem_url?: string | null

  enviado_para_assinatura_em?: string

  // Ciclo de correção do gerente (migração 0224, hook ponto_bloqueio.js):
  // motivo preenchido reabre os dias solicitados para o funcionário até o fim
  // do mês em conferência ou até salvar a correção — o que vier primeiro.
  motivo_solicitacao_ajuste?: string
  solicitado_ajuste_em?: string
  solicitado_ajuste_por?: string

  created?: string
  updated?: string
  expand?: {
    colaborador_id?: Colaborador
    loja_atuante_id?: Loja
    conferido_por_id?: {
      id?: string
      name?: string
      email?: string
    }
    fechado_por_id?: {
      id?: string
      name?: string
      email?: string
    }
    arquivado_por_id?: {
      id?: string
      name?: string
      email?: string
    }
    assinatura_gerente_usuario_id?: {
      id?: string
      name?: string
      email?: string
    }
  }
}

export interface PontoInconsistencia {
  tipo:
    | 'extra_excessiva'
    | 'intervalo_curto'
    | 'descanso_interjornada_curto'
    | 'rua_dom_sem_campanha'
    | 'bloqueio_7_dias'
    | 'horario_incompleto'
    | 'aguardando_preenchimento'
    | 'dia_vencido_sem_preenchimento'
  mensagem: string
  severidade: 'vermelho' | 'bloqueio' | 'info' | 'aviso'
}

/** FASE 2c: destino do FERIADO TRABALHADO — escolha do usuário, sem efeito no motor nesta parte. */
export type FeriadoOpcaoPonto = 'folga_extra' | 'pagar_100'

export type TipoDiaPonto =
  | 'trabalho'
  | 'folga'
  | 'folga_semanal'
  | 'folga_banco_horas'
  | 'folga_feriado'
  | 'folga_compensatoria'
  | 'falta_injustificada'
  | 'falta_justificada'
  | 'afastado'
  | 'ferias'
  | 'feriado_nao_trabalhado'

export interface PontoLancamentoDiario {
  id: string
  folha_id: string
  data: string
  dia_semana: string
  dia_ordem: number
  tipo_dia?: TipoDiaPonto
  tipo_atestado?: string
  atestado_dias?: number
  atestado_referencia?: string
  horas_justificadas_minutos?: number
  horas_compensar_minutos?: number
  eh_feriado?: boolean
  nome_feriado?: string
  eh_folga?: boolean
  entrada?: string
  intervalo1_saida?: string
  intervalo1_retorno?: string
  intervalo2_saida?: string
  intervalo2_retorno?: string
  saida?: string
  horas_trabalhadas_minutos?: number
  jornada_prevista_minutos?: number
  credito_minutos?: number
  debito_minutos?: number
  saldo_dia_minutos?: number
  banco_tipo?: 'normal' | 'feriado'
  inconsistencias?: PontoInconsistencia[]
  justificativa?: string
  preenchido_em?: string
  /** FASE 2c: destino do feriado trabalhado (escolha do usuário; motor muda na parte 2). */
  feriado_opcao?: FeriadoOpcaoPonto | '' | null
  correcao_solicitada?: boolean
  correcao_obs?: string
  reaberto_ate?: string
  reaberto_por_id?: string
  created?: string
  updated?: string
  expand?: { [campo: string]: any }
}

export interface ColaboradorMovimentacao {
  id: string
  colaborador_id: string
  tipo: TipoColaboradorMovimentacao | string
  data_vigencia: string
  cnpj_anterior_id?: string
  cnpj_novo_id?: string
  loja_registro_anterior_id?: string
  loja_registro_nova_id?: string
  loja_atuante_anterior_id?: string
  loja_atuante_nova_id?: string
  cargo_anterior_id?: string
  cargo_novo_id?: string
  salario_anterior?: number
  salario_novo?: number
  jornada_anterior?: string
  jornada_nova?: string
  motivo?: string
  observacoes?: string
  documento_id?: string
  responsavel_id?: string
  excluido_em?: string
  created?: string
  updated?: string
  expand?: {
    colaborador_id?: Colaborador
    cnpj_anterior_id?: Empresa
    cnpj_novo_id?: Empresa
    loja_registro_anterior_id?: Loja
    loja_registro_nova_id?: Loja
    loja_atuante_anterior_id?: Loja
    loja_atuante_nova_id?: Loja
    cargo_anterior_id?: Cargo
    cargo_novo_id?: Cargo
    documento_id?: DocumentoColaborador
    responsavel_id?: {
      id?: string
      name?: string
      email?: string
    }
  }
}

// ==========================================
// POLÍTICA SALARIAL — CAMADA 1 (CONFIGURAÇÃO)
// ==========================================

export type TipoCalculoBeneficio =
  | 'fixo_mensal'
  | 'percentual_faturamento'
  | 'por_dia_trabalhado'
  | 'por_loja_gerenciada'

export type IncidenciaBeneficio = 'por_dentro' | 'por_fora'

export interface BeneficioTipo {
  id: string
  codigo: string
  nome: string
  tipo_calculo: TipoCalculoBeneficio
  incidencia: IncidenciaBeneficio
  descricao?: string
  ativo: boolean
  created?: string
  updated?: string
}

export interface Sindicato {
  id: string
  nome: string
  cnpj?: string
  segmento?: string
  cidade_base?: string
  data_base?: string
  vigencia_inicio?: string
  vigencia_fim?: string
  piso_salarial_6h?: number
  piso_salarial_8h?: number
  cesta_basica_valor?: number
  cesta_basica_regras?: string
  vr_diario_obrigatorio?: boolean
  vr_valor_diario?: number
  vr_diferenciado_dom_fer?: boolean
  vr_valor_dom_fer?: number
  clausulas_adicionais?: string
  ativo: boolean
  created?: string
  updated?: string
}

export type PerfilPoliticaChave =
  | 'funcionario'
  | 'gerente'
  | 'confeiteira'
  | 'supervisor_1'
  | 'supervisor_2'
  | 'area_financeiro'
  | 'area_comercial'
  | 'area_marketing'
  | 'area_logistica_manutencao'
  | 'area_compras_ti'
  | 'area_aux_escritorio'

export type TipoValorBonus = 'valor_fixo' | 'percentual'

export interface MetaSequencialConfig {
  numero: number // 1 a 7
  nome: string // ex: "PE", "Meta 1", "Meta 2", "Meta 3", "Meta Premium", "Meta 6", "Meta 7"
  tipo: TipoValorBonus // 'valor_fixo' (R$) ou 'percentual' (%)
  valor: number
  regra?: string
}

export interface PoliticaLojaPerfil {
  id: string
  loja_id: string
  perfil_chave: PerfilPoliticaChave
  perfil_nome: string
  sindicato_id?: string
  // Parte Fixa Obrigatória (Holerite)
  piso_6h?: number
  piso_8h?: number
  percentual_cargo_confianca?: number // padrão 40% sobre o piso
  vt_ativo?: boolean
  vt_regra?: string
  vt_desconto_percentual?: number // padrão legal 6%
  referencia_inss?: string
  referencia_fgts?: string
  referencia_dsr?: string
  referencia_salario_familia?: string
  // Parte de Bonificações e Metas (R$ ou %)
  bonus_pe_tipo?: TipoValorBonus // 'valor_fixo' ou 'percentual'
  bonus_pe_fixo?: number // lojas 04, 09, 10 = R$ 100,00 fixo ou valor definido
  bonus_pe_regra?: string
  metas_sequenciais?: MetaSequencialConfig[]
  meta_1_nome?: string
  meta_1_tipo?: TipoValorBonus
  meta_1_valor?: number
  meta_1_regra?: string
  meta_2_nome?: string
  meta_2_tipo?: TipoValorBonus
  meta_2_valor?: number
  meta_2_regra?: string
  meta_3_nome?: string
  meta_3_tipo?: TipoValorBonus
  meta_3_valor?: number
  meta_3_regra?: string
  meta_4_nome?: string
  meta_4_tipo?: TipoValorBonus
  meta_4_valor?: number
  meta_4_regra?: string
  meta_5_nome?: string
  meta_5_tipo?: TipoValorBonus
  meta_5_valor?: number
  meta_5_regra?: string
  meta_6_nome?: string
  meta_6_tipo?: TipoValorBonus
  meta_6_valor?: number
  meta_6_regra?: string
  meta_7_nome?: string
  meta_7_tipo?: TipoValorBonus
  meta_7_valor?: number
  meta_7_regra?: string
  vigencia_inicio?: string
  vigencia_fim?: string // Legado / retrocompatibilidade
  ultima_alteracao_data?: string
  ultima_alteracao_usuario_id?: string
  ultima_alteracao_resumo?: string
  ultima_alteracao_secao?: string
  observacoes_negociar?: string
  itens_negociar?: Record<string, any>
  ativo: boolean
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
    sindicato_id?: Sindicato
    ultima_alteracao_usuario_id?: {
      id?: string
      name?: string
      email?: string
    }
  }
}

export interface PoliticaBeneficioPadrao {
  id: string
  politica_id: string
  beneficio_tipo_id: string
  tipo_valor?: 'moeda' | 'percentual'
  valor_padrao?: number
  percentual_padrao?: number
  regra_customizada?: string
  a_negociar?: boolean
  valor_negociado?: string
  ativo: boolean
  created?: string
  updated?: string
  expand?: {
    politica_id?: PoliticaLojaPerfil
    beneficio_tipo_id?: BeneficioTipo
  }
}

// ==========================================
// RESUMO PARA CONTABILIDADE (/rh/resumo-contabilidade)
// ==========================================

export type StatusResumoContabilidade = 'Aberto' | 'Fechado'

export interface ItemResumoContabilidade {
  colaborador_id: string
  colaborador_nome: string
  cpf?: string
  cargo_id?: string
  cargo_nome?: string
  loja_registro_id?: string
  loja_registro_nome?: string
  loja_atuante_id?: string
  loja_atuante_nome?: string
  salario_base?: number
  dias_atestado: number
  dias_falta: number
  horas_extras_60_minutos: number
  horas_extras_100_minutos: number
  ferias_inicio?: string
  ferias_fim?: string
  feriados_no_mes: number
  vr_valor: number
  auxilio_combustivel_valor: number
  vt_valor: number
  vt_percentual_desconto: number
  vt_liquido: number
  observacoes?: string
}

export interface RhResumoContabilidade {
  id: string
  loja_id: string
  competencia_ano: number
  competencia_mes: number
  status: StatusResumoContabilidade
  fechado_por_id?: string
  fechado_em?: string
  itens?: ItemResumoContabilidade[]
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
    fechado_por_id?: {
      id?: string
      name?: string
      email?: string
    }
  }
}

// ==========================================
// MÓDULO FINANCEIRO - METAS MENSAIS E DIÁRIAS
// ==========================================

export type CodigoModeloOperacao = 'cacau_pingo' | 'under_down' | 'havaianas'

export interface MetaModeloOperacao {
  id: string
  codigo: CodigoModeloOperacao | string
  nome: string
  descricao?: string
  indicadores?: string[]
  ativo?: boolean
  created?: string
  updated?: string
}

export interface MetaLojaConfig {
  id: string
  loja_id: string
  modelo_id: string
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
    modelo_id?: MetaModeloOperacao
  }
}

export interface MetaMensal {
  id: string
  loja_id: string
  ano: number
  mes: number // 1 a 12
  competencia: string // 'YYYY-MM'

  // Planejamento
  meta_1?: number
  meta_2?: number
  meta_3?: number
  meta_mec?: number
  meta_cacau?: number
  meta_tickets?: number
  meta_tm?: number
  meta_volume?: number
  meta_pm?: number
  meta_pa?: number

  // Realizados
  realizado_faturamento?: number
  realizado_tickets?: number
  realizado_tm?: number
  realizado_desconto_valor?: number
  realizado_desconto_percentual?: number
  realizado_volume?: number
  realizado_pm?: number
  realizado_pa?: number

  origem_dados?: 'manual' | 'importacao' | 'fechamentos' | string
  observacoes?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export interface MetaDistribuicaoDiaria {
  id: string
  loja_id: string
  data: string // YYYY-MM-DD
  competencia: string // YYYY-MM
  dia_mes: number
  dia_semana?: string
  peso_dia?: number

  meta_faturamento_dia?: number
  meta_mec_dia?: number
  meta_cacau_dia?: number
  meta_pe_dia?: number
  meta_1_dia?: number
  meta_2_dia?: number
  meta_3_dia?: number
  meta_tm_dia?: number
  meta_tickets_dia?: number

  realizado_faturamento_dia?: number
  realizado_tickets_dia?: number
  realizado_tm_dia?: number

  origem_realizado?: 'auditado' | 'bruto' | 'manual'
  auditado?: boolean

  observacao?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

// ==========================================
// MÓDULO: COMPRAS / LOGÍSTICA / MANUTENÇÃO
// ==========================================

export type PeriodicidadeManutencao =
  | 'Anual'
  | 'Semestral'
  | 'Trimestral'
  | 'Bimestral'
  | 'Mensal'
  | 'Quinzenal'
  | 'Semanal'
  | 'Livre'

export interface ExecucaoManutencaoHistorico {
  data_realizacao: string
  observacao?: string
  registrado_em?: string
  registrado_por_nome?: string
}

export interface ManutencaoPreventiva {
  id: string
  loja_id: string
  numero?: number
  atividade: string
  periodicidade: PeriodicidadeManutencao
  periodicidade_dias?: number
  data_base?: string
  data_realizacao?: string
  data_a_ser_feita?: string
  mes_conclusao?: string
  observacao?: string
  historico_execucoes?: ExecucaoManutencaoHistorico[]
  chave_dedup?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export type SituacaoManutencaoCorretiva = 'Pendente' | 'Resolvido'
export type PrioridadeManutencaoCorretiva = 'Alta' | 'Média' | 'Baixa'

export interface ManutencaoCorretiva {
  id: string
  loja_id: string
  data: string
  atividade_servico: string
  situacao: SituacaoManutencaoCorretiva
  prioridade: PrioridadeManutencaoCorretiva
  responsavel?: string
  local?: string
  semana_data?: string
  comprar?: string
  observacao?: string
  data_resolucao?: string
  resolvido_por_id?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
    resolvido_por_id?: {
      id: string
      name?: string
      email?: string
    }
  }
}

export type StatusCompraPedido = 'Pendente' | 'Aprovado' | 'Em cotação' | 'Entregue' | 'Cancelado'

export interface CompraPedido {
  id: string
  loja_id: string
  data: string
  descricao: string
  fornecedor?: string
  valor?: number
  status: StatusCompraPedido
  responsavel?: string
  observacao?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}

export type TipoLogisticaRemessa =
  | 'Transferência'
  | 'Entrega'
  | 'Devolução'
  | 'Suprimentos'
  | 'Outro'

export type StatusLogisticaRemessa = 'Planejado' | 'Em trânsito' | 'Entregue' | 'Cancelado'

export interface LogisticaRemessa {
  id: string
  loja_id: string
  data: string
  descricao: string
  tipo: TipoLogisticaRemessa
  status: StatusLogisticaRemessa
  origem?: string
  destino?: string
  responsavel?: string
  valor?: number
  observacao?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: Loja
  }
}
