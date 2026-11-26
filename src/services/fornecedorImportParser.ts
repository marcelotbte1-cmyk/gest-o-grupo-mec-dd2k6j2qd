import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'

export interface AbaFornecedor {
  nomeAba: string
  linhas: Array<{
    data: ExcelDate | string
    fornecedor: string
    documento?: string
    descricao?: string
    valor: number
  }>
}

export interface AbaValoresConsolidados {
  nomeAba: string
  linhas: Array<{
    fornecedor: string
    total: number
  }>
}

export interface ResultadoImportFornecedor {
  abaFornecedor?: AbaFornecedor
  abaValores?: AbaValoresConsolidados
  avisos: string[]
}

function normalizarCabecalho(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function excelDateToIso(v: unknown): string {
  if (v == null || v === '') return ''
  if (v instanceof Date) {
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, '0')
    const d = String(v.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    const parsed = XLSX.SSF.parse_date_code(v)
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
    }
    return ''
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}

function parseValor(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const s = String(v ?? '').trim()
  if (!s) return 0
  let limpo = s.replace(/[^\d,.-]/g, '')
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.')
  }
  const n = parseFloat(limpo)
  return Number.isFinite(n) ? n : 0
}

export function normalizarFornecedor(v: unknown): string {
  return capitalizarTitulo(String(v ?? '').trim())
}

function primeiraAba(sheets: string[], alvo: string): string | undefined {
  return sheets.find((s) => normalizarCabecalho(s) === alvo)
}

export async function lerPlanilhaFornecedor(file: File): Promise<ResultadoImportFornecedor> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellDates: false })
  const avisos: string[] = []

  const nomeForn = primeiraAba(wb.SheetNames, 'fornecedor')
  const nomeValores = primeiraAba(wb.SheetNames, 'valores consolidados')

  if (!nomeForn && !nomeValores) {
    throw new Error('Planilha sem as abas FORNECEDOR e/ou VALORES CONSOLIDADOS.')
  }

  const abaFornecedor: AbaFornecedor | undefined = nomeForn
    ? {
        nomeAba: nomeForn,
        linhas: XLSX.utils
          .sheet_to_json<Record<string, unknown>>(wb.Sheets[nomeForn], {
            defval: '',
            raw: false,
          })
          .map((row) => {
            const chaves = Object.keys(row)
            const chaveData = chaves.find((c) => normalizarCabecalho(c) === 'data')
            const chaveForn = chaves.find((c) => normalizarCabecalho(c) === 'fornecedor')
            const chaveDoc = chaves.find((c) => normalizarCabecalho(c) === 'documento')
            const chaveDesc = chaves.find((c) => normalizarCabecalho(c) === 'descricao')
            const chaveValor = chaves.find((c) => normalizarCabecalho(c) === 'valor')
            return {
              data: excelDateToIso(row[chaveData ?? '']),
              fornecedor: normalizarFornecedor(row[chaveForn ?? '']),
              documento: String(row[chaveDoc ?? ''] ?? '').trim(),
              descricao: String(row[chaveDesc ?? ''] ?? '').trim(),
              valor: parseValor(row[chaveValor ?? '']),
            }
          })
          .filter((l) => l.fornecedor && (l.data || l.valor !== 0)),
      }
    : undefined

  const abaValores: AbaValoresConsolidados | undefined = nomeValores
    ? {
        nomeAba: nomeValores,
        linhas: XLSX.utils
          .sheet_to_json<Record<string, unknown>>(wb.Sheets[nomeValores], {
            defval: '',
            raw: false,
          })
          .map((row) => {
            const chaves = Object.keys(row)
            const chaveForn = chaves.find((c) => normalizarCabecalho(c) === 'fornecedor')
            const chaveTotal = chaves.find((c) => normalizarCabecalho(c) === 'total')
            return {
              fornecedor: normalizarFornecedor(row[chaveForn ?? '']),
              total: parseValor(row[chaveTotal ?? '']),
            }
          })
          .filter((l) => l.fornecedor),
      }
    : undefined

  if (abaFornecedor && abaFornecedor.linhas.length === 0) {
    avisos.push('Aba FORNECEDOR presente mas sem linhas válidas (fornecedor + data/valor).')
  }
  if (abaValores && abaValores.linhas.length === 0) {
    avisos.push('Aba VALORES CONSOLIDADOS presente mas sem linhas válidas (fornecedor + total).')
  }

  return { abaFornecedor, abaValores, avisos }
}
