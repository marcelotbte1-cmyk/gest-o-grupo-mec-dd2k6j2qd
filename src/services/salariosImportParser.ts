// Parser da planilha de salários (Financeiro)
import * as XLSX from 'xlsx'
import type { SalarioMensalItem } from '@/types/salarios'

const NORMALIZAR = (s: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()

export interface SalariosPlanilhaLinha {
  mes_pagto: string
  registro_loja: string
  loja_atuante: string
  nome: string
  salario_liquido: number
  por_fora: number
  comissoes: number
  vales: number
  adiantamento: number
  decimo_terceiro: number
  vale_transporte: number
  cred_pingo: number
  alimentacao: number
  combustivel: number
}

const MES_RE = /^(\d{1,2})\/(\d{4})$/

// Data-base do serial do Excel (1900): dias desde 30/12/1899 (ajuste do bug do 1900)
const EPOCH_SERIAL_MS = Date.UTC(1899, 11, 30)
const LIMITE_SERIAL = 60 // abaixo disso é dia do mês, não serial

function mesDeSerial(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < LIMITE_SERIAL || serial > 80000) return null
  const d = new Date(EPOCH_SERIAL_MS + serial * 86400000)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function lerMes(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}`
  }
  if (typeof v === 'number') return mesDeSerial(v)
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (typeof o.years === 'number' && typeof o.months === 'number') {
      return `${o.years}-${String(o.months).padStart(2, '0')}`
    }
    return null
  }
  const s = String(v).trim()
  if (!s) return null
  // serial do Excel que chegou como texto (ex. "46204")
  if (/^\d+(?:[.,]\d+)?$/.test(s) && !s.includes('/')) {
    const porSerial = mesDeSerial(parseFloat(s.replace(',', '.')))
    if (porSerial) return porSerial
  }
  const m = MES_RE.exec(s)
  if (m) {
    const mes = parseInt(m[1], 10)
    const ano = parseInt(m[2], 10)
    if (mes >= 1 && mes <= 12) return `${ano}-${String(mes).padStart(2, '0')}`
  }
  // "12/2026", "12-2026", "dez/2026", "dezembro de 2026"
  const alt = /^(0?[1-9]|1[0-2])[-/](\d{4})$/.exec(s)
  if (alt) return `${alt[2]}-${String(parseInt(alt[1], 10)).padStart(2, '0')}`
  const extenso = /^([a-zç]{3,})[\s/-]*(\d{4})$/i.exec(
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim(),
  )
  if (extenso) {
    const meses: Record<string, string> = {
      jan: '01',
      janeiro: '01',
      fev: '02',
      fevereiro: '02',
      mar: '03',
      marco: '03',
      abr: '04',
      abril: '04',
      mai: '05',
      maio: '05',
      jun: '06',
      junho: '06',
      jul: '07',
      julho: '07',
      ago: '08',
      agosto: '08',
      set: '09',
      setembro: '09',
      out: '10',
      outubro: '10',
      nov: '11',
      novembro: '11',
      dez: '12',
      dezembro: '12',
    }
    const nome = extenso[1].toLowerCase()
    if (meses[nome]) return `${extenso[2]}-${meses[nome]}`
  }
  // "1º pagamento de dezembro/2026" etc.
  const deTexto = /(?:^|[^0-9])(0?[1-9]|1[0-2])\s*[/\-.]\s*(20\d{2})(?:[^0-9]|$)/.exec(s)
  if (deTexto) return `${deTexto[2]}-${String(parseInt(deTexto[1], 10)).padStart(2, '0')}`
  // fallback: dd/mm/yyyy ou yyyy-mm-dd — usa ano/mês como competência
  const iso = /^(\d{4})-(\d{2})/.exec(s)
  if (iso) return `${iso[1]}-${iso[2]}`
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (dmy) return `${dmy[3]}-${String(parseInt(dmy[2], 10)).padStart(2, '0')}`
  return null
}

function lerNumero(v: unknown): number {
  if (v == null || v === '') return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'boolean') return 0
  let s = String(v).trim()
  if (!s) return 0
  s = s.replace(/[R$\s]/g, '')
  if (s.includes(',')) {
    // formato brasileiro: . milhar, , decimal
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    // "1.234,00" já sem vírgula: pontos são milhar
    s = s.replace(/\./g, '')
  }
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

const CAMPOS: Record<string, keyof SalariosPlanilhaLinha> = {
  mespagto: 'mes_pagto',
  mespagamento: 'mes_pagto',
  mes: 'mes_pagto',
  registro: 'registro_loja',
  lojaatual: 'loja_atuante',
  lojaatuante: 'loja_atuante',
  nome: 'nome',
  salarioliquido: 'salario_liquido',
  liquido: 'salario_liquido',
  porfora: 'por_fora',
  comissoes: 'comissoes',
  vales: 'vales',
  adiantamento: 'adiantamento',
  '13salario': 'decimo_terceiro',
  decimoterceiro: 'decimo_terceiro',
  valetransporto: 'vale_transporte',
  valetranspo: 'vale_transporte',
  credpingo: 'cred_pingo',
  alimentacao: 'alimentacao',
  combustivel: 'combustivel',
}

export function parsePlanilhaSalarios(data: ArrayBuffer): {
  mes: string
  linhas: SalariosPlanilhaLinha[]
} {
  const wb = XLSX.read(data, { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) throw new Error('A planilha não tem abas com dados.')
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true })
  if (!rows.length) throw new Error('A planilha está vazia.')

  let headerIdx = -1
  let map: Record<string, number> = {}
  for (let i = 0; i < rows.length; i++) {
    const cells = (rows[i] || []).map((c) => NORMALIZAR(String(c ?? '')))
    const nomeCol = cells.findIndex((c) => c === 'nome')
    const registroCol = cells.findIndex((c) => c === 'registro')
    if (nomeCol >= 0 && registroCol >= 0) {
      headerIdx = i
      map = {}
      cells.forEach((c, idx) => {
        if (CAMPOS[c]) map[CAMPOS[c]] = idx
      })
      break
    }
  }
  if (headerIdx < 0)
    throw new Error('Não encontrei as colunas Mês pagto/Registro/Nome na planilha.')

  const linhas: SalariosPlanilhaLinha[] = []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || []
    const nome = String(row[map.nome] ?? '').trim()
    const registro = String(row[map.registro] ?? '').trim()
    if (!nome && !registro) continue // linha vazia
    if (/^total/i.test(nome) || /^total/i.test(registro)) continue

    const mesBruto = map.mes_pagto != null ? row[map.mes_pagto] : null
    const mes = lerMes(mesBruto)
    if (!mes)
      throw new Error(
        `Linha ${i + 1}: Mês pagto inválido ("${String(mesBruto ?? '')}") — esperado mm/aaaa.`,
      )

    const ler = (k: keyof SalariosPlanilhaLinha): number =>
      map[k] != null ? lerNumero(row[map[k]]) : 0
    const txt = (k: keyof SalariosPlanilhaLinha): string =>
      map[k] != null ? String(row[map[k]] ?? '').trim() : ''

    linhas.push({
      mes_pagto: mes,
      registro_loja: registro,
      loja_atuante: txt('loja_atuante') || registro,
      nome,
      salario_liquido: ler('salario_liquido'),
      por_fora: ler('por_fora'),
      comissoes: ler('comissoes'),
      vales: ler('vales'),
      adiantamento: ler('adiantamento'),
      decimo_terceiro: ler('decimo_terceiro'),
      vale_transporte: ler('vale_transporte'),
      cred_pingo: ler('cred_pingo'),
      alimentacao: ler('alimentacao'),
      combustivel: ler('combustivel'),
    })
  }

  if (!linhas.length)
    throw new Error('Nenhuma linha de colaborador encontrada abaixo do cabeçalho.')

  // mês dominante da planilha (o que a maioria das linhas aponta)
  const contagem: Record<string, number> = {}
  linhas.forEach((l) => (contagem[l.mes_pagto] = (contagem[l.mes_pagto] || 0) + 1))
  const mes = Object.entries(contagem).sort((a, b) => b[1] - a[1])[0][0]
  return { mes, linhas }
}

export function calcularPagamento(item: {
  salario_liquido: number
  por_fora: number
  comissoes: number
  vales: number
}): number {
  return round2(
    (item.salario_liquido || 0) + (item.por_fora || 0) + (item.comissoes || 0) - (item.vales || 0),
  )
}

export function calcularDespesa(item: SalarioMensalItem): number {
  return round2(
    calcularPagamento(item) +
      (item.vale_transporte || 0) +
      (item.cred_pingo || 0) +
      (item.alimentacao || 0) +
      (item.combustivel || 0) +
      (item.decimo_terceiro || 0),
  )
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}
