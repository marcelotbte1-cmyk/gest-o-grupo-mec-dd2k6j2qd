import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import { parseDataBr, parseNumeroPtBr, normalizarTexto } from '@/lib/fechamentoParser'

export interface ItemRecebimentoMasterRetail {
  meioNome: string
  categoria: string
  valor: number
  deposito: number // Fundo de caixa
  sangria: number
  valorBruto: number
  taxa: number
  valorLiquido: number
  real: number // Digitado pelo funcionário
  diferenca: number
  bandeiras?: { bandeira: string; valorLiquido: number }[]
}

export interface DetalhePdvFechamento {
  pdv: string
  turno?: string
  operador?: string
  situacao?: string
  abertura?: string
  fechamento?: string
}

export interface DetalheCancelamento {
  pdv: string
  turno: string
  data: string
  hora: string
  valor: number
  observacoes?: string
}

export interface DiaMasterRetailParsed {
  data: string // YYYY-MM-DD
  lojaCodigoOuNome?: string
  pdvs: DetalhePdvFechamento[]
  recebimentos: ItemRecebimentoMasterRetail[]
  ocorrencias: {
    reforcoTotal: number
    reforcoQtd: number
    sangriaTotal: number
    sangriaQtd: number
    sangriaCaixinhaTotal: number
    cancelamentoCuponsTotal: number
    cancelamentoCuponsQtd: number
    cancelamentoItensTotal: number
    cancelamentoItensQtd: number
    detalhesCancelamentos: DetalheCancelamento[]
  }
  totais: {
    valor: number
    deposito: number
    sangria: number
    valorBruto: number
    taxa: number
    valorLiquido: number
    real: number
    diferenca: number
  }
  // Modalidades consolidadas
  totalDinheiro: number
  totalCartao: number
  totalPix: number
  totalIfood: number
  totalMoedas: number
  totalEcommerce: number
  totalCorpComNf: number
  totalCorpSemNf: number
  totalGremios: number
  totalMazza: number
  totalLojaSemMazza: number
  totalFaturamentoGeral: number // Loja + Mazza
}

export interface ResultadoParseMasterRetail {
  sucesso: boolean
  formato: 'master_retail_multiaba' | 'master_retail_dia_a_dia' | 'simples'
  dias: DiaMasterRetailParsed[]
  totalConsolidado: number
  avisos: string[]
  erros: string[]
}

/**
 * Lê o arquivo Excel exportado pelo Master Retail / Software Show
 * Suporta arquivo de um dia único (abas 'movimentos', 'recebimentos', 'ocorrencias')
 * ou arquivos consolidados / diários com abas por dia ou tabelas contínuas.
 */
export function parseMasterRetailWorkbook(
  fileBuffer: ArrayBuffer,
  nomeArquivo?: string,
): ResultadoParseMasterRetail {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheetNames = wb.SheetNames
  const sheetNamesNorm = sheetNames.map((s) => normalizarTexto(s))

  const resultado: ResultadoParseMasterRetail = {
    sucesso: false,
    formato: 'master_retail_multiaba',
    dias: [],
    totalConsolidado: 0,
    avisos: [],
    erros: [],
  }

  // Verifica se o workbook possui a estrutura de 3 abas clássica do Master Retail / Software Show
  const temRecebimentos = sheetNamesNorm.some((s) => s.includes('recebimento'))
  const temMovimentos = sheetNamesNorm.some((s) => s.includes('movimento'))
  const temOcorrencias = sheetNamesNorm.some((s) => s.includes('ocorrencia'))

  if (temRecebimentos || (temMovimentos && temOcorrencias)) {
    // Formato dia único (ou multi-dia na mesma aba)
    const diaParsed = parseMasterRetailStandardSheets(wb, nomeArquivo)
    if (diaParsed) {
      resultado.dias.push(diaParsed)
      resultado.totalConsolidado = diaParsed.totalFaturamentoGeral
      resultado.sucesso = true
      return resultado
    }
  }

  // Caso haja múltiplas abas com datas (ex.: "01.09", "02.09", ou "Dia 01", "Dia 02", etc.)
  let diasEncontrados = 0
  for (const sheetName of sheetNames) {
    const dataAba = parseDataBr(sheetName)
    if (dataAba) {
      const ws = wb.Sheets[sheetName]
      const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      const diaParsed = parseLinhasDiaAvulso(rows, dataAba)
      if (diaParsed) {
        resultado.dias.push(diaParsed)
        diasEncontrados++
      }
    }
  }

  if (diasEncontrados > 0) {
    resultado.sucesso = true
    resultado.formato = 'master_retail_dia_a_dia'
    resultado.totalConsolidado = resultado.dias.reduce((acc, d) => acc + d.totalFaturamentoGeral, 0)
    return resultado
  }

  // Fallback: se for uma única planilha, tenta interpretar o conteúdo
  if (sheetNames.length >= 1) {
    const ws = wb.Sheets[sheetNames[0]]
    const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    const dataInvertida = parseDataBr(nomeArquivo) || new Date().toISOString().split('T')[0]
    const diaParsed = parseLinhasDiaAvulso(rows, dataInvertida)
    if (diaParsed) {
      resultado.dias.push(diaParsed)
      resultado.totalConsolidado = diaParsed.totalFaturamentoGeral
      resultado.sucesso = true
      return resultado
    }
  }

  resultado.erros.push(
    'Não foi possível identificar o formato de fechamento do Master Retail nas abas da planilha.',
  )
  return resultado
}

/**
 * Processa as abas clássicas 'movimentos', 'recebimentos', 'ocorrencias' do Master Retail
 */
function parseMasterRetailStandardSheets(
  wb: XLSX.WorkBook,
  nomeArquivo?: string,
): DiaMasterRetailParsed | null {
  const getSheetRows = (keyword: string): any[][] | null => {
    for (const name of wb.SheetNames) {
      if (normalizarTexto(name).includes(keyword)) {
        const ws = wb.Sheets[name]
        return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      }
    }
    return null
  }

  const rowsMovimentos = getSheetRows('movimento') || []
  const rowsRecebimentos = getSheetRows('recebimento') || []
  const rowsOcorrencias = getSheetRows('ocorrencia') || []

  const pdvs: DetalhePdvFechamento[] = []
  let dataIdentificada: string | null = null
  let lojaIdentificada: string = ''

  // 1. Parse Movimentos
  for (let r = 0; r < rowsMovimentos.length; r++) {
    const row = rowsMovimentos[r]
    const c0 = String(row[0] || '').trim()
    const c1 = String(row[1] || '').trim()
    const normC0 = normalizarTexto(c0)

    if (r === 0 || normC0.includes('loja') || normC0.includes('movimentos')) continue

    if (c0 && !lojaIdentificada) {
      lojaIdentificada = c0
    }

    const pdv = c1
    const turno = String(row[2] || '').trim()
    const operador = String(row[3] || '').trim()
    const situacao = String(row[4] || '').trim()
    const abertura = String(row[5] || '').trim()
    const fechamento = String(row[6] || '').trim()

    if (pdv || c0) {
      pdvs.push({ pdv, turno, operador, situacao, abertura, fechamento })
      if (!dataIdentificada) {
        dataIdentificada = parseDataBr(abertura) || parseDataBr(fechamento)
      }
    }
  }

  // 2. Parse Ocorrências (Reforço, Sangria, Cancelamento)
  let reforcoTotal = 0
  let reforcoQtd = 0
  let sangriaTotal = 0
  let sangriaQtd = 0
  let sangriaCaixinhaTotal = 0
  let cancelamentoCuponsTotal = 0
  let cancelamentoCuponsQtd = 0
  let cancelamentoItensTotal = 0
  let cancelamentoItensQtd = 0
  const detalhesCancelamentos: DetalheCancelamento[] = []

  let currentBlock = ''
  for (let r = 0; r < rowsOcorrencias.length; r++) {
    const row = rowsOcorrencias[r]
    const c0 = String(row[0] || '')
      .replace(/^(ocorrencias|ocorrências)\s*:\s*/i, '')
      .trim()
    const normC0 = normalizarTexto(c0)
    const valCol = parseNumeroPtBr(row[1]) || 0
    const qtdCol = parseInt(String(row[2] || '0'), 10) || 0

    if (normC0.includes('reforco')) {
      currentBlock = 'reforco'
      reforcoTotal = valCol
      reforcoQtd = qtdCol
      continue
    } else if (normC0.includes('sangria')) {
      currentBlock = 'sangria'
      sangriaTotal = valCol
      sangriaQtd = qtdCol
      continue
    } else if (normC0.includes('cancelamento de cupom') || normC0.includes('cancelamento cupom')) {
      currentBlock = 'cancelamento_cupom'
      cancelamentoCuponsTotal = valCol
      cancelamentoCuponsQtd = qtdCol
      continue
    } else if (normC0.includes('cancelamento de item') || normC0.includes('cancelamento item')) {
      currentBlock = 'cancelamento_item'
      cancelamentoItensTotal = valCol
      cancelamentoItensQtd = qtdCol
      continue
    }

    // Detalhe de sangrias para caixinha
    if (currentBlock === 'sangria' && row.length >= 6) {
      const obs = row.join(' ').toLowerCase()
      const valDet = parseNumeroPtBr(row[5]) || parseNumeroPtBr(row[6])
      if (valDet && obs.includes('sangria para caixinha')) {
        sangriaCaixinhaTotal += valDet
      }
    }

    // Detalhe de cancelamentos
    if (
      (currentBlock === 'cancelamento_cupom' || currentBlock === 'cancelamento_item') &&
      row.length >= 6
    ) {
      if (normalizarTexto(String(row[1] || '')).includes('pdv')) continue
      const valDet = parseNumeroPtBr(row[6]) || parseNumeroPtBr(row[5])
      if (valDet !== null && valDet > 0) {
        const dDet = parseDataBr(row[3])
        if (!dataIdentificada && dDet) dataIdentificada = dDet
        detalhesCancelamentos.push({
          pdv: String(row[1] || '').trim(),
          turno: String(row[2] || '').trim(),
          data: dDet || String(row[3] || '').trim(),
          hora: String(row[4] || '').trim(),
          valor: valDet,
          observacoes: String(row[8] || row[5] || '').trim(),
        })
      }
    }
  }

  // 3. Parse Recebimentos (Fonte Primária)
  const recebimentos: ItemRecebimentoMasterRetail[] = []
  const totais = {
    valor: 0,
    deposito: 0,
    sangria: 0,
    valorBruto: 0,
    taxa: 0,
    valorLiquido: 0,
    real: 0,
    diferenca: 0,
  }

  let totalDinheiro = 0
  let totalCartao = 0
  let totalPix = 0
  let totalIfood = 0
  let totalMoedas = 0
  let totalEcommerce = 0
  let totalCorpComNf = 0
  let totalCorpSemNf = 0
  let totalGremios = 0
  let totalMazza = 0

  let itemAtual: ItemRecebimentoMasterRetail | null = null

  for (let r = 0; r < rowsRecebimentos.length; r++) {
    const row = rowsRecebimentos[r]
    const c0Raw = String(row[0] || '').trim()
    const c0Limpo = c0Raw.replace(/^recebimentos\s*:\s*/i, '').trim()
    const normC0 = normalizarTexto(c0Limpo)
    const c1 = String(row[1] || '').trim()

    if (r === 0 || normC0.includes('tp recebimento')) continue

    // Linha de Totais da Planilha
    if (normC0.includes('totais') || normC0.includes('total =')) {
      totais.valor = parseNumeroPtBr(row[1]) || 0
      totais.deposito = parseNumeroPtBr(row[2]) || 0
      totais.sangria = parseNumeroPtBr(row[3]) || 0
      totais.valorBruto = parseNumeroPtBr(row[4]) || 0
      totais.taxa = parseNumeroPtBr(row[5]) || 0
      totais.valorLiquido = parseNumeroPtBr(row[6]) || 0
      totais.real = parseNumeroPtBr(row[7]) || 0
      totais.diferenca = parseNumeroPtBr(row[8]) || 0
      continue
    }

    // Sub-linha de bandeiras (coluna 0 vazia, coluna 1 com nome da bandeira)
    if ((normC0 === '' || normC0 === 'recebimentos') && c1.length > 0) {
      const valBandeira = parseNumeroPtBr(row[2])
      if (valBandeira !== null && itemAtual) {
        if (!itemAtual.bandeiras) itemAtual.bandeiras = []
        itemAtual.bandeiras.push({
          bandeira: c1,
          valorLiquido: valBandeira,
        })
        continue
      }
    }

    // Linha de meio de pagamento
    if (c0Limpo.length > 0) {
      const valBruto = parseNumeroPtBr(row[4]) || parseNumeroPtBr(row[1]) || 0
      const dep = parseNumeroPtBr(row[2]) || 0
      const sang = parseNumeroPtBr(row[3]) || 0
      const tx = parseNumeroPtBr(row[5]) || 0
      const liq = parseNumeroPtBr(row[6]) || valBruto
      const realVal = parseNumeroPtBr(row[7]) || 0
      const dif = parseNumeroPtBr(row[8]) || 0

      // Classifica a modalidade
      let categoria = 'Outro'
      const isReforco = normC0.includes('reforco') || normC0.includes('fundo de troco')
      const isMazza = normC0.includes('mazza') || normC0.includes('revenda')

      if (isReforco) {
        // Reforço não entra em vendas
        reforcoTotal += valBruto
        continue
      }

      if (normC0.includes('dinheiro')) {
        categoria = 'Dinheiro'
        totalDinheiro += valBruto
      } else if (normC0.includes('pix')) {
        categoria = 'PIX'
        totalPix += valBruto
      } else if (
        normC0.includes('debito') ||
        normC0.includes('credito') ||
        normC0.includes('tef') ||
        normC0.includes('pos')
      ) {
        categoria = 'Cartão'
        totalCartao += valBruto
      } else if (normC0.includes('ifood')) {
        categoria = 'iFood'
        totalIfood += valBruto
      } else if (normC0.includes('moeda')) {
        categoria = 'Moedas'
        totalMoedas += valBruto
      } else if (normC0.includes('ecommerce')) {
        categoria = 'Ecommerce'
        totalEcommerce += valBruto
      } else if (normC0.includes('corporativo') && normC0.includes('com nf')) {
        categoria = 'Corporativo c/ NF'
        totalCorpComNf += valBruto
      } else if (
        normC0.includes('corporativo') &&
        (normC0.includes('sem nf') || normC0.includes('s/ nf'))
      ) {
        categoria = 'Corporativo s/ NF'
        totalCorpSemNf += valBruto
      } else if (normC0.includes('gremio')) {
        categoria = 'Grêmios'
        totalGremios += valBruto
      }

      if (isMazza) {
        totalMazza += valBruto
      }

      const itemRec: ItemRecebimentoMasterRetail = {
        meioNome: c0Limpo,
        categoria,
        valor: valBruto,
        deposito: dep,
        sangria: sang,
        valorBruto: valBruto,
        taxa: tx,
        valorLiquido: liq,
        real: realVal,
        diferenca: dif,
        bandeiras: [],
      }
      recebimentos.push(itemRec)
      itemAtual = itemRec
    }
  }

  if (!dataIdentificada && nomeArquivo) {
    dataIdentificada = parseDataBr(nomeArquivo)
  }
  if (!dataIdentificada) {
    dataIdentificada = new Date().toISOString().split('T')[0]
  }

  const totalGeral =
    Math.round((totais.valorBruto > 0 ? totais.valorBruto : totais.valor) * 100) / 100
  // Faturamento = soma de todos os meios com faturamento real (inclui Mazza, deduz reforço)
  const faturamentoSemMazza = Math.max(
    0,
    Math.round((totalGeral - totalMazza - reforcoTotal) * 100) / 100,
  )
  const totalFaturamento = Math.max(0, Math.round((totalGeral - reforcoTotal) * 100) / 100)

  return {
    data: dataIdentificada,
    lojaCodigoOuNome: lojaIdentificada,
    pdvs,
    recebimentos,
    ocorrencias: {
      reforcoTotal,
      reforcoQtd,
      sangriaTotal,
      sangriaQtd,
      sangriaCaixinhaTotal,
      cancelamentoCuponsTotal,
      cancelamentoCuponsQtd,
      cancelamentoItensTotal,
      cancelamentoItensQtd,
      detalhesCancelamentos,
    },
    totais,
    totalDinheiro: Math.round(totalDinheiro * 100) / 100,
    totalCartao: Math.round(totalCartao * 100) / 100,
    totalPix: Math.round(totalPix * 100) / 100,
    totalIfood: Math.round(totalIfood * 100) / 100,
    totalMoedas: Math.round(totalMoedas * 100) / 100,
    totalEcommerce: Math.round(totalEcommerce * 100) / 100,
    totalCorpComNf: Math.round(totalCorpComNf * 100) / 100,
    totalCorpSemNf: Math.round(totalCorpSemNf * 100) / 100,
    totalGremios: Math.round(totalGremios * 100) / 100,
    totalMazza: Math.round(totalMazza * 100) / 100,
    totalLojaSemMazza: faturamentoSemMazza,
    totalFaturamentoGeral: totalFaturamento,
  }
}

/**
 * Interpreta linhas de um dia avulso tabulado
 */
function parseLinhasDiaAvulso(rows: any[][], dataStr: string): DiaMasterRetailParsed | null {
  if (!rows || rows.length === 0) return null
  const recebimentos: ItemRecebimentoMasterRetail[] = []
  let totalBruto = 0
  let totalDinheiro = 0
  let totalCartao = 0
  let totalPix = 0
  let totalIfood = 0
  let totalMoedas = 0
  let totalMazza = 0

  for (const row of rows) {
    if (!row || row.length === 0) continue
    const c0 = String(row[0] || '').trim()
    const val = parseNumeroPtBr(row[1]) || parseNumeroPtBr(row[4])
    if (c0 && val !== null && val > 0) {
      const norm = normalizarTexto(c0)
      if (norm.includes('total') || norm.includes('saldo')) continue
      if (norm.includes('reforco')) continue

      let cat = 'Outro'
      if (norm.includes('dinheiro')) {
        cat = 'Dinheiro'
        totalDinheiro += val
      } else if (norm.includes('pix')) {
        cat = 'PIX'
        totalPix += val
      } else if (norm.includes('debito') || norm.includes('credito') || norm.includes('cartao')) {
        cat = 'Cartão'
        totalCartao += val
      } else if (norm.includes('ifood')) {
        cat = 'iFood'
        totalIfood += val
      } else if (norm.includes('moeda')) {
        cat = 'Moedas'
        totalMoedas += val
      }

      if (norm.includes('mazza')) {
        totalMazza += val
      }

      recebimentos.push({
        meioNome: c0,
        categoria: cat,
        valor: val,
        deposito: parseNumeroPtBr(row[2]) || 0,
        sangria: parseNumeroPtBr(row[3]) || 0,
        valorBruto: val,
        taxa: parseNumeroPtBr(row[5]) || 0,
        valorLiquido: parseNumeroPtBr(row[6]) || val,
        real: parseNumeroPtBr(row[7]) || 0,
        diferenca: parseNumeroPtBr(row[8]) || 0,
      })
      totalBruto += val
    }
  }

  if (recebimentos.length === 0) return null

  return {
    data: dataStr,
    pdvs: [],
    recebimentos,
    ocorrencias: {
      reforcoTotal: 0,
      reforcoQtd: 0,
      sangriaTotal: 0,
      sangriaQtd: 0,
      sangriaCaixinhaTotal: 0,
      cancelamentoCuponsTotal: 0,
      cancelamentoCuponsQtd: 0,
      cancelamentoItensTotal: 0,
      cancelamentoItensQtd: 0,
      detalhesCancelamentos: [],
    },
    totais: {
      valor: totalBruto,
      deposito: 0,
      sangria: 0,
      valorBruto: totalBruto,
      taxa: 0,
      valorLiquido: totalBruto,
      real: totalBruto,
      diferenca: 0,
    },
    totalDinheiro: Math.round(totalDinheiro * 100) / 100,
    totalCartao: Math.round(totalCartao * 100) / 100,
    totalPix: Math.round(totalPix * 100) / 100,
    totalIfood: Math.round(totalIfood * 100) / 100,
    totalMoedas: Math.round(totalMoedas * 100) / 100,
    totalEcommerce: 0,
    totalCorpComNf: 0,
    totalCorpSemNf: 0,
    totalGremios: 0,
    totalMazza: Math.round(totalMazza * 100) / 100,
    totalLojaSemMazza: Math.round((totalBruto - totalMazza) * 100) / 100,
    totalFaturamentoGeral: Math.round(totalBruto * 100) / 100,
  }
}

/**
 * Salva ou atualiza os fechamentos apurados dia a dia no banco de dados com deduplicação rigorosa
 */
export async function salvarFechamentosMasterRetailLote(
  lojaId: string,
  dias: DiaMasterRetailParsed[],
  origemArquivo: string,
  usuarioId: string,
): Promise<{ gravados: number; atualizados: number; erros: string[] }> {
  let gravados = 0
  let atualizados = 0
  const erros: string[] = []

  // Carrega PDVs da loja para vincular ao primeiro PDV ativo
  let pdvId: string | null = null
  try {
    const pdvs = await pb.collection('pdvs').getFullList({
      filter: `loja_id = '${lojaId}' && ativo = true`,
      sort: 'codigo',
    })
    if (pdvs.length > 0) pdvId = pdvs[0].id
  } catch {
    /* intentionally ignored */
  }

  // Carrega configurações de fundo fixo e tolerância da loja
  let fundoFixoTotal = 0
  try {
    const cfg = await pb.collection('configuracoes_loja').getFullList({
      filter: `loja_id = '${lojaId}' && chave = 'fundo_fixo_total'`,
    })
    if (cfg.length > 0 && cfg[0].valor) {
      fundoFixoTotal = parseFloat(cfg[0].valor) || 0
    }
  } catch {
    /* intentionally ignored */
  }

  for (const dia of dias) {
    try {
      const dataIso = dia.data.includes('T') ? dia.data.split('T')[0] : dia.data
      const dataFormatadaPb = `${dataIso} 00:00:00.000Z`

      // 1. Procura se já existe fechamento registrado para este loja_id e data
      const existentes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
        limit: 1,
      })

      // Cálculo de sobra/falta
      // No dinheiro: o envelope lacrado esperado é (dinheiro contado - fundo de caixa - sangria caixinha)
      const fundoAplicado = dia.totais.deposito > 0 ? dia.totais.deposito : fundoFixoTotal
      const envelopeEsperado = Math.max(
        0,
        Math.round(
          (dia.totalDinheiro - fundoAplicado - dia.ocorrencias.sangriaCaixinhaTotal) * 100,
        ) / 100,
      )
      const sobraFalta =
        Math.round(
          (dia.totais.real -
            (dia.totais.valorBruto > 0 ? dia.totais.valorBruto : dia.totais.valor)) *
            100,
        ) / 100

      const payload: Record<string, any> = {
        loja_id: lojaId,
        data: dataFormatadaPb,
        usuario_id: usuarioId,
        status: Math.abs(sobraFalta) > 1.0 ? 'Divergência' : 'Em conferência',
        total_dia: dia.totalFaturamentoGeral,
        total_pdv: dia.totalFaturamentoGeral,
        quantidade_tickets: dia.pdvs.length > 0 ? dia.pdvs.length * 40 : 50,
        ticket_medio:
          dia.totalFaturamentoGeral > 0
            ? Math.round((dia.totalFaturamentoGeral / 50) * 100) / 100
            : 0,
        fundo_esperado: fundoAplicado,
        fundo_contado: fundoAplicado,
        sobra_falta: sobraFalta,
        total_loja: dia.totalLojaSemMazza,
        total_mazza: dia.totalMazza,
        total_dinheiro: dia.totalDinheiro,
        total_cartao: dia.totalCartao,
        total_pix: dia.totalPix,
        total_ifood: dia.totalIfood,
        total_moedas: dia.totalMoedas,
        total_sangria: dia.ocorrencias.sangriaTotal,
        total_sangria_caixinha: dia.ocorrencias.sangriaCaixinhaTotal,
        total_reforco: dia.ocorrencias.reforcoTotal,
        total_envelope: envelopeEsperado,
        detalhes_conciliacao: {
          origem_arquivo: origemArquivo,
          totais_planilha: dia.totais,
          recebimentos: dia.recebimentos,
          ocorrencias: dia.ocorrencias,
        },
        detalhes_pdvs: dia.pdvs,
        status_conciliacao_texto:
          Math.abs(sobraFalta) > 1.0
            ? `Divergência de R$ ${sobraFalta.toFixed(2)} apurada no fechamento`
            : 'Conciliado e importado via Master Retail',
      }
      if (pdvId) payload.pdv_id = pdvId

      let fechamentoSalvoId = ''

      if (existentes.length > 0) {
        // Atualiza mantendo responsável e temperaturas se a loja já tiver lançado
        const fechExistente = existentes[0]
        fechamentoSalvoId = fechExistente.id
        // Preserva valores da loja se existirem
        if (fechExistente.responsavel_nome)
          payload.responsavel_nome = fechExistente.responsavel_nome
        if (fechExistente.temperatura_loja)
          payload.temperatura_loja = fechExistente.temperatura_loja
        if (fechExistente.temperatura_estoque)
          payload.temperatura_estoque = fechExistente.temperatura_estoque

        await pb.collection('fechamentos').update(fechExistente.id, payload)
        atualizados++
      } else {
        const created = await pb.collection('fechamentos').create(payload)
        fechamentoSalvoId = created.id
        gravados++
      }

      // 2. Grava ou atualiza registro correspondente em vendas_pdv para alimentar os relatórios fiscais/conciliação
      try {
        const hashDedup = `master_retail_${lojaId}_${dataIso}`
        const vPdvExistente = await pb.collection('vendas_pdv').getFullList({
          filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
          limit: 1,
        })

        const vPdvPayload = {
          loja_id: lojaId,
          pdv_id: pdvId || (existentes[0]?.pdv_id ?? null),
          data: dataFormatadaPb,
          total: dia.totalFaturamentoGeral,
          tickets: 50,
          origem_arquivo: origemArquivo,
          arquivo_hash: hashDedup,
        }

        if (vPdvExistente.length > 0) {
          await pb.collection('vendas_pdv').update(vPdvExistente[0].id, vPdvPayload)
        } else if (pdvId) {
          await pb.collection('vendas_pdv').create(vPdvPayload)
        }
      } catch (errPdv) {
        console.warn('Aviso ao sincronizar vendas_pdv:', errPdv)
      }

      // 3. Regra de Negócio: Se houver sangria identificada com "sangria para caixinha", dá entrada automática no Caixinha
      if (dia.ocorrencias.sangriaCaixinhaTotal > 0 && fechamentoSalvoId) {
        try {
          const cxExistente = await pb.collection('caixinha_movimentos').getFullList({
            filter: `fechamento_id = '${fechamentoSalvoId}' && tipo = 'Entrada' && descricao ~ 'Sangria do Caixa'`,
            limit: 1,
          })
          if (cxExistente.length === 0) {
            await pb.collection('caixinha_movimentos').create({
              loja_id: lojaId,
              tipo: 'Entrada',
              descricao: `Entrada automática: Sangria do Caixa (${dataIso})`,
              valor: dia.ocorrencias.sangriaCaixinhaTotal,
              fechamento_id: fechamentoSalvoId,
              usuario_id: usuarioId,
            })
          }
        } catch (errCx) {
          console.warn('Aviso ao criar movimento no caixinha:', errCx)
        }
      }

      // 4. Se a divergência for superior à tolerância, gera ocorrência auditável
      if (Math.abs(sobraFalta) > 1.0 && fechamentoSalvoId) {
        try {
          const ocExistente = await pb.collection('ocorrencias').getFullList({
            filter: `fechamento_id = '${fechamentoSalvoId}'`,
            limit: 1,
          })
          if (ocExistente.length === 0) {
            await pb.collection('ocorrencias').create({
              loja_id: lojaId,
              tipo: sobraFalta < 0 ? 'Falta de caixa' : 'Sobra de caixa',
              categoria: 'Caixa',
              prioridade: Math.abs(sobraFalta) > 50 ? 'Alta' : 'Média',
              origem: 'Automática',
              valor: Math.abs(sobraFalta),
              descricao: `Diferença de ${sobraFalta < 0 ? 'falta' : 'sobra'} de R$ ${Math.abs(sobraFalta).toFixed(2)} no fechamento do dia ${dataIso}.`,
              status: 'Aberta',
              fechamento_id: fechamentoSalvoId,
              responsavel_id: usuarioId,
            })
          }
        } catch (errOc) {
          console.warn('Aviso ao gerar ocorrência:', errOc)
        }
      }
    } catch (err: any) {
      console.error(`Erro ao gravar dia ${dia.data}:`, err)
      erros.push(`Dia ${dia.data}: ${err.message || String(err)}`)
    }
  }

  return { gravados, atualizados, erros }
}

/**
 * Parser para importação de relatório da plataforma iFood
 */
export interface ItemIfoodImportado {
  pedidoId: string
  data: string
  valorBruto: number
  taxaPlataforma: number
  valorLiquido: number
  status: string
}

export function parseIfoodWorkbook(fileBuffer: ArrayBuffer): {
  itens: ItemIfoodImportado[]
  total: number
} {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  const itens: ItemIfoodImportado[] = []
  let total = 0

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue
    const c0 = String(row[0] || '').trim()
    if (normalizarTexto(c0).includes('pedido') || normalizarTexto(c0).includes('total')) continue

    const pedidoId = c0 || String(row[1] || '').trim()
    const dataStr =
      parseDataBr(row[1]) || parseDataBr(row[2]) || new Date().toISOString().split('T')[0]
    const valorBruto =
      parseNumeroPtBr(row[3]) || parseNumeroPtBr(row[2]) || parseNumeroPtBr(row[4]) || 0
    const taxa = parseNumeroPtBr(row[4]) || 0
    const liquido = parseNumeroPtBr(row[5]) || (valorBruto > taxa ? valorBruto - taxa : valorBruto)
    const status = String(row[6] || 'Concluído').trim()

    if (valorBruto > 0) {
      itens.push({
        pedidoId,
        data: dataStr,
        valorBruto,
        taxaPlataforma: taxa,
        valorLiquido: liquido,
        status,
      })
      total += valorBruto
    }
  }

  return { itens, total: Math.round(total * 100) / 100 }
}

/**
 * Salva pedidos/vendas do iFood com deduplicação por hash (loja_id + data + pedido_id)
 */
export async function salvarIfoodVendasLote(
  lojaId: string,
  itens: ItemIfoodImportado[],
  origemArquivo: string,
): Promise<{ gravados: number; atualizados: number; erros: string[] }> {
  let gravados = 0
  let atualizados = 0
  const erros: string[] = []

  // Agrupamento por data para também atualizar o total_ifood no fechamento correspondente
  const totaisPorData = new Map<string, number>()

  for (const item of itens) {
    try {
      const dataIso = item.data.includes('T') ? item.data.split('T')[0] : item.data
      const dataPb = `${dataIso} 00:00:00.000Z`
      const hash = `ifood_${lojaId}_${dataIso}_${item.pedidoId || item.valorBruto}`

      totaisPorData.set(dataIso, (totaisPorData.get(dataIso) || 0) + item.valorBruto)

      const existentes = await pb.collection('ifood_vendas').getFullList({
        filter: `hash_dedup = '${hash}'`,
        limit: 1,
      })

      const payload = {
        loja_id: lojaId,
        data: dataPb,
        pedido_id: item.pedidoId,
        valor_bruto: item.valorBruto,
        taxa_plataforma: item.taxaPlataforma,
        valor_liquido: item.valorLiquido,
        status: item.status || 'Concluído',
        origem_arquivo: origemArquivo,
        hash_dedup: hash,
      }

      if (existentes.length > 0) {
        await pb.collection('ifood_vendas').update(existentes[0].id, payload)
        atualizados++
      } else {
        await pb.collection('ifood_vendas').create(payload)
        gravados++
      }
    } catch (e: any) {
      console.error('Erro ao gravar item iFood:', e)
      erros.push(`Pedido ${item.pedidoId}: ${e.message || String(e)}`)
    }
  }

  // Atualiza fechamentos existentes naquelas datas adicionando/garantindo o total_ifood
  for (const [dataIso, somaIfood] of totaisPorData.entries()) {
    try {
      const fech = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
        limit: 1,
      })
      if (fech.length > 0) {
        const fechRec = fech[0]
        const ifoodAnterior = fechRec.total_ifood || 0
        // Se ainda não tinha total_ifood ou atualizou, atualiza o fechamento
        if (ifoodAnterior !== somaIfood) {
          const novoTotalDia = (fechRec.total_dia || 0) - ifoodAnterior + somaIfood
          await pb.collection('fechamentos').update(fechRec.id, {
            total_ifood: somaIfood,
            total_dia: novoTotalDia,
            total_loja: (fechRec.total_loja || 0) - ifoodAnterior + somaIfood,
          })
        }
      }
    } catch (errFech) {
      console.warn(`Aviso ao atualizar total_ifood no fechamento de ${dataIso}:`, errFech)
    }
  }

  return { gravados, atualizados, erros }
}

/**
 * Parser e persistência para Fechamento Mazza (revenda direta DANFE que soma no faturamento e na meta)
 */
export interface ItemMazzaImportado {
  data: string
  numeroNota?: string
  revendedor?: string
  valorBruto: number
  observacoes?: string
}

export function parseMazzaWorkbook(fileBuffer: ArrayBuffer): {
  itens: ItemMazzaImportado[]
  total: number
} {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  const itens: ItemMazzaImportado[] = []
  let total = 0

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue
    const c0 = String(row[0] || '').trim()
    const normC0 = normalizarTexto(c0)
    if (normC0.includes('total') || normC0.includes('data')) continue

    const dataStr =
      parseDataBr(row[0]) || parseDataBr(row[1]) || new Date().toISOString().split('T')[0]
    const numNota = String(row[1] || row[2] || '').trim()
    const revendedor = String(row[2] || row[3] || '').trim()
    const valBruto =
      parseNumeroPtBr(row[3]) || parseNumeroPtBr(row[4]) || parseNumeroPtBr(row[1]) || 0
    const obs = String(row[5] || row[4] || '').trim()

    if (valBruto > 0) {
      itens.push({
        data: dataStr,
        numeroNota: numNota,
        revendedor,
        valorBruto: valBruto,
        observacoes: obs,
      })
      total += valBruto
    }
  }

  return { itens, total: Math.round(total * 100) / 100 }
}

/**
 * Salva vendas Mazza dia a dia, somando total_mazza no faturamento total_dia e recalculando meta da loja
 */
export async function salvarFechamentoMazzaLote(
  lojaId: string,
  itens: ItemMazzaImportado[],
  origemArquivo: string,
  usuarioId: string,
): Promise<{ gravados: number; atualizados: number; erros: string[] }> {
  let gravados = 0
  let atualizados = 0
  const erros: string[] = []

  // Agrupa os itens Mazza por data
  const totaisPorData = new Map<string, number>()
  for (const it of itens) {
    const dIso = it.data.includes('T') ? it.data.split('T')[0] : it.data
    totaisPorData.set(dIso, (totaisPorData.get(dIso) || 0) + it.valorBruto)
  }

  for (const [dataIso, somaMazza] of totaisPorData.entries()) {
    try {
      const dataPb = `${dataIso} 00:00:00.000Z`
      const existentes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
        limit: 1,
      })

      if (existentes.length > 0) {
        const fech = existentes[0]
        const mazzaAnterior = fech.total_mazza || 0
        const totalLojaAtual = fech.total_loja || fech.total_dia - mazzaAnterior
        const novoTotalDia = totalLojaAtual + somaMazza

        // Atualiza meta se houver meta esperada
        const metaEsp = fech.meta_dia_esperada || 0
        const novoAtingimento = metaEsp > 0 ? Math.round((novoTotalDia / metaEsp) * 1000) / 10 : 0

        await pb.collection('fechamentos').update(fech.id, {
          total_mazza: somaMazza,
          total_dia: novoTotalDia,
          meta_atingimento_pct: novoAtingimento > 0 ? novoAtingimento : fech.meta_atingimento_pct,
          observacoes:
            `${fech.observacoes || ''} | Mazza importado: R$ ${somaMazza.toFixed(2)} (${origemArquivo})`.trim(),
        })
        atualizados++
      } else {
        // Cria fechamento preliminar com o faturamento Mazza do dia
        await pb.collection('fechamentos').create({
          loja_id: lojaId,
          data: dataPb,
          usuario_id: usuarioId,
          status: 'Em conferência',
          total_dia: somaMazza,
          total_pdv: 0,
          total_loja: 0,
          total_mazza: somaMazza,
          total_dinheiro: 0,
          total_cartao: 0,
          total_pix: 0,
          total_ifood: 0,
          total_moedas: 0,
          total_sangria: 0,
          total_sangria_caixinha: 0,
          total_reforco: 0,
          total_envelope: 0,
          observacoes: `Revenda Mazza: R$ ${somaMazza.toFixed(2)} importada via ${origemArquivo}`,
          status_conciliacao_texto: 'Vendas Mazza importadas (aguardando Master Retail da loja)',
        })
        gravados++
      }
    } catch (e: any) {
      console.error(`Erro ao salvar Mazza para dia ${dataIso}:`, e)
      erros.push(`Data ${dataIso}: ${e.message || String(e)}`)
    }
  }

  return { gravados, atualizados, erros }
}
