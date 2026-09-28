import type { CodigoModeloOperacao } from '@/types'

/**
 * Definição de mapeamento determinístico de uma coluna da planilha para o campo do sistema
 */
export interface MapeamentoColunaFixa {
  /** Índice da coluna na planilha (0-based: A=0, B=1, C=2...) */
  colIndex: number
  /** Campo destino no modelo de MetaMensal */
  campo:
    | 'mes'
    | 'meta_1'
    | 'meta_2'
    | 'meta_3'
    | 'meta_mec'
    | 'meta_cacau'
    | 'meta_tickets'
    | 'meta_tm'
    | 'meta_volume'
    | 'meta_pm'
    | 'meta_pa'
    | 'realizado_faturamento'
    | 'realizado_tickets'
    | 'realizado_tm'
    | 'realizado_desconto_valor'
    | 'realizado_desconto_percentual'
    | 'realizado_volume'
    | 'realizado_pm'
    | 'realizado_pa'
  /** Se o valor é arredondado como inteiro ou decimal */
  tipo?: 'moeda' | 'inteiro' | 'decimal' | 'percentual'
}

/**
 * Definição de um bloco anual vertical dentro da aba
 */
export interface BlocoAnualFixo {
  ano: number
  /** Linha 0-based no Excel onde começam os meses (normalmente Janeiro) */
  linhaInicioMeses: number
  /** Linha 0-based no Excel onde terminam os meses (normalmente Dezembro) */
  linhaFimMeses: number
  /** Linha do cabeçalho de colunas deste bloco (se houver) */
  linhaCabecalho?: number
  /** Mapeamento fixo de colunas deste bloco anual */
  colunas: MapeamentoColunaFixa[]
}

/**
 * Definição determinística de uma aba da planilha de metas
 */
export interface MapaAbaLojaFixa {
  /** Nome exato ou variações aceitas da aba no arquivo 12.METAS */
  abaNomesAceitos: string[]
  /** Código único da loja no sistema (ex: "Loja 01", "Loja 03", etc.) */
  lojaCodigo: string
  /** Modelo de operação vinculado */
  modelo: CodigoModeloOperacao
  /** Lista ordenada de blocos anuais (2022 a 2026) */
  blocos: BlocoAnualFixo[]
}

/**
 * MAPAS PADRÃO DE COLUNAS POR MODELO DE LOJA
 *
 * 1. CACAU SHOW / PINGO DOCE:
 *    Col 0: Mês
 *    Col 1: Meta 1
 *    Col 2: Meta 2
 *    Col 3: Realizado Faturamento
 *    Col 5: Tickets
 *    Col 6: TM (Ticket Médio)
 *    (Col 4 é % vs ano anterior -> RIGIDAMENTE IGNORADA)
 */
export const COLUNAS_FIXAS_CACAU_PINGO: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 2, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 3, campo: 'realizado_faturamento', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_tickets', tipo: 'inteiro' },
  { colIndex: 6, campo: 'realizado_tm', tipo: 'moeda' },
]

/**
 * 2. UNDER DOWN (L03):
 *    Col 0: Mês
 *    Col 1: Meta 1
 *    Col 2: Meta 2
 *    Col 3: Meta 3
 *    Col 4: Faturamento Realizado
 *    Col 5: Tickets
 *    Col 6: TM
 *    Col 7: Desconto R$
 *    Col 8: Desconto %
 */
export const COLUNAS_FIXAS_UNDER_DOWN: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 2, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_3', tipo: 'moeda' },
  { colIndex: 4, campo: 'realizado_faturamento', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_tickets', tipo: 'inteiro' },
  { colIndex: 6, campo: 'realizado_tm', tipo: 'moeda' },
  { colIndex: 7, campo: 'realizado_desconto_valor', tipo: 'moeda' },
  { colIndex: 8, campo: 'realizado_desconto_percentual', tipo: 'percentual' },
]

/**
 * 3. HAVAIANAS (L04, L09, L10):
 *    Col 0: Mês
 *    Col 1: Meta 1
 *    Col 2: Meta 2
 *    Col 3: Meta 3
 *    Col 4: Realizado Faturamento
 *    Col 5: Tickets
 *    Col 6: TM
 *    Col 7: Volume (PIN / Peças)
 *    Col 8: PM (Preço Médio)
 *    Col 9: P/A (Peças por Atendimento)
 */
export const COLUNAS_FIXAS_HAVAIANAS: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 2, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_3', tipo: 'moeda' },
  { colIndex: 4, campo: 'realizado_faturamento', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_tickets', tipo: 'inteiro' },
  { colIndex: 6, campo: 'realizado_tm', tipo: 'moeda' },
  { colIndex: 7, campo: 'realizado_volume', tipo: 'inteiro' },
  { colIndex: 8, campo: 'realizado_pm', tipo: 'moeda' },
  { colIndex: 9, campo: 'realizado_pa', tipo: 'decimal' },
]

/**
 * Layout padrão das seções verticais (empilhadas) no arquivo 12.METAS:
 * Cada bloco ocupa 12 meses + linha de total + espaçamento entre blocos.
 * Bloco 2022: Jan..Dez
 * Bloco 2023: Jan..Dez
 * Bloco 2024: Jan..Dez
 * Bloco 2025: Jan..Dez
 * Bloco 2026: Jan..Dez
 */
export function gerarBlocosAnuaisPadrao(
  colunas: MapeamentoColunaFixa[],
  offsetInicial = 2,
  passoBloco = 15,
): BlocoAnualFixo[] {
  const anos = [2022, 2023, 2024, 2025, 2026]
  return anos.map((ano, idx) => {
    const inicio = offsetInicial + idx * passoBloco
    return {
      ano,
      linhaInicioMeses: inicio,
      linhaFimMeses: inicio + 11,
      linhaCabecalho: inicio > 0 ? inicio - 1 : undefined,
      colunas,
    }
  })
}

/**
 * MAPA DETERMINÍSTICO COMPLETO L01 A L12
 * Blindado por marca e código de loja para evitar contaminação cruzada (ex: L10 Havaianas x L11 Cacau)
 */
export const MAPA_FIXO_PLANILHA_METAS: MapaAbaLojaFixa[] = [
  // L01 - Cacau Show Taubaté Shopping
  {
    abaNomesAceitos: ['L01', 'L1', 'L01 - CACAU', 'L1 - CACAU', 'LOJA 01', 'LOJA 1'],
    lojaCodigo: 'Loja 01',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L02 - Cacau Show Pinda Centro
  {
    abaNomesAceitos: ['L02', 'L2', 'L02 - CACAU', 'L2 - CACAU', 'LOJA 02', 'LOJA 2'],
    lojaCodigo: 'Loja 02',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L03 - Under Down (Multimarcas)
  {
    abaNomesAceitos: [
      'L03',
      'L3',
      'L03 - UNDER DOWN',
      'L3 - UNDER DOWN',
      'L3 UNDER DOWN',
      'LOJA 03',
      'LOJA 3',
      'UNDER DOWN',
    ],
    lojaCodigo: 'Loja 03',
    modelo: 'under_down',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_UNDER_DOWN),
  },

  // L04 - Havaianas Taubaté Shopping
  {
    abaNomesAceitos: [
      'L04',
      'L4',
      'L04 - HAVAIANAS',
      'L4 - HAVAIANAS',
      'L4 HAVAIANAS',
      'LOJA 04',
      'LOJA 4',
      'HAVAIANAS TAUBATE SHOPPING',
    ],
    lojaCodigo: 'Loja 04',
    modelo: 'havaianas',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L05 - Cacau Show Pinda Shopping
  {
    abaNomesAceitos: ['L05', 'L5', 'L05 - CACAU', 'L5 - CACAU', 'LOJA 05', 'LOJA 5'],
    lojaCodigo: 'Loja 05',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L06 - Pingo Doce Doceria
  {
    abaNomesAceitos: [
      'L06',
      'L6',
      'L06 - PINGO DOCE',
      'L6 - PINGO DOCE',
      'PINGO DOCE',
      'LOJA 06',
      'LOJA 6',
    ],
    lojaCodigo: 'Loja 06',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L07 - Cacau Show Dutra
  {
    abaNomesAceitos: ['L07', 'L7', 'L07 - CACAU', 'L7 - CACAU', 'LOJA 07', 'LOJA 7'],
    lojaCodigo: 'Loja 07',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L08 - Cacau Show Taubaté Centro
  {
    abaNomesAceitos: ['L08', 'L8', 'L08 - CACAU', 'L8 - CACAU', 'LOJA 08', 'LOJA 8'],
    lojaCodigo: 'Loja 08',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L09 - Havaianas Pinda Shopping
  {
    abaNomesAceitos: [
      'L09',
      'L9',
      'L09 - HAVAIANAS',
      'L9 - HAVAIANAS',
      'L9 HAVAIANAS',
      'LOJA 09',
      'LOJA 9',
    ],
    lojaCodigo: 'Loja 09',
    modelo: 'havaianas',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L10 - Havaianas Vale Sul Shopping (RIGIDAMENTE HAVAIANAS - NUNCA CACAU SHOW)
  {
    abaNomesAceitos: [
      'L10',
      'L10 - HAVAIANAS',
      'L10 HAVAIANAS',
      'L10 - VALE SUL',
      'LOJA 10',
      'HAVAIANAS VALE SUL',
    ],
    lojaCodigo: 'Loja 10',
    modelo: 'havaianas',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L11 - Cacau Show Vale Sul (RIGIDAMENTE CACAU SHOW - NUNCA HAVAIANAS)
  {
    abaNomesAceitos: [
      'L11',
      'L11 - CACAU',
      'L11 CACAU',
      'L11 - CACAU SHOW',
      'LOJA 11',
      'CACAU SHOW VALE SUL',
      'CACAU VALE SUL',
    ],
    lojaCodigo: 'Loja 11',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L12 - Cacau Show Jacareí Shopping
  {
    abaNomesAceitos: [
      'L12',
      'L12 - CACAU',
      'L12 CACAU',
      'L12 - CACAU SHOW',
      'LOJA 12',
      'CACAU JACAREI',
    ],
    lojaCodigo: 'Loja 12',
    modelo: 'cacau_pingo',
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },
]

/**
 * Localiza a configuração de mapa fixo correspondente ao nome da aba do Excel
 */
export function buscarMapaFixoPorAba(nomeAba: string): MapaAbaLojaFixa | undefined {
  if (!nomeAba) return undefined
  const limpo = nomeAba.trim().toUpperCase()

  // Match direto por lista de nomes aceitos
  for (const mapa of MAPA_FIXO_PLANILHA_METAS) {
    if (mapa.abaNomesAceitos.some((a) => a.toUpperCase() === limpo)) {
      return mapa
    }
  }

  // Match por regex para extrair L1..L12 ou L01..L12
  const match = limpo.match(/^L0*([1-9]|1[0-2])(?:\b|_|-|\s|$)/i)
  if (match) {
    const num = parseInt(match[1], 10)
    // Atenção especial para Loja 10 (Havaianas) e Loja 11 (Cacau Show / Pingo Doce)
    const codFormatado = `Loja ${num < 10 ? '0' + num : num}`
    return MAPA_FIXO_PLANILHA_METAS.find((m) => m.lojaCodigo === codFormatado)
  }

  return undefined
}
