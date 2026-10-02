/**
 * Utilitários para parsing de Extrato Bancário (CSV e OFX) e Extrato de Cartões (Cielo/Rede)
 */

export interface TransacaoExtratoBancario {
  data: string // YYYY-MM-DD
  historico: string
  documento: string
  valor: number
  tipo: 'Credito' | 'Debito'
  hash_dedup: string
}

export interface TransacaoOperadoraCartao {
  adquirente: string
  nsu: string
  bandeira: string
  valor_bruto: number
  taxa: number
  valor_liquido: number
  data_transacao: string // YYYY-MM-DD
  data_recebimento_prevista: string // YYYY-MM-DD
  status: string
  hash_dedup: string
}

function gerarHashSimples(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash |= 0 // Converte para 32bit integer
  }
  return Math.abs(hash).toString(36)
}

/**
 * Parser de OFX (Open Financial Exchange) básico
 * Lê blocos <STMTTRN> com <DTPOSTED>, <TRNAMT>, <FITID>, <MEMO>/<NAME>
 */
export function parseOfxBancario(conteudoOfx: string, contaId: string): TransacaoExtratoBancario[] {
  const transacoes: TransacaoExtratoBancario[] = []
  const stmtMatches = conteudoOfx.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || []

  for (const bloco of stmtMatches) {
    const getTag = (tag: string): string => {
      const match = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i'))
      return match ? match[1].trim() : ''
    }

    const dtPostedRaw = getTag('DTPOSTED')
    const trnAmtRaw = getTag('TRNAMT')
    const fitId = getTag('FITID')
    const memo = getTag('MEMO') || getTag('NAME') || 'Movimentação Bancária'

    // Formatar data: YYYYMMDD... -> YYYY-MM-DD
    let dataFormatada = new Date().toISOString().split('T')[0]
    if (dtPostedRaw && dtPostedRaw.length >= 8) {
      dataFormatada = `${dtPostedRaw.substring(0, 4)}-${dtPostedRaw.substring(4, 6)}-${dtPostedRaw.substring(6, 8)}`
    }

    const valorBruto = parseFloat(trnAmtRaw.replace(',', '.')) || 0
    const tipo: 'Credito' | 'Debito' = valorBruto >= 0 ? 'Credito' : 'Debito'
    const valorAbs = Math.abs(valorBruto)
    const doc = fitId || 'OFX'

    const hash = gerarHashSimples(
      `${contaId}_${dataFormatada}_${doc}_${valorAbs.toFixed(2)}_${tipo}`,
    )

    transacoes.push({
      data: dataFormatada,
      historico: memo,
      documento: doc,
      valor: valorAbs,
      tipo,
      hash_dedup: hash,
    })
  }

  return transacoes
}

/**
 * Parser de CSV Bancário genérico (Itaú, Bradesco, BB, Santander)
 * Espera colunas como Data, Histórico/Lançamento, Documento, Valor
 */
export function parseCsvBancario(conteudoCsv: string, contaId: string): TransacaoExtratoBancario[] {
  const transacoes: TransacaoExtratoBancario[] = []
  const linhas = conteudoCsv.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (linhas.length < 2) return transacoes

  // Ignorar cabeçalho se houver
  const inicio = linhas[0].toLowerCase().includes('data') ? 1 : 0

  for (let i = inicio; i < linhas.length; i++) {
    const cols = linhas[i].split(/[;,]/).map((c) => c.replace(/["']/g, '').trim())
    if (cols.length < 3) continue

    // Data esperada DD/MM/AAAA ou AAAA-MM-DD
    let dataFormatada = new Date().toISOString().split('T')[0]
    const dataCandidate = cols[0]
    if (dataCandidate.includes('/')) {
      const parts = dataCandidate.split('/')
      if (parts.length === 3) {
        dataFormatada = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
      }
    } else if (dataCandidate.includes('-')) {
      dataFormatada = dataCandidate
    }

    const hist = cols[1] || 'Lançamento bancário'
    const doc = cols.length >= 4 ? cols[2] : 'EXTRATO'
    const valRaw = cols.length >= 4 ? cols[3] : cols[2]

    const valLimpo = valRaw.replace(/\./g, '').replace(',', '.')
    const valNum = parseFloat(valLimpo) || 0
    const tipo: 'Credito' | 'Debito' = valNum >= 0 ? 'Credito' : 'Debito'
    const valorAbs = Math.abs(valNum)

    if (valorAbs > 0) {
      const hash = gerarHashSimples(
        `${contaId}_${dataFormatada}_${doc}_${valorAbs.toFixed(2)}_${tipo}`,
      )
      transacoes.push({
        data: dataFormatada,
        historico: hist,
        documento: doc,
        valor: valorAbs,
        tipo,
        hash_dedup: hash,
      })
    }
  }

  return transacoes
}

/**
 * Parser de Extrato de Cartões (Cielo / Rede) CSV/XLSX
 */
export function parseExtratoCartoes(
  linhasOuTexto: any[][],
  adquirentePadrao: string = 'Cielo',
): TransacaoOperadoraCartao[] {
  const transacoes: TransacaoOperadoraCartao[] = []

  // Descobrir índices de colunas
  let headerIdx = -1
  for (let i = 0; i < Math.min(10, linhasOuTexto.length); i++) {
    const rowStr = linhasOuTexto[i].join(' ').toLowerCase()
    if (
      rowStr.includes('nsu') ||
      rowStr.includes('bandeira') ||
      rowStr.includes('bruto') ||
      rowStr.includes('valor')
    ) {
      headerIdx = i
      break
    }
  }

  const inicio = headerIdx >= 0 ? headerIdx + 1 : 1

  for (let i = inicio; i < linhasOuTexto.length; i++) {
    const row = linhasOuTexto[i]
    if (!row || row.length < 3) continue

    const nsu = String(row[1] || `NSU-${i}`).trim()
    const bandeira = String(row[2] || 'Mastercard/Visa').trim()
    const valBruto =
      typeof row[3] === 'number' ? row[3] : parseFloat(String(row[3]).replace(',', '.')) || 0
    const taxa =
      typeof row[4] === 'number' ? row[4] : parseFloat(String(row[4]).replace(',', '.')) || 0
    const valLiq = valBruto - taxa

    let dtTrans = new Date().toISOString().split('T')[0]
    if (row[0]) {
      const dtStr = String(row[0]).trim()
      if (dtStr.includes('/')) {
        const p = dtStr.split('/')
        if (p.length === 3) dtTrans = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`
      }
    }

    if (valBruto > 0) {
      const hash = gerarHashSimples(`${adquirentePadrao}_${nsu}_${dtTrans}_${valBruto.toFixed(2)}`)
      transacoes.push({
        adquirente: adquirentePadrao,
        nsu,
        bandeira,
        valor_bruto: valBruto,
        taxa,
        valor_liquido: valLiq,
        data_transacao: dtTrans,
        data_recebimento_prevista: dtTrans,
        status: 'Aprovada',
        hash_dedup: hash,
      })
    }
  }

  return transacoes
}
