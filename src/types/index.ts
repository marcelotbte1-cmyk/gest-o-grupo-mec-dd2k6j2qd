export type PerfilUsuario =
  | 'Funcionário'
  | 'Gerente'
  | 'Auxiliar financeiro'
  | 'Financeiro'
  | 'Administrador'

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
  modulo_fornecedor?: boolean
  modulo_telemetria?: boolean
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
  expand?: {
    loja_id?: Loja
  }
}

export interface PDV {
  id: string
  loja_id: string
  codigo: string
  fornecedor: 'Software Show' | 'Gestão Click' | 'CIGAM' | 'Datacaixa'
  fundo_fixo?: number
  ativo?: boolean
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
