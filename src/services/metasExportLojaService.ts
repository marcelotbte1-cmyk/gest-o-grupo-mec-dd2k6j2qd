import * as XLSX from 'xlsx'
import type { Loja, MetaDistribuicaoDiaria } from '@/types'
import { listarDistribuicaoDiaria } from '@/services/metas'
import { dispararDownloadZip, type ZipFileInput } from '@/lib/zipWriter'

export interface OpcoesExportacaoLojaXlsx {
  modeloCodigo?: string
  ehCacauShow?: boolean
  ehPingoDoce?: boolean
  ehUnderDown?: boolean
  ehHavaianas?: boolean
}

export interface DadosExportacaoLojaXlsx {
  loja: Loja
  competencia: string // YYYY-MM
  distribuicao?: MetaDistribuicaoDiaria[]
  opcoes?: OpcoesExportacaoLojaXlsx
}

export interface ColunaMetaConfig {
  id: string
  header: string
  getValor: (item: Partial<MetaDistribuicaoDiaria>) => number
}

export interface LinhaXlsxDistribuicao {
  dia: string
  diaSemana: string
  pesoDia: number
  meta: number
  metaMec?: number
  metaCacau?: number
  metaPe?: number
  meta1?: number
  meta2?: number
  meta3?: number
  realizado: number
  diferenca: number
  atingimento: number
  metaTm: number
  realizadoTm: number
  metaTickets: number
  realizadoTickets: number
  observacao: string
  registroOriginal?: MetaDistribuicaoDiaria
}

const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

/**
 * Normaliza o nome ou código da loja para compor o nome do arquivo,
 * removendo acentos, espaços e caracteres especiais.
 * Exemplo: "LOJA 01" -> "LOJA-01", "Cacau Show Centro I" -> "Cacau-Show-Centro-I"
 */
export function sanitizarNomeLojaArquivo(nomeOuCodigo: string): string {
  if (!nomeOuCodigo) return 'Loja'
  return nomeOuCodigo
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_-]/g, '')
}

/**
 * Gera o nome padrão do arquivo XLSX:
 * 'Metas-Diarias-<loja>-<competência>.xlsx'
 */
export function gerarNomeArquivoXlsxLoja(loja: Loja, competencia: string): string {
  const identificador = (loja.codigo || loja.nome || 'Loja').trim()
  const slug = sanitizarNomeLojaArquivo(identificador)
  return `Metas-Diarias-${slug}-${competencia}.xlsx`
}

/**
 * Formata valor em moeda BRL (R$ 1.234,56).
 */
export function formatarMoedaPtBr(val: number): string {
  if (val === undefined || val === null || isNaN(val)) {
    return 'R$ 0,00'
  }
  return val.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/**
 * Formata porcentagem pt-BR (ex.: 100,0% ou -5,2%).
 */
export function formatarPorcentagemPtBr(val: number): string {
  if (val === undefined || val === null || isNaN(val) || !isFinite(val)) {
    return '0,0%'
  }
  return `${val.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`
}

/**
 * Formata número inteiro pt-BR (ex.: 1.250).
 */
export function formatarNumeroInteiro(val: number): string {
  if (val === undefined || val === null || isNaN(val)) {
    return '0'
  }
  return Math.round(val).toLocaleString('pt-BR')
}

/**
 * Identifica o perfil de operação da loja para exportação
 */
export function identificarPerfilLoja(
  loja?: Loja | null,
  opcoes?: OpcoesExportacaoLojaXlsx,
): {
  ehCacauShow: boolean
  ehPingoDoce: boolean
  ehUnderDown: boolean
  ehHavaianas: boolean
} {
  const codLojaLimpo = (loja?.codigo || '').toUpperCase()
  const nomeLojaLimpo = (loja?.nome || '').toUpperCase()
  const segmentoLojaLimpo = (loja?.segmento || '').toUpperCase()
  const modeloCodigo = (opcoes?.modeloCodigo || '').toLowerCase()

  const ehPingoDoce =
    opcoes?.ehPingoDoce ??
    (['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => codLojaLimpo.includes(c)) ||
      nomeLojaLimpo.includes('PINGO DOCE') ||
      segmentoLojaLimpo.includes('PINGO DOCE'))

  const ehUnderDown =
    opcoes?.ehUnderDown ??
    (['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => codLojaLimpo.includes(c)) ||
      nomeLojaLimpo.includes('UNDER DOWN') ||
      segmentoLojaLimpo.includes('UNDER DOWN') ||
      codLojaLimpo.includes('CANAIS') ||
      nomeLojaLimpo.includes('CANAIS') ||
      modeloCodigo === 'under_down')

  const ehHavaianas =
    opcoes?.ehHavaianas ??
    (['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => codLojaLimpo.includes(c),
    ) ||
      nomeLojaLimpo.includes('HAVAIANAS') ||
      segmentoLojaLimpo.includes('HAVAIANAS') ||
      modeloCodigo === 'havaianas')

  const ehCacauShow = opcoes?.ehCacauShow ?? (!ehPingoDoce && !ehUnderDown && !ehHavaianas)

  return { ehCacauShow, ehPingoDoce, ehUnderDown, ehHavaianas }
}

/**
 * Determina dinamicamente as colunas de meta que a loja exibe no acompanhamento diário.
 * Regras:
 * (a) se a loja tem Meta MeC e Meta Cacau, as colunas aparecem como 'Meta MeC' e 'Meta Cacau';
 * (b) se a loja tem Meta 1 e Meta 2, aparecem como 'Meta 1' e 'Meta 2';
 * (c) se a loja usa M1, M2 e M3, aparecem como 'M1', 'M2' e 'M3';
 * (d) se a grade da loja só exibe uma meta (ex.: Meta Cacau zerada/não usada), o XLSX só traz essa coluna — sem colunas zeradas.
 */
export function resolverColunasMetasLoja(
  loja?: Loja | null,
  distribuicao: MetaDistribuicaoDiaria[] = [],
  opcoes?: OpcoesExportacaoLojaXlsx,
): ColunaMetaConfig[] {
  const { ehCacauShow, ehPingoDoce } = identificarPerfilLoja(loja, opcoes)

  let somaMec = 0
  let somaCacau = 0
  let somaMeta1 = 0
  let somaMeta2 = 0
  let somaPe = 0
  let somaM1 = 0
  let somaM2 = 0
  let somaM3 = 0

  for (const item of distribuicao) {
    if (ehCacauShow) {
      somaMec += item.meta_mec_dia || item.meta_1_dia || item.meta_faturamento_dia || 0
      somaCacau += item.meta_cacau_dia || item.meta_2_dia || 0
    } else if (ehPingoDoce) {
      somaMeta1 += item.meta_1_dia || item.meta_faturamento_dia || 0
      somaMeta2 += item.meta_2_dia || 0
    } else {
      somaPe += item.meta_pe_dia || (item.meta_mec_dia && !ehCacauShow ? item.meta_mec_dia : 0) || 0
      somaM1 += item.meta_1_dia || item.meta_faturamento_dia || 0
      somaM2 += item.meta_2_dia || 0
      somaM3 += item.meta_3_dia || 0
    }
  }

  const colunas: ColunaMetaConfig[] = []

  if (ehCacauShow) {
    const temMec = somaMec > 0
    const temCacau = somaCacau > 0

    if (temMec || (!temMec && !temCacau)) {
      colunas.push({
        id: 'meta_mec',
        header: 'Meta MeC',
        getValor: (item) => item.meta_mec_dia || item.meta_1_dia || item.meta_faturamento_dia || 0,
      })
    }
    if (temCacau) {
      colunas.push({
        id: 'meta_cacau',
        header: 'Meta Cacau',
        getValor: (item) => item.meta_cacau_dia || item.meta_2_dia || 0,
      })
    }
    return colunas
  }

  if (ehPingoDoce) {
    const temMeta1 = somaMeta1 > 0
    const temMeta2 = somaMeta2 > 0

    if (temMeta1 || (!temMeta1 && !temMeta2)) {
      colunas.push({
        id: 'meta_1',
        header: 'Meta 1',
        getValor: (item) => item.meta_1_dia || item.meta_faturamento_dia || 0,
      })
    }
    if (temMeta2) {
      colunas.push({
        id: 'meta_2',
        header: 'Meta 2',
        getValor: (item) => item.meta_2_dia || 0,
      })
    }
    return colunas
  }

  // Under Down / Havaianas (M1, M2, M3)
  if (somaPe > 0) {
    colunas.push({
      id: 'pe',
      header: 'PE',
      getValor: (item) => item.meta_pe_dia || item.meta_mec_dia || 0,
    })
  }

  const temM1 = somaM1 > 0
  const temM2 = somaM2 > 0
  const temM3 = somaM3 > 0

  if (temM1 || (!temM1 && !temM2 && !temM3)) {
    colunas.push({
      id: 'm1',
      header: 'M1',
      getValor: (item) => item.meta_1_dia || item.meta_faturamento_dia || 0,
    })
  }
  if (temM2) {
    colunas.push({
      id: 'm2',
      header: 'M2',
      getValor: (item) => item.meta_2_dia || 0,
    })
  }
  if (temM3) {
    colunas.push({
      id: 'm3',
      header: 'M3',
      getValor: (item) => item.meta_3_dia || 0,
    })
  }

  return colunas
}

/**
 * Determina o valor da meta de referência do dia de acordo com o segmento da loja,
 * exatamente no mesmo padrão de cálculo da aba Distribuição Diária em Metas.tsx.
 */
export function obterMetaDiaLoja(
  item: Partial<MetaDistribuicaoDiaria>,
  loja?: Loja | null,
  opcoes?: OpcoesExportacaoLojaXlsx,
): number {
  const { ehCacauShow, ehPingoDoce } = identificarPerfilLoja(loja, opcoes)

  if (ehCacauShow) {
    const metaDiaMec = item.meta_mec_dia || item.meta_1_dia || item.meta_faturamento_dia || 0
    const metaDiaCacau = item.meta_cacau_dia || item.meta_2_dia || 0
    return metaDiaMec > 0 ? metaDiaMec : metaDiaCacau
  } else if (ehPingoDoce) {
    const metaDia1 = item.meta_1_dia || item.meta_faturamento_dia || 0
    const metaDia2 = item.meta_2_dia || 0
    return metaDia1 > 0 ? metaDia1 : metaDia2
  } else {
    // Under Down ou Havaianas
    const metaDia1 = item.meta_1_dia || item.meta_faturamento_dia || 0
    const metaDiaPe = item.meta_pe_dia || item.meta_mec_dia || 0
    const metaDia2 = item.meta_2_dia || 0
    return metaDia1 > 0 ? metaDia1 : metaDiaPe > 0 ? metaDiaPe : metaDia2
  }
}

/**
 * Constrói a lista de linhas estruturadas de dias do mês da competência.
 * Caso os dados estejam vazios, gera todas as linhas do mês com valores zerados,
 * garantindo resiliência total sem quebrar.
 */
export function montarLinhasDistribuicao(
  competencia: string, // YYYY-MM
  distribuicao: MetaDistribuicaoDiaria[] = [],
  loja?: Loja | null,
  opcoes?: OpcoesExportacaoLojaXlsx,
): LinhaXlsxDistribuicao[] {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10) || new Date().getFullYear()
  const mes = parseInt(mesStr, 10) || 1

  // Número de dias no mês
  const ultimoDia = new Date(ano, mes, 0).getDate()

  // Mapear por dia do mês (1..31)
  const mapPorDia = new Map<number, MetaDistribuicaoDiaria>()
  for (const item of distribuicao) {
    let dia = item.dia_mes
    if (!dia && item.data) {
      const parteDia = item.data.substring(8, 10)
      dia = parseInt(parteDia, 10)
    }
    if (dia && dia >= 1 && dia <= 31) {
      mapPorDia.set(dia, item)
    }
  }

  const linhas: LinhaXlsxDistribuicao[] = []

  for (let dia = 1; dia <= ultimoDia; dia++) {
    const diaFormatado = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`
    const item = mapPorDia.get(dia)

    // Dia da semana calculado
    const dataObj = new Date(ano, mes - 1, dia)
    const diaSemanaCalculado = DIAS_SEMANA[dataObj.getDay()] || ''

    if (item) {
      const meta = obterMetaDiaLoja(item, loja, opcoes)
      const realizado = item.realizado_faturamento_dia || 0
      const diferenca = realizado - meta
      const atingimento = meta > 0 ? (realizado / meta) * 100 : 0

      linhas.push({
        dia: diaFormatado,
        diaSemana: item.dia_semana || diaSemanaCalculado,
        pesoDia: item.peso_dia || 0,
        meta,
        metaMec: item.meta_mec_dia || item.meta_1_dia || item.meta_faturamento_dia || 0,
        metaCacau: item.meta_cacau_dia || item.meta_2_dia || 0,
        metaPe: item.meta_pe_dia || item.meta_mec_dia || 0,
        meta1: item.meta_1_dia || item.meta_faturamento_dia || 0,
        meta2: item.meta_2_dia || 0,
        meta3: item.meta_3_dia || 0,
        realizado,
        diferenca,
        atingimento,
        metaTm: item.meta_tm_dia || 0,
        realizadoTm: item.realizado_tm_dia || 0,
        metaTickets: item.meta_tickets_dia || 0,
        realizadoTickets: item.realizado_tickets_dia || 0,
        observacao: item.observacao || '',
        registroOriginal: item,
      })
    } else {
      // Linha zerada caso não exista registro para o dia
      linhas.push({
        dia: diaFormatado,
        diaSemana: diaSemanaCalculado,
        pesoDia: 0,
        meta: 0,
        realizado: 0,
        diferenca: 0,
        atingimento: 0,
        metaTm: 0,
        realizadoTm: 0,
        metaTickets: 0,
        realizadoTickets: 0,
        observacao: '',
      })
    }
  }

  return linhas
}

/**
 * FUNÇÃO REUTILIZÁVEL: Gera o arquivo XLSX da distribuição diária de uma loja em memória,
 * com colunas de metas idênticas à grade da tela (Meta MeC / Meta Cacau, Meta 1 / Meta 2, M1 / M2 / M3)
 * e também as colunas de TM e Tickets de cada dia.
 */
export function gerarMetasLojaXlsxBytes(params: DadosExportacaoLojaXlsx): Uint8Array {
  const { loja, competencia, distribuicao = [], opcoes } = params
  const linhas = montarLinhasDistribuicao(competencia, distribuicao, loja, opcoes)

  // Resolve colunas dinâmicas de metas conforme a configuração da loja
  const colunasMetas = resolverColunasMetasLoja(loja, distribuicao, opcoes)

  // Totais do mês
  let totalMetaRef = 0
  let totalRealizado = 0
  let somaMetaTm = 0
  let somaRealizadoTm = 0
  let totalMetaTickets = 0
  let totalRealizadoTickets = 0
  let qtdDiasComMetaTm = 0
  let qtdDiasComTmReal = 0

  const totaisColunasMetas = new Map<string, number>()
  for (const c of colunasMetas) {
    totaisColunasMetas.set(c.id, 0)
  }

  for (const l of linhas) {
    totalMetaRef += l.meta
    totalRealizado += l.realizado

    // Soma cada coluna de meta ativa
    for (const c of colunasMetas) {
      const reg = l.registroOriginal || (l as unknown as MetaDistribuicaoDiaria)
      const val = c.getValor(reg)
      totaisColunasMetas.set(c.id, (totaisColunasMetas.get(c.id) || 0) + val)
    }

    if (l.metaTm > 0) {
      somaMetaTm += l.metaTm
      qtdDiasComMetaTm++
    }
    if (l.realizadoTm > 0) {
      somaRealizadoTm += l.realizadoTm
      qtdDiasComTmReal++
    }

    totalMetaTickets += l.metaTickets
    totalRealizadoTickets += l.realizadoTickets
  }

  const totalAtingimento = totalMetaRef > 0 ? (totalRealizado / totalMetaRef) * 100 : 0
  const nomeLoja = `${loja.codigo || ''} — ${loja.nome || ''}`.trim()

  // Cabeçalho das colunas idêntico à grade
  const cabecalhoColunas: string[] = [
    'Data',
    'Dia Semana',
    'Peso %',
    ...colunasMetas.map((c) => c.header),
    'Realizado Fat.',
    '% Ating.',
    'Meta TM',
    'TM Real.',
    'Meta Tickets',
    'Tickets Real.',
    'Observações',
  ]

  // Matriz de dados para o XLSX
  const matrizAoa: any[][] = [
    ['DISTRIBUIÇÃO DIÁRIA DE METAS'],
    ['Loja:', nomeLoja],
    ['Competência:', competencia],
    [], // linha em branco
    cabecalhoColunas,
  ]

  // Linhas diárias com valores numéricos reais ou vazios (null)
  for (const l of linhas) {
    const reg = l.registroOriginal || (l as unknown as MetaDistribuicaoDiaria)

    const valoresMetas = colunasMetas.map((c) => {
      const val = c.getValor(reg)
      return val > 0 ? val : null
    })

    matrizAoa.push([
      l.dia,
      l.diaSemana || '',
      l.pesoDia > 0 ? l.pesoDia / 100 : null,
      ...valoresMetas,
      l.realizado > 0 ? l.realizado : null,
      l.atingimento > 0 ? l.atingimento / 100 : null,
      l.metaTm > 0 ? l.metaTm : null,
      l.realizadoTm > 0 ? l.realizadoTm : null,
      l.metaTickets > 0 ? Math.round(l.metaTickets) : null,
      l.realizadoTickets > 0 ? Math.round(l.realizadoTickets) : null,
      l.observacao || '',
    ])
  }

  // Linha de total do mês
  const valoresTotaisMetas = colunasMetas.map((c) => {
    const soma = totaisColunasMetas.get(c.id) || 0
    return soma > 0 ? soma : null
  })

  const mediaMetaTm = qtdDiasComMetaTm > 0 ? somaMetaTm / qtdDiasComMetaTm : null
  const tmRealTotal =
    totalRealizadoTickets > 0 && totalRealizado > 0
      ? totalRealizado / totalRealizadoTickets
      : qtdDiasComTmReal > 0
        ? somaRealizadoTm / qtdDiasComTmReal
        : null

  matrizAoa.push([
    'TOTAL DO MÊS',
    '',
    null,
    ...valoresTotaisMetas,
    totalRealizado > 0 ? totalRealizado : null,
    totalAtingimento > 0 ? totalAtingimento / 100 : null,
    mediaMetaTm,
    tmRealTotal,
    totalMetaTickets > 0 ? Math.round(totalMetaTickets) : null,
    totalRealizadoTickets > 0 ? Math.round(totalRealizadoTickets) : null,
    '',
  ])

  const ws = XLSX.utils.aoa_to_sheet(matrizAoa)

  // Aplica formatos numéricos nativos do Excel (z) nas células numéricas:
  // - Formato monetário: 'R$ #,##0.00'
  // - Formato percentual: '0.0%' (valor decimal, ex.: 0.12 = 12.0%)
  // - Formato inteiro: '#,##0'
  const FORMATO_MOEDA = 'R$ #,##0.00'
  const FORMATO_PORCENTO = '0.0%'
  const FORMATO_INTEIRO = '#,##0'

  // Linha do cabeçalho é a linha 4 (0-based)
  // Dados começam na linha 5 até 5 + linhas.length - 1
  // Linha total é 5 + linhas.length
  const qtdColunasMetas = colunasMetas.length
  const colPeso = 2
  const colMetasInicio = 3
  const colRealizado = colMetasInicio + qtdColunasMetas
  const colAtingimento = colRealizado + 1
  const colMetaTm = colAtingimento + 1
  const colTmReal = colMetaTm + 1
  const colMetaTickets = colTmReal + 1
  const colTicketsReal = colMetaTickets + 1

  const linhaInicioDados = 5
  const linhaFimTotal = 5 + linhas.length

  for (let r = linhaInicioDados; r <= linhaFimTotal; r++) {
    // Coluna Peso %
    const celulaPeso = ws[XLSX.utils.encode_cell({ r, c: colPeso })]
    if (celulaPeso && typeof celulaPeso.v === 'number') {
      celulaPeso.z = FORMATO_PORCENTO
    }

    // Colunas de Metas
    for (let m = 0; m < qtdColunasMetas; m++) {
      const c = colMetasInicio + m
      const celulaMeta = ws[XLSX.utils.encode_cell({ r, c })]
      if (celulaMeta && typeof celulaMeta.v === 'number') {
        celulaMeta.z = FORMATO_MOEDA
      }
    }

    // Realizado Fat.
    const celulaReal = ws[XLSX.utils.encode_cell({ r, c: colRealizado })]
    if (celulaReal && typeof celulaReal.v === 'number') {
      celulaReal.z = FORMATO_MOEDA
    }

    // % Ating.
    const celulaAting = ws[XLSX.utils.encode_cell({ r, c: colAtingimento })]
    if (celulaAting && typeof celulaAting.v === 'number') {
      celulaAting.z = FORMATO_PORCENTO
    }

    // Meta TM
    const celulaMetaTm = ws[XLSX.utils.encode_cell({ r, c: colMetaTm })]
    if (celulaMetaTm && typeof celulaMetaTm.v === 'number') {
      celulaMetaTm.z = FORMATO_MOEDA
    }

    // TM Real.
    const celulaTmReal = ws[XLSX.utils.encode_cell({ r, c: colTmReal })]
    if (celulaTmReal && typeof celulaTmReal.v === 'number') {
      celulaTmReal.z = FORMATO_MOEDA
    }

    // Meta Tickets
    const celulaMetaTickets = ws[XLSX.utils.encode_cell({ r, c: colMetaTickets })]
    if (celulaMetaTickets && typeof celulaMetaTickets.v === 'number') {
      celulaMetaTickets.z = FORMATO_INTEIRO
    }

    // Tickets Real.
    const celulaTicketsReal = ws[XLSX.utils.encode_cell({ r, c: colTicketsReal })]
    if (celulaTicketsReal && typeof celulaTicketsReal.v === 'number') {
      celulaTicketsReal.z = FORMATO_INTEIRO
    }
  }

  // Configuração das larguras de coluna
  const colsWidths: { wch: number }[] = [
    { wch: 14 }, // Data
    { wch: 14 }, // Dia Semana
    { wch: 10 }, // Peso %
    ...colunasMetas.map(() => ({ wch: 18 })), // Cada coluna de meta
    { wch: 18 }, // Realizado Fat.
    { wch: 12 }, // % Ating.
    { wch: 16 }, // Meta TM
    { wch: 16 }, // TM Real.
    { wch: 16 }, // Meta Tickets
    { wch: 16 }, // Tickets Real.
    { wch: 22 }, // Observações
  ]
  ws['!cols'] = colsWidths

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Distribuição Diária')

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Uint8Array(arrayBuffer)
}

/**
 * Dispara o download de um buffer XLSX no navegador.
 */
export function dispararDownloadXlsx(nomeArquivo: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomeArquivo.endsWith('.xlsx') ? nomeArquivo : `${nomeArquivo}.xlsx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * Exporta o arquivo XLSX da loja atualmente selecionada e dispara o download direto.
 */
export async function exportarMetasLojaXlsx(
  loja: Loja,
  competencia: string,
  distribuicaoExistente?: MetaDistribuicaoDiaria[],
  opcoes?: OpcoesExportacaoLojaXlsx,
): Promise<void> {
  let distribuicao = distribuicaoExistente
  if (!distribuicao || distribuicao.length === 0) {
    try {
      distribuicao = await listarDistribuicaoDiaria(loja.id, competencia)
    } catch {
      distribuicao = []
    }
  }

  const bytes = gerarMetasLojaXlsxBytes({
    loja,
    competencia,
    distribuicao,
    opcoes,
  })

  const nomeArquivo = gerarNomeArquivoXlsxLoja(loja, competencia)
  dispararDownloadXlsx(nomeArquivo, bytes)
}

/**
 * Exporta um arquivo ZIP contendo um XLSX por loja para todas as lojas acessíveis ao usuário.
 */
export async function exportarTodasLojasZip(
  lojas: Loja[],
  competencia: string,
  mapaDistribuicaoPreCarregada?: Map<string, MetaDistribuicaoDiaria[]>,
): Promise<{ totalLojas: number; nomeZip: string }> {
  if (!lojas || lojas.length === 0) {
    throw new Error('Nenhuma loja disponível para exportação.')
  }

  const arquivosZip: ZipFileInput[] = []

  for (const loja of lojas) {
    let dist = mapaDistribuicaoPreCarregada?.get(loja.id)
    if (!dist) {
      try {
        dist = await listarDistribuicaoDiaria(loja.id, competencia)
      } catch {
        dist = []
      }
    }

    const bytes = gerarMetasLojaXlsxBytes({
      loja,
      competencia,
      distribuicao: dist,
    })

    const nomeArquivo = gerarNomeArquivoXlsxLoja(loja, competencia)
    arquivosZip.push({
      nome: nomeArquivo,
      conteudo: bytes,
    })
  }

  const nomeZip = `Metas-Diarias-Todas-Lojas-${competencia}.zip`
  dispararDownloadZip(nomeZip, arquivosZip)

  return {
    totalLojas: lojas.length,
    nomeZip,
  }
}
