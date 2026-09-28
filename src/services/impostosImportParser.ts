/**
 * Mapeamento e Parser Determinístico da Planilha de Controle do Simples Nacional / Impostos
 * Arquivo: "3.controle-do-simples-federal-e8519.xlsx"
 *
 * Mapeamento estrito sem heurística:
 *
 * 1. Aba "FATURAMENTO":
 *    - Linha 2 (0-indexed 1): Sócios/participações por loja
 *    - Linha 4 (0-indexed 3): Códigos das lojas: L1, L2, L3, L4, L5, L6, L7, L8, L9, L10, L11
 *    - Linhas 5 a 23 (0-indexed 4 a 22): Competências mensais jan/2025 até jul/2026
 *      Datas originais: 2025-01-01 .. 2026-07-26
 *      Mapeiam para competências: '2025-01' .. '2026-07'
 *    - Linha 25 (0-indexed 24): Total Geral por loja
 *    - Linha 26 (0-indexed 25): 12 meses (RBT12 base faturamento) por loja
 *    - Linha 27 (0-indexed 26): META FISCAL 2026 por loja
 *    - Bloco Teto e Sócios:
 *      Teto R$ 4.800.000,00
 *      RBT12 por Sócio/CNPJ
 *
 * 2. Aba "VALOR DA DAS":
 *    - Linha 3 (0-indexed 2): COMP | MÊS DE PAGTO | L1 | L2 | ... | L11
 *    - Linhas 4 a 22 (0-indexed 3 a 21): Linhas de DARF/DAS por competência
 *      Vencimento: dia 20 do mês seguinte à competência (ex.: comp 2025-01 -> vencimento 2025-02-20)
 *    - Linha 23 (0-indexed 22): Total 12m
 *
 * 3. Aba "PERCENTUAL UTILIZADO":
 *    - % impostos ÷ faturamento por loja e competência
 *    - Linha final: Média 12Meses
 */

import * as XLSX from 'xlsx'

export interface ItemSimplesLojaMes {
  lojaCodigo: string // 'Loja 01' .. 'Loja 11'
  abaLojaKey: string // 'L1' .. 'L11'
  competencia: string // 'YYYY-MM'
  ano: number
  mes: number
  dataVencimento: string // 'YYYY-MM-20'
  mesPagamento: string // 'YYYY-MM'
  faturamentoBase: number
  valorImpostos: number
  aliquotaEfetivaOriginal?: number // % da planilha
}

export interface MetaFiscalLojaImportada {
  lojaCodigo: string
  abaLojaKey: string
  sociosParticipacao?: string
  metaFiscal2026: number
  rbt12Planilha: number
}

export interface Rbt12SocioImportado {
  nomeSocio: string
  rbt12: number
}

export interface ResultadoParseSimplesNacional {
  sucesso: boolean
  totalLojas: number
  itensMes: ItemSimplesLojaMes[]
  metasFiscais: MetaFiscalLojaImportada[]
  rb12Socios: Rbt12SocioImportado[]
  tetoPadrao: number
  erros: string[]
}

// Códigos das colunas na planilha para L1 até L11
export const MAPA_COLUNAS_LOJAS: { [colIndex: number]: { key: string; codigo: string } } = {
  1: { key: 'L1', codigo: 'Loja 01' },
  2: { key: 'L2', codigo: 'Loja 02' },
  3: { key: 'L3', codigo: 'Loja 03' },
  4: { key: 'L4', codigo: 'Loja 04' },
  5: { key: 'L5', codigo: 'Loja 05' },
  6: { key: 'L6', codigo: 'Loja 06' },
  7: { key: 'L7', codigo: 'Loja 07' },
  8: { key: 'L8', codigo: 'Loja 08' },
  9: { key: 'L9', codigo: 'Loja 09' },
  10: { key: 'L10', codigo: 'Loja 10' },
  11: { key: 'L11', codigo: 'Loja 11' },
}

// Normaliza competência YYYY-MM a partir de valor de data ou texto
export function normalizarCompetencia(val: any): { comp: string; ano: number; mes: number } | null {
  if (!val) return null
  let str = String(val).trim()

  // Se for número serial do Excel
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val)
    if (d && d.y && d.m) {
      const ano = d.y
      const mes = d.m
      const comp = `${ano}-${String(mes).padStart(2, '0')}`
      return { comp, ano, mes }
    }
  }

  // Se vier como YYYY-MM-DD
  const matchIso = str.match(/^(\d{4})-(\d{2})/)
  if (matchIso) {
    const ano = parseInt(matchIso[1], 10)
    const mes = parseInt(matchIso[2], 10)
    return { comp: `${ano}-${String(mes).padStart(2, '0')}`, ano, mes }
  }

  // Se vier como DD/MM/YYYY
  const matchBr = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (matchBr) {
    const mes = parseInt(matchBr[2], 10)
    const ano = parseInt(matchBr[3], 10)
    return { comp: `${ano}-${String(mes).padStart(2, '0')}`, ano, mes }
  }

  return null
}

// Limpa valor monetário ou número
export function parseValorNumerico(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : val
  }
  let s = String(val).trim()
  if (s === '-' || s === 'R$ -') return 0
  // Remove R$, espaços
  s = s.replace(/R\$\s*/g, '').replace(/\s+/g, '')
  // Trata formato brasileiro 1.234,56 ou americano 1,234.56
  if (s.includes(',') && s.includes('.')) {
    if (s.indexOf('.') < s.indexOf(',')) {
      // 1.234,56 -> 1234.56
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      // 1,234.56 -> 1234.56
      s = s.replace(/,/g, '')
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  }
  const n = parseFloat(s)
  return isNaN(n) ? 0 : n
}

/**
 * Lê o workbook da planilha e extrai os dados estruturados de faturamento, DARF, metas fiscais e RBT12
 */
export function lerWorkbookSimplesNacional(workbook: XLSX.WorkBook): ResultadoParseSimplesNacional {
  const erros: string[] = []
  const itensMesMap = new Map<string, ItemSimplesLojaMes>() // chave: lojaCodigo + '_' + comp
  const metasFiscais: MetaFiscalLojaImportada[] = []
  const rb12Socios: Rbt12SocioImportado[] = []
  let tetoPadrao = 4800000

  // 1. ABA FATURAMENTO
  const nomeAbaFat =
    workbook.SheetNames.find(
      (n) => n.toUpperCase().includes('FATURAMENTO') || n.toUpperCase().includes('FAT'),
    ) || workbook.SheetNames[0]

  if (nomeAbaFat && workbook.Sheets[nomeAbaFat]) {
    const sheetFat = workbook.Sheets[nomeAbaFat]
    const dataFat: any[][] = XLSX.utils.sheet_to_json(sheetFat, { header: 1, defval: null })

    // Identificar linha de cabeçalho das lojas (L1 .. L11)
    let headerRowIdx = -1
    for (let r = 0; r < Math.min(dataFat.length, 10); r++) {
      const row = dataFat[r]
      if (!row) continue
      const temL1 = row.some((c) => String(c).trim().toUpperCase() === 'L1')
      if (temL1) {
        headerRowIdx = r
        break
      }
    }

    if (headerRowIdx >= 0) {
      const headerRow = dataFat[headerRowIdx]
      const colMap: { [c: number]: { key: string; codigo: string } } = {}

      for (let c = 0; c < headerRow.length; c++) {
        const val = String(headerRow[c] || '')
          .trim()
          .toUpperCase()
        if (val.startsWith('L') && !isNaN(parseInt(val.slice(1), 10))) {
          const num = parseInt(val.slice(1), 10)
          const codigo = `Loja ${String(num).padStart(2, '0')}`
          colMap[c] = { key: val, codigo }
        }
      }

      // Linha de sócios/participação (normalmente 1 ou 2 linhas acima do cabeçalho L1..L11)
      const linhaSocios1 = headerRowIdx > 0 ? dataFat[headerRowIdx - 1] : []
      const linhaSocios2 = headerRowIdx > 1 ? dataFat[headerRowIdx - 2] : []

      // Ler linhas de meses (a partir de headerRowIdx + 1 até encontrar 'Total Geral' ou linha vazia)
      for (let r = headerRowIdx + 1; r < dataFat.length; r++) {
        const row = dataFat[r]
        if (!row || row.length === 0) continue

        const firstCell = String(row[0] || '').trim()
        if (firstCell.toUpperCase().includes('TOTAL GERAL')) {
          // Extrair Total Geral se necessário
          continue
        }
        if (
          firstCell.toUpperCase().includes('12 MESES') ||
          firstCell.toUpperCase().includes('12MESES')
        ) {
          // Linha de RBT12 12 meses
          for (const [cStr, loja] of Object.entries(colMap)) {
            const c = parseInt(cStr, 10)
            const rbt12 = parseValorNumerico(row[c])
            let mf = metasFiscais.find((m) => m.lojaCodigo === loja.codigo)
            if (!mf) {
              const soc1 = String(linhaSocios1?.[c] || '').trim()
              const soc2 = String(linhaSocios2?.[c] || '').trim()
              const part = [soc2, soc1].filter(Boolean).join(' / ')
              mf = {
                lojaCodigo: loja.codigo,
                abaLojaKey: loja.key,
                sociosParticipacao: part,
                metaFiscal2026: 0,
                rbt12Planilha: rbt12,
              }
              metasFiscais.push(mf)
            } else {
              mf.rbt12Planilha = rbt12
            }
          }
          continue
        }
        if (firstCell.toUpperCase().includes('META FISCAL 2026')) {
          // Linha de Meta Fiscal 2026
          for (const [cStr, loja] of Object.entries(colMap)) {
            const c = parseInt(cStr, 10)
            const metaF = parseValorNumerico(row[c])
            let mf = metasFiscais.find((m) => m.lojaCodigo === loja.codigo)
            if (!mf) {
              const soc1 = String(linhaSocios1?.[c] || '').trim()
              const soc2 = String(linhaSocios2?.[c] || '').trim()
              const part = [soc2, soc1].filter(Boolean).join(' / ')
              mf = {
                lojaCodigo: loja.codigo,
                abaLojaKey: loja.key,
                sociosParticipacao: part,
                metaFiscal2026: metaF,
                rbt12Planilha: 0,
              }
              metasFiscais.push(mf)
            } else {
              mf.metaFiscal2026 = metaF
            }
          }
          continue
        }

        // Teto Máximo e Sócios no bloco inferior
        const linhaTexto = row.join(' ').toUpperCase()
        if (linhaTexto.includes('TETO MÁXIMO') || linhaTexto.includes('TETO MAXIMO')) {
          const matchTeto = linhaTexto.match(/4\.800\.000/)
          if (matchTeto) tetoPadrao = 4800000
          continue
        }

        // Tentar capturar sócios listados abaixo de 'TOTAL NOS ULTIMOS 12 MESES'
        if (r > 25 && row.length >= 7) {
          // Procura nome de sócio nas colunas centrais
          for (let c = 0; c < row.length - 1; c++) {
            const txt = String(row[c] || '').trim()
            const prox = row[c + 1]
            if (
              [
                'MARCELO',
                'CINTIA (ADM)',
                'LOURDES',
                'SANDRA (ADM)',
                'VIVIAN (ADM)',
                'MURILO',
                'CAROL (ADM)',
                'MATEUS',
                'JOSIAS(ADM)',
                'THAISA (ADM)',
                'MANUELLA (ADM)',
                'LUCAS (ADM)',
              ].some((s) => txt.toUpperCase().includes(s.split(' ')[0]))
            ) {
              const val = parseValorNumerico(prox)
              if (val > 0) {
                rb12Socios.push({ nomeSocio: txt, rbt12: val })
              }
            }
          }
        }

        const compNorm = normalizarCompetencia(row[0])
        if (compNorm) {
          for (const [cStr, loja] of Object.entries(colMap)) {
            const c = parseInt(cStr, 10)
            const fatVal = parseValorNumerico(row[c])
            const key = `${loja.codigo}_${compNorm.comp}`

            // Cálculo do vencimento dia 20 do mês seguinte
            let mesProx = compNorm.mes + 1
            let anoProx = compNorm.ano
            if (mesProx > 12) {
              mesProx = 1
              anoProx++
            }
            const dataVenc = `${anoProx}-${String(mesProx).padStart(2, '0')}-20`
            const mesPag = `${anoProx}-${String(mesProx).padStart(2, '0')}`

            itensMesMap.set(key, {
              lojaCodigo: loja.codigo,
              abaLojaKey: loja.key,
              competencia: compNorm.comp,
              ano: compNorm.ano,
              mes: compNorm.mes,
              dataVencimento: dataVenc,
              mesPagamento: mesPag,
              faturamentoBase: fatVal,
              valorImpostos: 0,
            })
          }
        }
      }
    }
  }

  // 2. ABA VALOR DA DAS
  const nomeAbaDas = workbook.SheetNames.find(
    (n) => n.toUpperCase().includes('DAS') || n.toUpperCase().includes('DARF'),
  )

  if (nomeAbaDas && workbook.Sheets[nomeAbaDas]) {
    const sheetDas = workbook.Sheets[nomeAbaDas]
    const dataDas: any[][] = XLSX.utils.sheet_to_json(sheetDas, { header: 1, defval: null })

    let headerRowIdx = -1
    for (let r = 0; r < Math.min(dataDas.length, 10); r++) {
      const row = dataDas[r]
      if (!row) continue
      if (row.some((c) => String(c).trim().toUpperCase() === 'L1')) {
        headerRowIdx = r
        break
      }
    }

    if (headerRowIdx >= 0) {
      const headerRow = dataDas[headerRowIdx]
      const colMap: { [c: number]: { key: string; codigo: string } } = {}

      for (let c = 0; c < headerRow.length; c++) {
        const val = String(headerRow[c] || '')
          .trim()
          .toUpperCase()
        if (val.startsWith('L') && !isNaN(parseInt(val.slice(1), 10))) {
          const num = parseInt(val.slice(1), 10)
          const codigo = `Loja ${String(num).padStart(2, '0')}`
          colMap[c] = { key: val, codigo }
        }
      }

      for (let r = headerRowIdx + 1; r < dataDas.length; r++) {
        const row = dataDas[r]
        if (!row || row.length === 0) continue

        const firstCell = String(row[0] || '').trim()
        if (firstCell.toUpperCase().includes('TOTAL')) continue

        const compNorm = normalizarCompetencia(row[0])
        if (compNorm) {
          for (const [cStr, loja] of Object.entries(colMap)) {
            const c = parseInt(cStr, 10)
            const valorImpostos = parseValorNumerico(row[c])
            const key = `${loja.codigo}_${compNorm.comp}`

            let item = itensMesMap.get(key)
            if (!item) {
              let mesProx = compNorm.mes + 1
              let anoProx = compNorm.ano
              if (mesProx > 12) {
                mesProx = 1
                anoProx++
              }
              item = {
                lojaCodigo: loja.codigo,
                abaLojaKey: loja.key,
                competencia: compNorm.comp,
                ano: compNorm.ano,
                mes: compNorm.mes,
                dataVencimento: `${anoProx}-${String(mesProx).padStart(2, '0')}-20`,
                mesPagamento: `${anoProx}-${String(mesProx).padStart(2, '0')}`,
                faturamentoBase: 0,
                valorImpostos,
              }
              itensMesMap.set(key, item)
            } else {
              item.valorImpostos = valorImpostos
            }
          }
        }
      }
    }
  }

  // 3. ABA PERCENTUAL UTILIZADO (Opcional, para comparação/conferência)
  const nomeAbaPct = workbook.SheetNames.find(
    (n) => n.toUpperCase().includes('PERCENTUAL') || n.toUpperCase().includes('%'),
  )

  if (nomeAbaPct && workbook.Sheets[nomeAbaPct]) {
    const sheetPct = workbook.Sheets[nomeAbaPct]
    const dataPct: any[][] = XLSX.utils.sheet_to_json(sheetPct, { header: 1, defval: null })

    let headerRowIdx = -1
    for (let r = 0; r < Math.min(dataPct.length, 10); r++) {
      const row = dataPct[r]
      if (!row) continue
      if (row.some((c) => String(c).trim().toUpperCase() === 'L1')) {
        headerRowIdx = r
        break
      }
    }

    if (headerRowIdx >= 0) {
      const headerRow = dataPct[headerRowIdx]
      const colMap: { [c: number]: { key: string; codigo: string } } = {}

      for (let c = 0; c < headerRow.length; c++) {
        const val = String(headerRow[c] || '')
          .trim()
          .toUpperCase()
        if (val.startsWith('L') && !isNaN(parseInt(val.slice(1), 10))) {
          const num = parseInt(val.slice(1), 10)
          colMap[c] = { key: val, codigo: `Loja ${String(num).padStart(2, '0')}` }
        }
      }

      for (let r = headerRowIdx + 1; r < dataPct.length; r++) {
        const row = dataPct[r]
        if (!row || row.length === 0) continue
        const compNorm = normalizarCompetencia(row[0])
        if (compNorm) {
          for (const [cStr, loja] of Object.entries(colMap)) {
            const c = parseInt(cStr, 10)
            const pctVal = parseValorNumerico(row[c])
            const key = `${loja.codigo}_${compNorm.comp}`
            const item = itensMesMap.get(key)
            if (item) {
              item.aliquotaEfetivaOriginal = pctVal
            }
          }
        }
      }
    }
  }

  const itensMes = Array.from(itensMesMap.values()).sort((a, b) => {
    if (a.lojaCodigo !== b.lojaCodigo) return a.lojaCodigo.localeCompare(b.lojaCodigo)
    return a.competencia.localeCompare(b.competencia)
  })

  return {
    sucesso: itensMes.length > 0,
    totalLojas: new Set(itensMes.map((i) => i.lojaCodigo)).size,
    itensMes,
    metasFiscais,
    rb12Socios,
    tetoPadrao,
    erros,
  }
}
