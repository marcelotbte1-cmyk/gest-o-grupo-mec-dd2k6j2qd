import * as XLSX from 'xlsx'
import type { Loja, MetaDistribuicaoDiaria } from '@/types'
import { listarDistribuicaoDiaria } from '@/services/metas'
import { dispararDownloadZip, type ZipFileInput } from '@/lib/zipWriter'

export interface DadosExportacaoLojaXlsx {
  loja: Loja
  competencia: string // YYYY-MM
  distribuicao?: MetaDistribuicaoDiaria[]
}

export interface LinhaXlsxDistribuicao {
  dia: string
  meta: number
  realizado: number
  diferenca: number
  atingimento: number
}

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
 * Determina o valor da meta de referência do dia de acordo com o segmento da loja,
 * exatamente no mesmo padrão de cálculo da aba Distribuição Diária em Metas.tsx.
 */
export function obterMetaDiaLoja(
  item: Partial<MetaDistribuicaoDiaria>,
  loja?: Loja | null,
): number {
  const codLojaLimpo = (loja?.codigo || '').toUpperCase()
  const nomeLojaLimpo = (loja?.nome || '').toUpperCase()
  const segmentoLojaLimpo = (loja?.segmento || '').toUpperCase()

  const ehPingoDoce =
    ['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('PINGO DOCE') ||
    segmentoLojaLimpo.includes('PINGO DOCE')

  const ehUnderDown =
    ['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('UNDER DOWN') ||
    segmentoLojaLimpo.includes('UNDER DOWN') ||
    codLojaLimpo.includes('CANAIS') ||
    nomeLojaLimpo.includes('CANAIS')

  const ehHavaianas =
    ['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => codLojaLimpo.includes(c),
    ) ||
    nomeLojaLimpo.includes('HAVAIANAS') ||
    segmentoLojaLimpo.includes('HAVAIANAS')

  const ehCacauShow = !ehPingoDoce && !ehUnderDown && !ehHavaianas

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

    if (item) {
      const meta = obterMetaDiaLoja(item, loja)
      const realizado = item.realizado_faturamento_dia || 0
      const diferenca = realizado - meta
      const atingimento = meta > 0 ? (realizado / meta) * 100 : 0

      linhas.push({
        dia: diaFormatado,
        meta,
        realizado,
        diferenca,
        atingimento,
      })
    } else {
      // Linha zerada caso não exista registro para o dia
      linhas.push({
        dia: diaFormatado,
        meta: 0,
        realizado: 0,
        diferenca: 0,
        atingimento: 0,
      })
    }
  }

  return linhas
}

/**
 * FUNÇÃO REUTILIZÁVEL: Gera o arquivo XLSX da distribuição diária de uma loja em memória,
 * retornando um Uint8Array. Pode ser reaproveitada por downloads ou envios por e-mail.
 */
export function gerarMetasLojaXlsxBytes(params: DadosExportacaoLojaXlsx): Uint8Array {
  const { loja, competencia, distribuicao = [] } = params
  const linhas = montarLinhasDistribuicao(competencia, distribuicao, loja)

  // Totais do mês
  let totalMeta = 0
  let totalRealizado = 0
  for (const l of linhas) {
    totalMeta += l.meta
    totalRealizado += l.realizado
  }
  const totalDiferenca = totalRealizado - totalMeta
  const totalAtingimento = totalMeta > 0 ? (totalRealizado / totalMeta) * 100 : 0

  const nomeLoja = `${loja.codigo || ''} — ${loja.nome || ''}`.trim()

  // Matriz de dados para o XLSX
  const matrizAoa: any[][] = [
    ['DISTRIBUIÇÃO DIÁRIA DE METAS'],
    ['Loja:', nomeLoja],
    ['Competência:', competencia],
    [], // linha em branco
    ['Dia (data)', 'Meta do Dia', 'Realizado do Dia', 'Diferença', '% de atingimento'],
  ]

  // Linhas diárias com valores monetários formatados em pt-BR
  for (const l of linhas) {
    matrizAoa.push([
      l.dia,
      formatarMoedaPtBr(l.meta),
      formatarMoedaPtBr(l.realizado),
      formatarMoedaPtBr(l.diferenca),
      formatarPorcentagemPtBr(l.atingimento),
    ])
  }

  // Linha de total do mês
  matrizAoa.push([
    'TOTAL DO MÊS',
    formatarMoedaPtBr(totalMeta),
    formatarMoedaPtBr(totalRealizado),
    formatarMoedaPtBr(totalDiferenca),
    formatarPorcentagemPtBr(totalAtingimento),
  ])

  const ws = XLSX.utils.aoa_to_sheet(matrizAoa)

  // Largura das colunas
  ws['!cols'] = [
    { wch: 16 }, // Dia (data)
    { wch: 20 }, // Meta do Dia
    { wch: 20 }, // Realizado do Dia
    { wch: 20 }, // Diferença
    { wch: 18 }, // % de atingimento
  ]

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
