import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'

export interface LinhaCaixinhaItem {
  id?: string
  mesRef: string // Coluna "MÊS REF" (ex: "fev.-21", "mar.-21", "03/21")
  data: string // Coluna "DATA" (YYYY-MM-DD)
  descricao: string // Coluna "DESCRIÇÃO"
  credito: number // Coluna "CREDITO"
  debito: number // Coluna "DEBITO"
  numeroReciboDebito: string // Coluna "Nº RECIBO DEBITO"
  saldoCorrente?: number // Coluna "SALDO" recalculado linha a linha
  comprovante?: string
  usuarioNome?: string
  tipo?: 'Entrada' | 'Saída' | 'Saldo Inicial'
  fechamentoId?: string
  chaveDedup?: string
}

export interface AbaConsolidadoLoja {
  lojaIdentificador: string
  saldoFinal: number
  observacoes?: string
}

export interface ResultadoParseCaixinha {
  linhas: LinhaCaixinhaItem[]
  saldoInicialDetectado: number
  abaConsolidados?: AbaConsolidadoLoja[]
  totalCreditos: number
  totalDebitos: number
  saldoFinalCalculado: number
  linhasLidas: number
  linhasValidas: number
}

/**
 * Normaliza número monetário pt-BR de forma segura
 */
export function parseNumeroMoeda(val: any): number {
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val * 100) / 100
  }
  if (!val) return 0
  const str = String(val)
    .replace(/[R$\s]/g, '')
    .trim()
  if (!str) return 0

  // Se tiver vírgula como decimal (ex: 1.250,50 ou 21,00)
  if (str.includes(',')) {
    const limpo = str.replace(/\./g, '').replace(',', '.')
    const parsed = parseFloat(limpo)
    return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
  }

  const parsed = parseFloat(str)
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
}

/**
 * Normaliza data proveniente de planilha (Excel serial, DD/MM/AA, DD/MM/AAAA) para YYYY-MM-DD
 */
export function parseDataCaixinha(val: any): string {
  if (!val) return ''
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Serial Excel
  if (typeof val === 'number' && val > 30000 && val < 60000) {
    const dateObj = new Date(Math.round((val - 25569) * 86400 * 1000))
    const y = dateObj.getUTCFullYear()
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dateObj.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const str = String(val).trim()
  if (!str) return ''

  // ISO: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }

  // DD/MM/YY ou DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str)) {
    const partes = str.split('/')
    const dia = partes[0].padStart(2, '0')
    const mes = partes[1].padStart(2, '0')
    let ano = partes[2]
    if (ano.length === 2) {
      ano = parseInt(ano, 10) > 70 ? `19${ano}` : `20${ano}`
    }
    return `${ano}-${mes}-${dia}`
  }

  return ''
}

/**
 * Normaliza cabeçalho para comparação
 */
function normTexto(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim()
}

/**
 * Encontra índice de coluna por correspondência prioritária
 */
function encontrarColuna(header: string[], ...termos: string[]): number {
  const normCols = header.map(normTexto)
  for (const t of termos) {
    const normT = normTexto(t)
    if (!normT) continue
    const idx = normCols.findIndex((c) => c === normT || c.includes(normT))
    if (idx >= 0) return idx
  }
  return -1
}

/**
 * Faz o parse da planilha CAIXINHA
 * Lê as colunas: MÊS REF, DATA, DESCRIÇÃO, CREDITO, DEBITO, Nº RECIBO DEBITO, SALDO
 * A primeira linha com descrição "SALDO CAIXINHA" define o saldo inicial da loja.
 * Também lê a aba "VALORES CONSOLIDADOS" se presente para conferência dos saldos finais.
 */
export function parseCaixinhaWorkbook(fileBuffer: ArrayBuffer): ResultadoParseCaixinha {
  const wb = XLSX.read(fileBuffer, { type: 'array' })

  // Procura pela aba CAIXINHA
  let sheetNameCaixinha = wb.SheetNames.find((n) => normTexto(n).includes('caixinha'))
  if (!sheetNameCaixinha) {
    sheetNameCaixinha = wb.SheetNames[0]
  }

  const sheet = wb.Sheets[sheetNameCaixinha]
  if (!sheet) {
    throw new Error('Aba CAIXINHA não encontrada no arquivo.')
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  if (rows.length === 0) {
    throw new Error('Planilha de caixinha está vazia.')
  }

  // Localiza a linha do cabeçalho
  let idxHeader = -1
  const limiteBusca = Math.min(rows.length, 30)
  for (let r = 0; r < limiteBusca; r++) {
    const rowStr = rows[r].map((c) => normTexto(String(c))).join(' ')
    if (
      (rowStr.includes('mes') || rowStr.includes('mesref')) &&
      rowStr.includes('data') &&
      rowStr.includes('descricao') &&
      (rowStr.includes('credito') || rowStr.includes('debito'))
    ) {
      idxHeader = r
      break
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho da planilha Caixinha não identificado. Esperado colunas: MÊS REF, DATA, DESCRIÇÃO, CREDITO, DEBITO, Nº RECIBO DEBITO, SALDO.',
    )
  }

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxMesRef = encontrarColuna(header, 'mes ref', 'mes', 'referencia')
  const idxData = encontrarColuna(header, 'data')
  const idxDescricao = encontrarColuna(header, 'descricao', 'historico')
  const idxCredito = encontrarColuna(header, 'credito', 'cred', 'entradas', 'entrada')
  const idxDebito = encontrarColuna(header, 'debito', 'deb', 'saidas', 'saida')
  const idxRecibo = encontrarColuna(
    header,
    'n recibo debito',
    'num recibo debito',
    'recibo debito',
    'recibo',
    'num recibo',
  )
  const idxSaldo = encontrarColuna(header, 'saldo', 'saldo caixinha', 'saldo corrente')

  const linhas: LinhaCaixinhaItem[] = []
  let saldoInicialDetectado = 0
  let totalCreditos = 0
  let totalDebitos = 0
  let linhasLidas = 0
  let linhasValidas = 0

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      continue
    }

    const mesRefRaw = idxMesRef >= 0 ? String(row[idxMesRef] || '').trim() : ''
    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = parseDataCaixinha(dataRaw)
    const descricao = idxDescricao >= 0 ? String(row[idxDescricao] || '').trim() : ''
    const credito = idxCredito >= 0 ? parseNumeroMoeda(row[idxCredito]) : 0
    const debito = idxDebito >= 0 ? parseNumeroMoeda(row[idxDebito]) : 0
    const recibo = idxRecibo >= 0 ? String(row[idxRecibo] || '').trim() : ''

    // Descarta linhas sem descrição e sem valores
    if (!descricao && credito === 0 && debito === 0) {
      continue
    }

    // Se for linha de saldo inicial "SALDO CAIXINHA"
    const normDesc = normTexto(descricao)
    if (normDesc.includes('saldocaixinha') || normDesc === 'saldoinicial') {
      const valorInicial =
        credito > 0 ? credito : idxSaldo >= 0 ? parseNumeroMoeda(row[idxSaldo]) : 0
      saldoInicialDetectado = valorInicial
      linhas.push({
        mesRef: mesRefRaw,
        data: dataIso || new Date().toISOString().split('T')[0],
        descricao: descricao || 'SALDO CAIXINHA',
        credito: valorInicial,
        debito: 0,
        numeroReciboDebito: '',
        tipo: 'Saldo Inicial',
      })
      totalCreditos += valorInicial
      linhasValidas++
      continue
    }

    // Linha normal de débito ou crédito
    if (credito > 0 || debito > 0 || descricao) {
      const tipo: 'Entrada' | 'Saída' = debito > 0 ? 'Saída' : 'Entrada'
      linhas.push({
        mesRef: mesRefRaw,
        data: dataIso,
        descricao,
        credito,
        debito,
        numeroReciboDebito: recibo,
        tipo,
      })
      totalCreditos += credito
      totalDebitos += debito
      linhasValidas++
    }
  }

  // Recalcular saldo corrente linha a linha
  let saldoAcumulado = 0
  for (const item of linhas) {
    saldoAcumulado = Math.round((saldoAcumulado + item.credito - item.debito) * 100) / 100
    item.saldoCorrente = saldoAcumulado
  }

  // Leitura da aba de VALORES CONSOLIDADOS para conferência dos saldos finais por loja
  const abaConsolidados: AbaConsolidadoLoja[] = []
  const sheetNameConsolidado = wb.SheetNames.find(
    (n) => normTexto(n).includes('consolidado') || normTexto(n).includes('valoresconsolidados'),
  )

  if (sheetNameConsolidado) {
    try {
      const sheetCons = wb.Sheets[sheetNameConsolidado]
      const rowsCons: any[][] = XLSX.utils.sheet_to_json(sheetCons, { header: 1, defval: '' })
      for (const r of rowsCons) {
        if (!r || r.length === 0) continue
        const col0 = String(r[0] || '').trim()
        const col1 = r[1]
        const valNum = parseNumeroMoeda(col1)
        if (col0 && (valNum !== 0 || !isNaN(Number(col1)))) {
          abaConsolidados.push({
            lojaIdentificador: col0,
            saldoFinal: valNum,
            observacoes: r[2] ? String(r[2]).trim() : undefined,
          })
        }
      }
    } catch (e) {
      console.warn('Aviso ao ler aba de consolidados:', e)
    }
  }

  return {
    linhas,
    saldoInicialDetectado,
    abaConsolidados,
    totalCreditos: Math.round(totalCreditos * 100) / 100,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    saldoFinalCalculado: saldoAcumulado,
    linhasLidas,
    linhasValidas,
  }
}

/**
 * Salva lote de linhas de Caixinha no banco de dados via upsert
 * Chave de deduplicação: loja_id + data + descricao (e número do recibo se houver)
 */
export async function salvarLoteCaixinha(params: {
  lojaId: string
  linhas: LinhaCaixinhaItem[]
  usuarioId?: string
}): Promise<{
  inseridos: number
  atualizados: number
  erros: string[]
}> {
  const { lojaId, linhas, usuarioId } = params
  let inseridos = 0
  let atualizados = 0
  const erros: string[] = []

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    try {
      const dataIso = l.data || new Date().toISOString().split('T')[0]
      const dataPb = `${dataIso} 00:00:00.000Z`
      const descLimpa = l.descricao.trim().toLowerCase().replace(/\s+/g, '_').substring(0, 40)
      const reciboLimpo = (l.numeroReciboDebito || '').trim()
      // Chave única para upsert
      const chaveDedup = `cx_${lojaId}_${dataIso}_${descLimpa}_${reciboLimpo || i}`

      const existentes = await pb.collection('caixinha_movimentos').getFullList({
        filter: `chave_dedup = '${chaveDedup}' || (loja_id = '${lojaId}' && data >= '${dataIso} 00:00:00.000Z' && data <= '${dataIso} 23:59:59.999Z' && descricao = '${l.descricao.replace(/'/g, "\\'")}')`,
        limit: 1,
      })

      const payload: any = {
        loja_id: lojaId,
        tipo: l.tipo || (l.debito > 0 ? 'Saída' : 'Entrada'),
        mes_ref: l.mesRef || '',
        data: dataPb,
        descricao: l.descricao,
        credito: l.credito || 0,
        debito: l.debito || 0,
        valor: l.credito > 0 ? l.credito : l.debito,
        numero_recibo_debito: l.numeroReciboDebito || '',
        saldo_corrente: l.saldoCorrente || 0,
        chave_dedup: chaveDedup,
      }
      if (usuarioId) payload.usuario_id = usuarioId

      if (existentes.length > 0) {
        await pb.collection('caixinha_movimentos').update(existentes[0].id, payload)
        atualizados++
      } else {
        await pb.collection('caixinha_movimentos').create(payload)
        inseridos++
      }
    } catch (err: any) {
      console.error(`Erro ao salvar linha caixinha #${i}:`, err)
      erros.push(`Linha #${i + 1} (${l.descricao}): ${err.message || String(err)}`)
    }
  }

  return { inseridos, atualizados, erros }
}
