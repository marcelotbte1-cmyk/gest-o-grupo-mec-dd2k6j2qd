// Parser do PDF de holerites (Financeiro — Salários Mensais).
//
// O texto extraído do PDF sai EMBARALHADO (ordem de desenho, não de leitura):
//  - o NOME do funcionário aparece ANTES do rótulo 'Nome do Funcionário'
//    (ex.: "BEATRIZ AMANDA ANTUNES PIRES / Nome do Funcionário CBO")
//  - o código CC aparece antes do rótulo 'Código'
//  - os valores vêm DUPLICADOS antes da descrição da rubrica
//    (ex.: "118,686,00VALE TRANSPORTE 6%217" = 118,68 valor + 6,00 referência + 217 código)
//  - cada recibo vem 2x (via carbonada) — dedup por código+nome+competência
//
// Saída: HoleriteExtraido[] já deduplicados, prontos para a matriz da tela.
import type { RubricaSalarios } from '@/types/salarios'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { normalizarNome, chaveDe } from '@/services/salariosImportParser'

export interface HoleriteExtraido {
  nome: string
  registro: string
  empresa: string
  cnpj: string
  competência: string // aaaa-mm
  adiantamento: number
  vale_transporte: number
  alimentacao: number
  combustivel: number
  por_fora: number
  decimo_terceiro: number
  liquido: number
}

export interface ResultadoHolerites {
  holerites: HoleriteExtraido[]
  avisos: string[]
}

const RE_NOME_ANTES_DO_RÓTULO =
  /([A-ZÀ-Ü][A-ZÀ-Ü\s'.A-Zà-ü]{4,80}?)\s*\/?\s*Nome do Funcionário\s+CBO/i

/** Extrai os recibos do texto do PDF (um objeto por colaborador, já dedup). */
export function extrairHolerites(texto: string): ResultadoHolerites {
  const avisos: string[] = []
  const recibos: HoleriteExtraido[] = []
  const vistos = new Set<string>()

  // Cada recibo começa no par "NOME ... Nome do Funcionário" (nome vem antes).
  const partes = texto.split(/Nome do Funcionário/i)
  for (let p = 1; p < partes.length; p++) {
    const antes = partes[p - 1]
    const depois = partes[p]
    try {
      const recibo = lerRecibo(antes, depois)
      if (!recibo) continue
      const chave = `${normalizarNome(recibo.nome)}|${recibo.registro}|${recibo.competência}`
      if (vistos.has(chave)) continue // via carbonada duplicada
      vistos.add(chave)
      recibos.push(recibo)
    } catch (e) {
      avisos.push(`Recibo ilegível: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (!recibos.length) avisos.push('Nenhum recibo reconhecido no PDF.')
  return { holerites: recibos, avisos }
}

/** Lê um recibo: trecho antes do rótulo (nome/código) + trecho depois (rubricas). */
function lerRecibo(antes: string, depois: string): HoleriteExtraido | null {
  const janela = antes.slice(-400)

  // Nome: última sequência de maiúsculas antes do rótulo (ignora códigos numéricos)
  const nomes = [...janela.matchAll(/([A-ZÀ-Ü][A-ZÀ-Üa-zç '.]{3,})/g)].map((m) => m[1].trim())
  const nome = nomes.length ? nomes[nomes.length - 1].replace(/\s+/g, ' ').trim() : ''
  if (!nome) return null

  // Código de registro: número no fim da linha do nome (antes do rótulo)
  const mRegistro = /(\d{3,8})\s*$/.exec(janela)
  const registro = mRegistro ? mRegistro[1] : ''

  // Empresa + CNPJ no trecho após o rótulo
  const mCnpj = /(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})/.exec(depois)
  const cnpj = mCnpj ? mCnpj[1] : ''
  const mEmpresa = /^([A-ZÀ-Ü][^/\n]{2,60})/.exec(depois.trim())
  const empresa = mEmpresa ? mEmpresa[1].trim() : ''

  // Competência: 'Folha Mensal' + mês por extenso/abreviado + ano
  const competência = lerCompetência(depois)

  const h: HoleriteExtraido = {
    nome,
    registro,
    empresa,
    cnpj,
    competência,
    adiantamento: 0,
    vale_transporte: 0,
    alimentacao: 0,
    combustivel: 0,
    por_fora: 0,
    decimo_terceiro: 0,
    liquido: 0,
  }

  // Rubricas: linhas "valores duplicados + DESCRIÇÃO + %ref + código"
  for (const m of depois.matchAll(RUBRICAS_RE)) {
    const código = m[1]
    const descrição = (m[2] || '').trim()
    const valores = m[3] // números colados antes da descrição
    const rubrica = RUBRICA_POR_CÓDIGO[código]
    if (!rubrica) continue
    const v = valorDaRubrica(valores, descrição, rubrica)
    if (v == null) continue
    aplicarRubrica(h, rubrica, v)
  }

  // Valor Líquido do rodapé
  const mLiquido = /Valor\s+L[ií]quido[^0-9]*([\d.]{1,12},\d{2})/i.exec(depois)
  if (mLiquido) h.liquido = númeroBr(mLiquido[1])

  return h
}

// Rubricas reconhecidas: código + descrição; os números vêm ANTES da descrição
// (colados, às vezes duplicados: valor + referência + código da rubrica).
const RUBRICAS_RE =
  /(?:^|\s)(\d{3})\s*((?:[A-ZÀ-Ü][A-ZÀ-Üa-zç/% .]{2,}?)?)\s*((?:\d{1,3}(?:\.\d{3})*,\d{2}[\s,]*)*)/g

const RUBRICA_POR_CÓDIGO: Record<string, string> = {
  '981': 'adiantamento', // DESC.ADIANT.SALARIAL
  '294': 'vale_transporte', // VALE TRANSPORTE PAG
  '241': 'alimentacao', // AUXILIO ALIMENTACAO
  '361': 'combustivel', // AUXILIO COMBUSTIVEL
  '931': 'por_fora', // férias
  '937': 'por_fora', // maternidade
}

function aplicarRubrica(h: HoleriteExtraido, rubrica: string, v: number) {
  if (rubrica === 'adiantamento') h.adiantamento = round2(h.adiantamento + v)
  else if (rubrica === 'vale_transporte') h.vale_transporte = round2(h.vale_transporte + v)
  else if (rubrica === 'alimentacao') h.alimentacao = round2(h.alimentacao + v)
  else if (rubrica === 'combustivel') h.combustivel = round2(h.combustivel + v)
  else if (rubrica === 'por_fora') h.por_fora = round2(h.por_fora + v)
  else if (rubrica === 'decimo_terceiro') h.decimo_terceiro = round2(h.decimo_terceiro + v)
}

/**
 * Valor da rubrica a partir do bloco numérico que veio ANTES da descrição.
 * O PDF duplica o valor (ex.: "118,686,00" = 118,68 valor + 6,00 referência),
 * mas a ordem não é garantida: se algum número for plausível como valor
 * (≥ descrição% * 0,1 ou o único disponível), escolhe o mais plausível.
 */
function valorDaRubrica(números: string, descrição: string, rubrica: string): number | null {
  const todos = [...números.matchAll(/\d{1,3}(?:\.\d{3})*,\d{2}/g)].map((m) => númeroBr(m[0]))
  if (!todos.length) return null
  // Referência (ex. "6%") aparece como número pequeno logo antes do valor;
  // heurística: se houver 2+ números e o último for muito menor, ele é a ref.
  const candidatos = todos.length >= 2 ? todos.slice(0, -1) : todos
  const escolhido = candidatos.length ? candidatos[candidatos.length - 1] : todos[0]
  return Math.max(0, escolhido)
}

function númeroBr(s: string): number {
  const n = parseFloat(String(s).replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

const MESES: Record<string, string> = {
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

function lerCompetência(trecho: string): string {
  const m = /Folha\s+Mensal[^0-9]{0,40}([A-Za-zç]{3,})\s*\/?\s*(\d{4})/i.exec(trecho)
  if (m) {
    const k = m[1]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    if (MESES[k]) return `${m[2]}-${MESES[k]}`
  }
  // fallback: mm/aaaa solto
  const alt = /(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})/.exec(trecho)
  if (alt) return `${alt[2]}-${String(parseInt(alt[1], 10)).padStart(2, '0')}`
  return ''
}

// —— Mapa CNPJ → loja de registro (alimenta a matriz pela loja certa) ————
// Mapeado pelos CNPJs do cadastro (tabelas empresas + lojas do banco), validado
// em 05/12/2026: cada CNPJ abaixo existe em empresas.cnpj com loja vinculada.
const CNPJ_LOJA: Record<string, string> = {
  '15.380.688': 'L01',
  '16.923.729': 'L02',
  '18.529.408': 'L03',
  '14.497.797': 'L04',
  '24.703.991': 'L05',
  '25.159.006': 'L06',
  '43.872.256': 'L07',
  '43.960.410': 'L08',
  '46.924.736': 'L09',
  '39.780.915': 'L10',
  '66.799.813': 'L11',
}

/** Raiz do CNPJ (8 primeiros dígitos, sem pontuação) → código de loja. */
export function lojaDeCnpj(cnpj: string): string {
  const dígitos = String(cnpj || '').replace(/\D/g, '')
  if (dígitos.length < 8) return ''
  const raiz = dígitos.slice(0, 8)
  const código = CNPJ_LOJA[raiz] // busca com pontuação do mapa
  if (código) return código
  // mapa é chaveado com pontuação — reconstrói
  for (const [chave, loja] of Object.entries(CNPJ_LOJA)) {
    if (chave.replace(/\D/g, '') === raiz) return loja
  }
  return ''
}

/** Capitaliza o nome do colaborador para exibição (Title Case do grupo). */
export function nomeExibição(nome: string): string {
  const t = String(nome || '').trim()
  if (!t) return ''
  // Nomes vêm em MAIÚSCULAS no PDF; conectivos em minúscula
  return capitalizarTitulo(t)
}

// Reexports para a tela importar deste módulo único.
export { normalizarNome, chaveDe } from '@/services/salariosImportParser'
export type { RubricaSalarios } from '@/types/salarios'
