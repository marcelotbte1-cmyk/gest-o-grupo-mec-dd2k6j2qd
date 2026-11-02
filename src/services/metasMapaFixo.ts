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
    | 'ano'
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
 * Definição de um bloco anual dentro da aba (pode ser empilhado verticalmente ou em tabela contínua)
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
 * Configuração de tabela contínua onde cada linha possui sua própria coluna de Mês e coluna de Ano (ex: Set/26, Ago/26...)
 */
export interface LayoutTabelaContinuaFixa {
  linhaCabecalho: number
  linhaInicioDados: number
  linhaFimDados: number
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
  /** Lista ordenada de blocos anuais (2022 a 2026) se formato em blocos anuais empilhados */
  blocos?: BlocoAnualFixo[]
  /** Configuração se a aba estiver em formato de tabela contínua de linhas com coluna de ano */
  tabelaContinua?: LayoutTabelaContinuaFixa
}

// =========================================================================================
// DEFINIÇÃO DAS COLUNAS POR MODELO REAL EXTRAÍDAS DO DUMP DE "12.METAS (5).xlsx"
// =========================================================================================

/**
 * 1. MODELO CACAU SHOW / PINGO DOCE - Formato Tabela Contínua (L1, L2, L5, L6, L7, L8, L11, L12)
 * Cabeçalho real: ['Mês', 'Ano', 'M1', 'M2', 'Fat Liq', '%ano', 'Qtde de Ticket', '% Qtde Ticket', 'TM', '% TM']
 * Col 0: Mês (Jan, Fev, Mar...)
 * Col 1: Ano (22, 23, 24, 25, 26)
 * Col 2: Meta 1 (M1)
 * Col 3: Meta 2 (M2)
 * Col 4: Fat Liq (Realizado Faturamento)
 * Col 5: %ano (IGNORADA)
 * Col 6: Qtde de Ticket (Realizado Tickets)
 * Col 7: % Qtde Ticket (IGNORADA)
 * Col 8: TM (Realizado Ticket Médio)
 * Col 9: % TM (IGNORADA)
 */
export const COLUNAS_TABELA_CONTINUA_CACAU: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'ano' },
  { colIndex: 2, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 4, campo: 'realizado_faturamento', tipo: 'moeda' },
  { colIndex: 6, campo: 'realizado_tickets', tipo: 'inteiro' },
  { colIndex: 8, campo: 'realizado_tm', tipo: 'moeda' },
]

/**
 * 2. MODELO CACAU SHOW / PINGO DOCE - Formato Blocos Anuais Empilhados
 * Usado quando a aba organiza 1 bloco por ano com cabeçalho ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', ...]
 * Col 0: Mês
 * Col 1: Meta 1
 * Col 2: Meta 2
 * Col 3: Realizado Faturamento
 * Col 5: Tickets
 * Col 6: TM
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
 * 3. MODELO UNDER DOWN (L03) - Formato Tabela Contínua
 * Acrescenta Meta 3, Desconto R$ e % Desconto
 * Cabeçalho real: ['Mês', 'Ano', 'M1', 'M2', 'M3', 'Fat Liq', 'Qtde Ticket', 'TM', 'Desconto R$', '% Desconto']
 */
/**
 * 3. MODELO UNDER DOWN (L03) - Formato Tabela Contínua
 * Cabeçalho real verificado na planilha 12.METAS:
 * ['Mês', 'Ano', 'M1', 'M2', 'M3', 'Faturamento Liquido', '%AA/AT', 'Tíquetes', '%26/25', 'TM', '%26/25', 'Desc', '% Desc']
 * Col 0: Mês
 * Col 1: Ano
 * Col 2: Meta 1 (M1)
 * Col 3: Meta 2 (M2)
 * Col 4: Meta 3 (M3)
 * Col 5: Faturamento Liquido (Realizado Faturamento)
 * Col 6: %AA/AT (IGNORADA)
 * Col 7: Tíquetes (Realizado Tickets)
 * Col 8: %26/25 (IGNORADA)
 * Col 9: TM (Realizado TM)
 * Col 10: %26/25 (IGNORADA)
 * Col 11: Desc (Realizado Desconto Valor R$)
 * Col 12: % Desc (Realizado Desconto Percentual)
 */
export const COLUNAS_TABELA_CONTINUA_UNDER_DOWN: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'ano' },
  { colIndex: 2, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 4, campo: 'meta_3', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_faturamento', tipo: 'moeda' },
  // colIndex 6: %AA/AT (IGNORADA - nunca gravar no lugar de tickets)
  { colIndex: 7, campo: 'realizado_tickets', tipo: 'inteiro' },
  // colIndex 8: % ating/ano (IGNORADA - nunca gravar no lugar de TM)
  { colIndex: 9, campo: 'realizado_tm', tipo: 'moeda' },
  // colIndex 10: % ating/ano (IGNORADA - nunca gravar no lugar de descontos)
  { colIndex: 11, campo: 'realizado_desconto_valor', tipo: 'moeda' },
  { colIndex: 12, campo: 'realizado_desconto_percentual', tipo: 'percentual' },
]

/**
 * 4. MODELO UNDER DOWN (L03) - Formato Blocos Anuais Empilhados (legado/alternativo)
 * Col 0: Mês
 * Col 1: Meta 1
 * Col 2: Meta 2
 * Col 3: Meta 3
 * Col 4: Faturamento Realizado
 * Col 5: Tickets
 * Col 6: TM
 * Col 7: Desconto R$
 * Col 8: Desconto %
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
 * 5. MODELO HAVAIANAS (L04, L09, L10) - Formato Tabela Contínua
 * Cabeçalho real verificado na planilha 12.METAS:
 * ['Mês', 'Ano', 'M1', 'M2', 'M3', 'Fat Liq', '2025/2024%', 'Volume com pin', '2025/2024%', 'Qtde Tickets', '2025/2024%', 'PM', '2025/2024%', 'Ticket médio', '2025/2024%', 'P/A', '2025/2024%']
 * Col 0: Mês
 * Col 1: Ano
 * Col 2: Meta 1 (M1)
 * Col 3: Meta 2 (M2)
 * Col 4: Meta 3 (M3)
 * Col 5: Fat Liq (Realizado Faturamento)
 * Col 6: %ano (IGNORADA)
 * Col 7: Volume com pin (Realizado Volume)
 * Col 8: %ano (IGNORADA)
 * Col 9: Qtde Tickets (Realizado Tickets)
 * Col 10: %ano (IGNORADA)
 * Col 11: PM (Realizado PM)
 * Col 12: %ano (IGNORADA)
 * Col 13: Ticket médio (Realizado TM)
 * Col 14: %ano (IGNORADA)
 * Col 15: P/A (Realizado P/A)
 * Col 16: %ano (IGNORADA)
 */
export const COLUNAS_TABELA_CONTINUA_HAVAIANAS: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'ano' },
  { colIndex: 2, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 4, campo: 'meta_3', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_faturamento', tipo: 'moeda' },
  // colIndex 6: 2025/2024% (IGNORADA)
  { colIndex: 7, campo: 'realizado_volume', tipo: 'inteiro' }, // Volume com pin
  // colIndex 8: 2025/2024% (IGNORADA)
  { colIndex: 9, campo: 'realizado_tickets', tipo: 'inteiro' },
  // colIndex 10: 2025/2024% (IGNORADA)
  { colIndex: 11, campo: 'realizado_pm', tipo: 'moeda' },
  // colIndex 12: 2025/2024% (IGNORADA)
  { colIndex: 13, campo: 'realizado_tm', tipo: 'moeda' }, // Ticket médio
  // colIndex 14: 2025/2024% (IGNORADA)
  { colIndex: 15, campo: 'realizado_pa', tipo: 'decimal' },
  // colIndex 16: 2025/2024% (IGNORADA)
]

/**
 * 6. MODELO HAVAIANAS (L04, L09, L10) - Formato Blocos Anuais Empilhados (legado/alternativo)
 * Col 0: Mês
 * Col 1: Meta 1
 * Col 2: Meta 2
 * Col 3: Meta 3
 * Col 4: Realizado Faturamento
 * Col 5: Volume (PIN)
 * Col 6: Tickets
 * Col 7: PM
 * Col 8: TM
 * Col 9: P/A
 */
export const COLUNAS_FIXAS_HAVAIANAS: MapeamentoColunaFixa[] = [
  { colIndex: 0, campo: 'mes' },
  { colIndex: 1, campo: 'meta_1', tipo: 'moeda' },
  { colIndex: 2, campo: 'meta_2', tipo: 'moeda' },
  { colIndex: 3, campo: 'meta_3', tipo: 'moeda' },
  { colIndex: 4, campo: 'realizado_faturamento', tipo: 'moeda' },
  { colIndex: 5, campo: 'realizado_volume', tipo: 'inteiro' },
  { colIndex: 6, campo: 'realizado_tickets', tipo: 'inteiro' },
  { colIndex: 7, campo: 'realizado_pm', tipo: 'moeda' },
  { colIndex: 8, campo: 'realizado_tm', tipo: 'moeda' },
  { colIndex: 9, campo: 'realizado_pa', tipo: 'decimal' },
]

/**
 * Layout padrão das seções verticais (empilhadas) no arquivo 12.METAS:
 * Anos 2022, 2023, 2024, 2025, 2026.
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
 * Configurado tanto com suporte a tabela contínua (linha 1 com 57 linhas mensais)
 * quanto com blocos anuais empilhados (2022..2026).
 */
export const MAPA_FIXO_PLANILHA_METAS: MapaAbaLojaFixa[] = [
  // L01 - Cacau Show Taubaté Shopping
  {
    abaNomesAceitos: ['L01', 'L1', 'L01 - CACAU', 'L1 - CACAU', 'LOJA 01', 'LOJA 1'],
    lojaCodigo: 'Loja 01',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L02 - Cacau Show Pinda Centro
  {
    abaNomesAceitos: ['L02', 'L2', 'L02 - CACAU', 'L2 - CACAU', 'LOJA 02', 'LOJA 2'],
    lojaCodigo: 'Loja 02',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L03 - Under Down (Multimarcas Vestuário)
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 75,
      colunas: COLUNAS_TABELA_CONTINUA_UNDER_DOWN,
    },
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 75,
      colunas: COLUNAS_TABELA_CONTINUA_HAVAIANAS,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L05 - Cacau Show Pinda Shopping
  {
    abaNomesAceitos: ['L05', 'L5', 'L05 - CACAU', 'L5 - CACAU', 'LOJA 05', 'LOJA 5'],
    lojaCodigo: 'Loja 05',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L07 - Cacau Show Taubaté Centro II
  {
    abaNomesAceitos: ['L07', 'L7', 'L07 - CACAU', 'L7 - CACAU', 'LOJA 07', 'LOJA 7'],
    lojaCodigo: 'Loja 07',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L08 - Cacau Show Santa Teresinha
  {
    abaNomesAceitos: ['L08', 'L8', 'L08 - CACAU', 'L8 - CACAU', 'LOJA 08', 'LOJA 8'],
    lojaCodigo: 'Loja 08',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L09 - Havaianas Taubaté Centro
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 75,
      colunas: COLUNAS_TABELA_CONTINUA_HAVAIANAS,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L10 - Havaianas Shopping Pátio Pinda / Vale Sul (RIGIDAMENTE HAVAIANAS - NUNCA CACAU SHOW)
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 75,
      colunas: COLUNAS_TABELA_CONTINUA_HAVAIANAS,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_HAVAIANAS),
  },

  // L11 - Pingo Doce Taubaté Centro (RIGIDAMENTE DOCERIA/CACAU - NUNCA HAVAIANAS)
  {
    abaNomesAceitos: [
      'L11',
      'L11 - PINGO DOCE',
      'L11 PINGO DOCE',
      'L11 - CACAU',
      'L11 CACAU',
      'LOJA 11',
      'PINGO DOCE TAUBATE CENTRO',
    ],
    lojaCodigo: 'Loja 11',
    modelo: 'cacau_pingo',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // L12 - Cacau Show Jacareí Shopping / Futura Expansão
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
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 70,
      colunas: COLUNAS_TABELA_CONTINUA_CACAU,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_CACAU_PINGO),
  },

  // CANAIS - Linha de Vendas Corporativas Cacau Show (modelo Under Down: M1/M2/M3)
  {
    abaNomesAceitos: [
      'CANAIS',
      'CANAL',
      'CANAIS CACAU',
      'VENDAS CORPORATIVAS',
      'CORPORATIVO',
      'CORPORATIVO CACAU',
    ],
    lojaCodigo: 'CANAIS',
    modelo: 'under_down',
    tabelaContinua: {
      linhaCabecalho: 0,
      linhaInicioDados: 1,
      linhaFimDados: 75,
      colunas: COLUNAS_TABELA_CONTINUA_UNDER_DOWN,
    },
    blocos: gerarBlocosAnuaisPadrao(COLUNAS_FIXAS_UNDER_DOWN),
  },
]

/**
 * Localiza a configuração de mapa fixo correspondente ao nome da aba do Excel
 * Blindagem rigorosa: L10 é Havaianas, L11 é Pingo Doce / Cacau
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
    const codFormatado = `Loja ${num < 10 ? '0' + num : num}`
    return MAPA_FIXO_PLANILHA_METAS.find((m) => m.lojaCodigo === codFormatado)
  }

  // Reconhecimento de CANAIS por substring
  if (limpo.includes('CANAIS') || limpo.includes('CORPORATIV')) {
    return MAPA_FIXO_PLANILHA_METAS.find((m) => m.lojaCodigo === 'CANAIS')
  }

  return undefined
}
