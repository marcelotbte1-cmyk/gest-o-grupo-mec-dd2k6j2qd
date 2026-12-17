// Parser do PDF de holerites (Financeiro — Salários Mensais).
//
// O texto extraído do PDF sai EMBARALHADO (ordem de desenho, não de leitura):
//  - o NOME do funcionário aparece ANTES do rótulo 'Nome do Funcionário'
//    (ex.: "BEATRIZ AMANDA ANTUNES PIRES / Nome do Funcionário CBO")
//  - o código do colaborador vem na linha antes do nome ('162 Código')
//  - razão social + CNPJ vêm antes do bloco do recibo
//  - a competência vem como 'Folha Mensal Novembro de 2026'
//  - os valores vêm DUPLICADOS antes da descrição da rubrica
//    (ex.: "118,686,00VALE TRANSPORTE 6%217" = 118,68 valor + 6,00 referência + 217 código)
//  - cada recibo vem 2x (via carbonada) — dedup por código+nome+competência
//
// TRAVA DE RAZÃO SOCIAL (layout CACAUS): o nome do funcionário NUNCA é uma
// linha com LTDA/ME/CNPJ/razão social. Se a extração devolver uma chave de
// empresa, a página é tratada como falha de parse (nome vazio) — o chamador
// manda a página para 'ilegíveis' com motivo em vez de criar um bloco falso.
//
// Saída: HoleriteExtraido[] já deduplicados, prontos para a matriz da tela.
import type { RubricaSalarios } from '@/types/salarios'
import type { Colaborador, Loja } from '@/types'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { normalizarNome } from '@/services/salariosImportParser'
import { obterPdfJs, obterPDFLib } from '@/lib/pdfLibLoader'
import {
  ErroWorkerPdf,
  LeitorPdfSeguro,
  TIMEOUT_ABERTURA_MS,
  TIMEOUT_PADRAO_PAGINA_MS,
  cederThread,
  comTimeout,
} from '@/lib/pdfLeituraSegura'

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

const MESES_COMPETENCIA: Record<string, string> = {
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

const chaveMês = (palavra: string): string => {
  const k = String(palavra || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  return MESES_COMPETENCIA[k] || ''
}

/**
 * Competência aaaa-mm a partir do texto da página. ORDEM DE PRIORIDADE:
 *  1. título 'Folha Mensal — <Mês> de <Ano>' (fonte certa, existe em toda folha);
 *  2. 'Folha Mensal ... mm/aaaa';
 *  3. rótulo 'Competência: mm/aaaa';
 *  4. '<Mês> de <Ano>' do bloco de identificação ('13o. Integral Dezembro de
 *     2026', 'Adiantamento Dezembro de 2026');
 *  5. mm/aaaa solto.
 * A expressão '<Mês> de <Ano>' vem ANTES do mm/aaaa solto porque nas folhas de
 * 13º/adiantamento NÃO há título 'Folha Mensal' — e o primeiro mm/aaaa do texto
 * é a data de ADMISSÃO ('Admissão: 20/11/2025' gravava competência 2025-11,
 * bug de nov/2026: Joyce, Mariana, Joice). Nunca extrair competência da admissão.
 */
export function extrairCompetenciaDeTexto(s: string): string {
  const t = String(s || '')

  const mFolha = /Folha\s+Mensal[^0-9]{0,40}([A-Za-zÀ-ü]{3,})\s*(?:de)?\s*\/?\s*(\d{4})/i.exec(t)
  if (mFolha) {
    const mm = chaveMês(mFolha[1])
    if (mm) return `${mFolha[2]}-${mm}`
  }

  const mFolhaNum = /Folha\s+Mensal[^0-9]{0,60}(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})/i.exec(t)
  if (mFolhaNum) return `${mFolhaNum[2]}-${String(parseInt(mFolhaNum[1], 10)).padStart(2, '0')}`

  const mRot = /Compet[êe]nci[ai][^0-9]{0,10}(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})/i.exec(t)
  if (mRot) return `${mRot[2]}-${String(parseInt(mRot[1], 10)).padStart(2, '0')}`

  const reMesAno = /\b([A-Za-zÀ-ü]{3,})\s*(?:de)?\s*[\s/-]*(20\d{2})\b/g
  let m: RegExpExecArray | null
  while ((m = reMesAno.exec(t)) !== null) {
    const mm = chaveMês(m[1])
    if (mm) return `${m[2]}-${mm}`
  }

  const mMes = /\b(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})\b/.exec(t)
  if (mMes) return `${mMes[2]}-${String(parseInt(mMes[1], 10)).padStart(2, '0')}`

  return ''
}

export interface ResultadoHolerites {
  holerites: HoleriteExtraido[]
  avisos: string[]
}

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

/**
 * Lê um recibo: trecho ANTES do rótulo (nome/código/empresa) + trecho DEPOIS
 * (rubricas e rodapé). Posições do layout real do PDF:
 *  - razão social + CNPJ vêm antes do bloco do recibo;
 *  - o código do colaborador vem na linha antes do nome ('162 Código');
 *  - o NOME vem logo antes do rótulo 'Nome do Funcionário';
 *  - 'Folha Mensal' + 'Novembro de 2026' dá a competência;
 *  - os VALORES das rubricas vêm DUPLICADOS antes da descrição
 *    ('118,686,00VALE TRANSPORTE 6%217' = 118,68 valor + 6,00 ref + 217 código).
 * Nome que casar com razão social/CNPJ = falha de parse → recibo nulo.
 */
function lerRecibo(antes: string, depois: string): HoleriteExtraido | null {
  const janela = antes.slice(-400)

  const RE_CNPJ = /(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})/
  const mCnpj = RE_CNPJ.exec(janela) || RE_CNPJ.exec(depois)
  const cnpj = mCnpj ? mCnpj[1] : ''
  const empresa = mCnpj ? razaoAntesDe(janela, mCnpj[0]) || razaoAntesDe(depois, mCnpj[0]) : ''

  const nome = nomeFuncionarioDeTexto(janela, empresa, limparCnpj(cnpj))
  if (!nome) return null

  // Código do colaborador: linha ANTES do nome, seguido do rótulo 'Código'
  // (ex.: "162 Código"); fallbacks: 'CC: 0012' ou número no fim da janela.
  let registro = ''
  const mCodAntes = /(\d{1,8})\s*C[óo]digo\b/i.exec(janela)
  if (mCodAntes) registro = mCodAntes[1]
  if (!registro) {
    const mCC = /CC:?\s*(\d{1,6})/.exec(janela)
    if (mCC) registro = mCC[1]
  }
  if (!registro) {
    const mFim = /(\d{3,8})\s*$/.exec(janela)
    if (mFim) registro = mFim[1]
  }

  // Competência: 'Folha Mensal / Novembro de 2026' (pode vir antes ou depois do nome).
  const competência = extrairCompetenciaDeTexto(depois) || extrairCompetenciaDeTexto(janela)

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

  // Rubricas: linhas "VALORES duplicados + DESCRIÇÃO + %ref + código"
  // (ex.: "118,686,00VALE TRANSPORTE 6%217").
  for (const m of depois.matchAll(RUBRICAS_RE)) {
    const valores = m[1] // números colados ANTES da descrição
    const descrição = (m[2] || '').trim()
    let rubrica = ''
    for (const [re, r] of RUBRICA_POR_PALAVRA) {
      if (re.test(descrição)) {
        rubrica = r
        break
      }
    }
    if (
      !rubrica &&
      !/TOTAL|L[IÍ]QUIDO|BASE|VENCIMENTO|DESCONTO|PROVENTO|C[ÁA]LCULO/i.test(descrição)
    ) {
      // fallback: código da rubrica logo após a descrição ('6%217', '%217', ' 217')
      const cauda = depois.slice(m.index + m[0].length, m.index + m[0].length + 10)
      const mCod = /^\s*(?:\d{0,3}\s*%)?\s*(\d{3})(?![\d,.])/.exec(cauda)
      if (mCod) rubrica = RUBRICA_POR_CÓDIGO[mCod[1]] || ''
    }
    if (!rubrica) continue
    const v = valorDaRubrica(valores)
    if (v == null) continue
    aplicarRubrica(h, rubrica, v)
  }

  // Valor Líquido do rodapé
  const mLiquido = /(?:Valor\s+)?L[ií]quido[^0-9]*([\d.]{1,12},\d{2})/i.exec(depois)
  if (mLiquido) h.liquido = númeroBr(mLiquido[1])

  return h
}

/** Última sequência de maiúsculas ANTES do CNPJ = razão social (PDF embaralhado). */
function razaoAntesDe(texto: string, cnpj: string): string {
  const idx = String(texto || '').indexOf(cnpj)
  if (idx <= 0) return ''
  const prev = texto.slice(0, idx)
  const runs = [...prev.matchAll(/([A-ZÀ-Ü][A-ZÀ-Ü0-9 .,&/-]{7,100})/g)].map((m) => m[1])
  for (let i = runs.length - 1; i >= 0; i--) {
    const cand = runs[i].split(/\s+CNPJ\b/i)[0].trim()
    if (/\bRECIBO\b|\bPAGAMENTO\b|\bFOLHA\b|\bCNPJ\b/i.test(cand)) continue
    if (cand.length >= 4) return cand
  }
  return ''
}

// Rubricas: o PDF desenha os VALORES ANTES da descrição, colados e duplicados
// (ex.: "118,686,00VALE TRANSPORTE 6%217" = valor 118,68 + referência 6,00 +
// código 217 no fim). Captura o bloco numérico seguido da descrição.
const RUBRICAS_RE = /((?:\d{1,3}(?:\.\d{3})*,\d{2}){1,3})\s*([A-ZÀ-Ü][^0-9\n]{1,60})/g

// Identificação da rubrica pela DESCRIÇÃO (os códigos variam entre folhas —
// o VALE TRANSPORTE já apareceu como 294 e como 217).
const RUBRICA_POR_PALAVRA: Array<[RegExp, string]> = [
  [/ADIANT/i, 'adiantamento'],
  [/VALE\s*TRANSP/i, 'vale_transporte'],
  [/ALIMENT/i, 'alimentacao'],
  [/COMBUST/i, 'combustivel'],
  [/F[ÉE]RIAS/i, 'por_fora'],
  [/MATERNIDADE/i, 'por_fora'],
  [/POR\s*FORA/i, 'por_fora'],
  [/D[ÉE]CIMO/i, 'decimo_terceiro'],
]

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
 * O PDF duplica o número e o VALOR vem primeiro (ex.: "118,686,00" =
 * 118,68 valor + 6,00 referência — a ref também reaparece como "6%").
 */
function valorDaRubrica(números: string): number | null {
  const todos = [...números.matchAll(/\d{1,3}(?:\.\d{3})*,\d{2}/g)].map((m) => númeroBr(m[0]))
  if (!todos.length) return null
  return Math.max(0, todos[0])
}

function númeroBr(s: string): number {
  const n = parseFloat(String(s).replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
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

// ===== Helpers de normalização e matching (tela Salários + modal RH) =======

export interface EmpresaBase {
  id: string
  razao_social?: string
  nome_fantasia?: string
  cnpj?: string
}

// Lojas "virtuais" do cadastro (lojas.codigo CANAIS / RET no banco)
export const LOJA_ID_CANAIS_VIRTUAL = 'lasdb60j4uujslt'
export const LOJA_ID_RETAGUARDA_VIRTUAL = 'bu6xg2jtq1br3x6'

/** Minúsculas, sem acentos, espaços colapsados — mantém espaços entre palavras. */
export function normalizarTexto(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Só dígitos ('' quando vazio/nulo). */
export function limparCnpj(s: string | null | undefined): string {
  return String(s || '').replace(/\D/g, '')
}

/** Só dígitos ('' quando vazio/nulo). */
export function limparCpf(s: string | null | undefined): string {
  return String(s || '').replace(/\D/g, '')
}

/** Remove rótulos colados ao nome vindo do PDF ('Código', 'CC: 170', 'Nome do Funcionário', 'Cargo...'). */
export function limparNomeExtraido(s: string): string {
  let t = String(s || '')
  t = t.replace(/Nome do Funcion[áa]ri(o)?\s*:?/gi, ' ')
  t = t.replace(/\bC[óo]digo\b\s*:?/gi, ' ')
  t = t.replace(/\bCC\s*:?\s*\d{0,6}\b/gi, ' ')
  t = t.split(/\s+Cargo\b/i)[0]
  t = t.split(/\s+CBO\b/i)[0]
  t = t.replace(/^[^A-Za-zÀ-ü]+/, '').replace(/[^\sA-Za-zÀ-ü.']+\s*$/, '')
  return t.replace(/\s+/g, ' ').trim()
}

export function distanciaLevenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  let anterior = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i++) {
    const atual = [i]
    for (let j = 1; j <= n; j++) {
      atual[j] = Math.min(
        anterior[j] + 1,
        atual[j - 1] + 1,
        atual[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    anterior = atual
  }
  return anterior[n]
}

/** 1 = idênticos (normalizados); decai com a distância de Levenshtein. */
export function similaridadeTexto(a: string, b: string): number {
  const x = normalizarTexto(a)
  const y = normalizarTexto(b)
  if (!x || !y) return 0
  if (x === y) return 1
  const d = distanciaLevenshtein(x, y)
  return Math.max(0, 1 - d / Math.max(x.length, y.length))
}

/** Razão social em minúsculas, sem acentos e sem sufixos societários. */
export function normalizarRazaoSocial(s: string): string {
  return normalizarTexto(s)
    .replace(/\b(ltda|me|mei|eireli|s\/?a|s\.a\.|epp|ltada)\b\.?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Layout CACAUS (e qualquer folha empresarial): a RAZÃO SOCIAL nunca é nome de
// pessoa. Sufixos societários isolados ou CNPJ na linha = chave de empresa.
export const RE_CHAVE_EMPRESA =
  /\b(ltda|ltda\.|me|mei|eireli|s\.a\.|s\/a|epp)\b\.?|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14}/i

/** true quando o texto lido é razão social/CNPJ (falha de parse), não funcionário. */
export function nomePareceEmpresa(s: string): boolean {
  const t = String(s || '').trim()
  if (!t) return false
  if (RE_CHAVE_EMPRESA.test(t)) return true
  // 'Comercio de Produtos Alimenticios' sem sufixo também é empresa: palavras
  // típicas de razão social em maiúsculas compõem o nome inteiro lido.
  const palavras = t.split(/\s+/).filter(Boolean)
  const empresas =
    /(comercio|comércio|industria|indústria|distribuidora|alimenticios|alimentícios|produtos|empreendimentos|participacoes|participações)/i
  return palavras.length >= 3 && empresas.test(t)
}

/** true quando o nome extraído é a razão social/CNPJ da própria página. */
export function eChaveDeEmpresa(nome: string, razaoSocial?: string, cnpj?: string): boolean {
  if (nomePareceEmpresa(nome)) return true
  const n = normalizarTexto(nome)
  if (!n) return false
  if (razaoSocial && n === normalizarRazaoSocial(razaoSocial)) return true
  if (cnpj && limparCnpj(nome).length >= 14) return true
  return false
}

// Rótulos de cabeçalho que também aparecem como sequências de maiúsculas na
// janela antes do rótulo do nome — nunca são nome de pessoa.
const RE_ROTULO_CAIXA_ALTA =
  /\b(RECIBO|PAGAMENTO|FOLHA|CNPJ|SAL[ÁA]RIO|MENSAL|EMPREGADO|EMPREGADOR|VIA|C[ÓO]DIGO|CARGO|CBO|TOTAL|L[IÍ]QUIDO|DESCONTO|VENCIMENTO|PROVENTO)\b/

// Sequência de maiúsculas (nome de pessoa no PDF): 2+ palavras, só letras,
// sem dígito e sem rótulo de cabeçalho. Razão social/CNPJ são rejeitados
// adiante por eChaveDeEmpresa (compara com a razão social da própria página).
function éCandidatoPessoa(t: string): boolean {
  const s = String(t || '').trim()
  if (s.length < 4 || s.length > 80) return false
  if (/\d/.test(s)) return false
  if (RE_ROTULO_CAIXA_ALTA.test(s)) return false
  const palavras = s.split(/\s+/).filter((w) => /^[A-ZÀ-Ü']['A-ZÀ-Ü'.]*$/.test(w))
  return palavras.length >= 2 && palavras.join(' ').length >= 4
}

/**
 * Nome do funcionário a partir da janela de texto ANTES do rótulo
 * 'Nome do Funcionário'. Pega as sequências de MAIÚSCULAS da janela e escolhe,
 * da ÚLTIMA para a primeira (a mais próxima do rótulo), a primeira que seja
 * candidato a pessoa — NUNCA uma linha de razão social/CNPJ (layout CACAUS).
 * Sem candidato válido → '' (página vira falha de parse no chamador).
 */
export function nomeFuncionarioDeTexto(janela: string, razão?: string, cnpj?: string): string {
  const runs = [...String(janela || '').matchAll(/([A-ZÀ-Ü][A-ZÀ-Ü\s'.]{2,})/g)].map((m) =>
    limparNomeExtraido(m[1]),
  )
  for (let i = runs.length - 1; i >= 0; i--) {
    const cand = runs[i]
    if (!éCandidatoPessoa(cand)) continue
    if (eChaveDeEmpresa(cand, razão, cnpj)) continue
    return cand
  }
  return ''
}

export interface MetaPaginaHolerite {
  pagina: number
  nomeFuncionario: string
  codigoFuncionario: string
  razaoSocial: string
  cargo: string
  cnpj: string
  competencia: string // aaaa-mm
  via: number
}

/** Metadados de UMA página de holerite (texto do PDF, embaralhado ou não). */
export function extrairMetadadosPaginaHolerite(texto: string, pag: number): MetaPaginaHolerite {
  const t = String(texto || '')
  const base: MetaPaginaHolerite = {
    pagina: pag,
    nomeFuncionario: '',
    codigoFuncionario: '',
    razaoSocial: '',
    cnpj: '',
    competencia: extrairCompetenciaDeTexto(t),
    cargo: '',
    via: 0,
  }

  const mCnpj = /CNPJ:?\s*([\d./-]{14,20})/i.exec(t) || /(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/.exec(t)
  if (mCnpj) base.cnpj = limparCnpj(mCnpj[1])

  const mRazaoRot = /Raz[ãa]o\s+Social:?\s*([^\n]{3,100})/i.exec(t)
  if (mRazaoRot) {
    base.razaoSocial = mRazaoRot[1].trim()
  } else {
    // Layout embaralhado: razão social + CNPJ vêm ANTES do bloco do recibo.
    base.razaoSocial = mCnpj ? razaoAntesDe(t, mCnpj[0]) : ''
    if (!base.razaoSocial) {
      const lim = mCnpj ? t.indexOf(mCnpj[0]) : t.length
      const mEmp = /([A-ZÀ-Ü][A-ZÀ-Ü0-9 .,&/-]{8,100})/.exec(t.slice(0, lim))
      if (mEmp) {
        base.razaoSocial = mEmp[1].split(/\s+RECIBO\b/i)[0].trim()
      }
    }
  }

  // Nome: sequências de maiúsculas ANTES do rótulo (da última para a primeira,
  // sempre descartando razão social/CNPJ); depois depois do rótulo; por último
  // colado ao 'CC: 0012'.
  const idxRótulo = t.search(/Nome do Funcion[áa]ri/i)
  if (idxRótulo >= 0) {
    base.nomeFuncionario = nomeFuncionarioDeTexto(
      t.slice(0, idxRótulo),
      base.razaoSocial,
      base.cnpj,
    )
  }
  if (!base.nomeFuncionario) {
    const mRot = /Nome do Funcion[áa]rio:?\s*([A-ZÀ-Ü][A-Za-zÀ-ü'. ]{2,60})/.exec(t)
    if (mRot) {
      const cand = limparNomeExtraido(mRot[1].trim())
      if (!eChaveDeEmpresa(cand, base.razaoSocial, base.cnpj)) base.nomeFuncionario = cand
    }
  }
  const mCc = /CC:?\s*(\d{1,6})\s+([A-ZÀ-Ü][A-ZÀ-Üa-zç'. ]{2,60})/.exec(t)
  if (mCc) {
    base.codigoFuncionario = mCc[1]
    if (!base.nomeFuncionario) {
      const cand = limparNomeExtraido(mCc[2])
      if (!eChaveDeEmpresa(cand, base.razaoSocial, base.cnpj)) base.nomeFuncionario = cand
    }
  }
  if (!base.codigoFuncionario) {
    // Layout embaralhado: o código vem na linha ANTES do nome ('162 Código').
    const mCodAntes = /(\d{1,6})\s*C[óo]digo\b/i.exec(t)
    if (mCodAntes) base.codigoFuncionario = mCodAntes[1]
  }
  if (!base.codigoFuncionario) {
    const mCod = /C[óo]digo\s*(?:do\s*Funcion[áa]rio)?\s*:?\s*(\d{1,6})/i.exec(t)
    if (mCod) base.codigoFuncionario = mCod[1]
  }

  const mCargo = /Cargo:?\s*([A-Za-zÀ-ü0-9 .-]{2,60}?)(?=\s+CBO\b|\s+Sal[áa]rio\b|$)/i.exec(t)
  if (mCargo) base.cargo = mCargo[1].trim()

  const mVia = /(\d)\s*[ªao°]?\s*Via\b/i.exec(t)
  if (mVia) base.via = parseInt(mVia[1], 10)

  return base
}

/** Casa o colaborador ativo por CPF (quando informado) e depois pelo nome normalizado. */
export function casarColaboradorPorNome(
  nomeSujo: string,
  colaboradores: Colaborador[],
  cpf?: string,
): Colaborador | null {
  const cpfLimpo = limparCpf(cpf)
  if (cpfLimpo) {
    const porCpf = colaboradores.find((c) => limparCpf(c.cpf) === cpfLimpo)
    if (porCpf) return porCpf
  }
  const alvo = normalizarTexto(limparNomeExtraido(nomeSujo))
  if (!alvo) return null
  const ativos = colaboradores.filter((c) => (c.situacao || '').toLowerCase() !== 'inativo')
  let melhor: { c: Colaborador; nota: number } | null = null
  for (const c of ativos) {
    const cand = normalizarTexto(c.nome_completo)
    if (!cand) continue
    let nota = 0
    if (cand === alvo) nota = 1
    else {
      const sim = similaridadeTexto(alvo, cand)
      if (sim > 0.85) nota = sim
      else if (sim > 0.6) nota = sim * 0.5
    }
    if (nota > (melhor?.nota ?? 0)) melhor = { c, nota }
  }
  return melhor && melhor.nota >= 0.6 ? melhor.c : null
}

/**
 * Confirma que o nome lido no PDF corresponde ao nome do colaborador.
 * Tolerante: normaliza acentos/caixa, aceita nome incompleto (o PDF às vezes
 * traz só primeiros nomes) e tolera 1 caractere de diferença por palavra via
 * similaridade ≥ 0,8. Só NÃO bate quando são pessoas claramente diferentes.
 */
export function nomeBateComColaborador(nomeLido: string, nomeColaborador: string): boolean {
  const a = normalizarTexto(limparNomeExtraido(nomeLido))
  const b = normalizarTexto(nomeColaborador)
  if (!a || !b) return false
  if (a === b) return true
  // PDF às vezes traz só o primeiro nome — aceita prefixo por palavra inteira
  const palavrasA = a.split(' ')
  const palavrasB = b.split(' ')
  if (
    palavrasA.length <= palavrasB.length &&
    a === palavrasB.slice(0, palavrasA.length).join(' ')
  ) {
    return true
  }
  const sim = similaridadeTexto(a, b)
  return sim >= 0.8
}

/** Loja da empresa do holerite: CNPJ → empresas.cnpj → lojas.empresa_id; fallback pelo mapa. */
export function casarLojaPorEmpresa(
  razao: string,
  cnpj: string,
  empresas: EmpresaBase[],
  lojas: Loja[],
): { loja: Loja | null; empresa: EmpresaBase | null } {
  const cnpjLimpo = limparCnpj(cnpj)
  let empresa: EmpresaBase | null = null
  if (cnpjLimpo) {
    empresa = empresas.find((e) => limparCnpj(e.cnpj) === cnpjLimpo) || null
  }
  if (!empresa && razao) {
    const r = normalizarRazaoSocial(razao)
    if (r) {
      empresa =
        empresas.find((e) => {
          const n = normalizarRazaoSocial(e.razao_social || e.nome_fantasia || '')
          return !!n && (n === r || n.includes(r) || r.includes(n))
        }) || null
    }
  }
  if (empresa) {
    const loja = lojas.find((l) => l.empresa_id === empresa!.id) || null
    if (loja) return { loja, empresa }
  }
  const código = lojaDeCnpj(cnpj)
  if (código) {
    const alvo = númeroDoCódigo(código)
    const loja = lojas.find((l) => númeroDoCódigo(l.codigo) === alvo) || null
    if (loja) return { loja, empresa }
  }
  return { loja: null, empresa }
}

function númeroDoCódigo(c: string | undefined): number | null {
  const m = /(\d+)/.exec(String(c || ''))
  return m ? parseInt(m[1], 10) : null
}

/** Casa a loja pelo nome/código escrito na planilha ou no PDF ('Escritório' → RET). */
export function casarLojaPorNome(nome: string, lojas: Loja[]): Loja | null {
  const alvo = normalizarTexto(nome)
  if (!alvo) return null
  if (/^(escritorio|esc|retaguarda|ret|matriz)$/.test(alvo)) {
    return lojas.find((l) => /^ret$/.test(normalizarTexto(l.codigo || ''))) || null
  }
  const alvoNum = númeroDoCódigo(alvo)
  return (
    lojas.find(
      (l) =>
        normalizarTexto(l.nome) === alvo ||
        normalizarTexto(l.codigo || '') === alvo ||
        (alvoNum != null && númeroDoCódigo(l.codigo) === alvoNum),
    ) || null
  )
}

// ===== Fatiamento do PDF consolidado (modal RH → um holerite por colaborador) ===

export interface BlocoHoleriteConsolidado {
  idTemp: string
  paginasIndices: number[]
  arquivoPdf: File
  nomeFuncionario: string
  codigoFuncionario: string
  razaoSocial: string
  cargo: string
  cnpj: string
  competencia: string
  colaboradorSugerido: Colaborador | null
  colaboradorIdEscolhido: string | null
  lojaIdEscolhida: string | null
}

export async function fatiarPdfConsolidado(opts: {
  arquivoConsolidado: File
  competenciaFallback: string
  colaboradores: Colaborador[]
  empresas: EmpresaBase[]
  lojas: Loja[]
  onProgresso?: (msg: string) => void
}): Promise<BlocoHoleriteConsolidado[]> {
  const { arquivoConsolidado, competenciaFallback, colaboradores, empresas, lojas, onProgresso } =
    opts
  const pdfjs = await obterPdfJs()
  const PDFLib = await obterPDFLib()

  onProgresso?.('Lendo páginas do PDF consolidado...')
  const buffer = await arquivoConsolidado.arrayBuffer()
  // Mesma proteção da tela /salarios (pdfLeituraSegura): abertura com tempo,
  // página com tempo, cedência de thread e progresso — o modal de RH não
  // congela; timeout destrói e reabre sem worker; 5 seguidos abortam.
  const pdf: any = await comTimeout(
    pdfjs.getDocument({ data: buffer.slice(0) }).promise,
    TIMEOUT_ABERTURA_MS,
  )
  const leitor = new LeitorPdfSeguro(pdf, () =>
    comTimeout(
      pdfjs.getDocument({
        data: buffer.slice(0),
        disableWorker: true,
        isEvalSupported: false,
      }).promise,
      TIMEOUT_ABERTURA_MS,
    ),
  )
  const lerPáginaConsolidado = async (doc: any, i: number): Promise<string> => {
    const page = await doc.getPage(i)
    const tc = await comTimeout(Promise.resolve(page.getTextContent()), TIMEOUT_PADRAO_PAGINA_MS)
    return tc.items.map((it: any) => (it.str ? it.str : '')).join(' ')
  }

  const porChave = new Map<string, { pags: number[]; meta: MetaPaginaHolerite }>()
  const totalConsolidado = pdf.numPages
  for (let i = 1; i <= totalConsolidado; i++) {
    onProgresso?.(`Lendo página ${i} de ${totalConsolidado}...`)
    // Cede a thread: a UI do modal respira e o progresso aparece.
    await cederThread()
    let texto: string
    try {
      texto = await leitor.ler(i, lerPáginaConsolidado)
    } catch (erroLeitura) {
      // Worker morto de vez: aborta com erro claro (não varre o resto).
      if (erroLeitura instanceof ErroWorkerPdf) throw erroLeitura
      onProgresso?.(`Página ${i}: erro de leitura — ignorada.`)
      continue
    }
    const meta = extrairMetadadosPaginaHolerite(texto, i)
    if (!meta.nomeFuncionario) {
      // Falha de parse (inclui nome lido como razão social/CNPJ): página
      // ignorada, nunca vira bloco com nome de empresa.
      if (meta.cnpj || /Nome do Funcion[áa]ri/i.test(texto)) {
        onProgresso?.(
          `Página ${i}: nome do funcionário ilegível (a página não trouxe um nome válido) — ignorada.`,
        )
      }
      continue
    }
    // vias carbonadas: mesma chave código|nome|competência viram um bloco só
    const chave = `${meta.codigoFuncionario}|${normalizarTexto(meta.nomeFuncionario)}|${meta.competencia}`
    const existente = porChave.get(chave)
    if (existente) existente.pags.push(i)
    else porChave.set(chave, { pags: [i], meta })
  }

  const grupos = Array.from(porChave.values())
  onProgresso?.(`Fatiando ${grupos.length} holerite(s)...`)
  const srcDoc = await PDFLib.PDFDocument.load(buffer.slice(0))

  const blocos: BlocoHoleriteConsolidado[] = []
  // O pdf do leitor pode ter sido reaberto (recuperação) — use o total dele.
  const numPagesFinal = leitor.documento?.numPages ?? pdf.numPages
  for (const g of grupos) {
    const meta = g.meta
    let arquivo: File
    if (g.pags.length === numPagesFinal) {
      arquivo = arquivoConsolidado
    } else {
      const novo = await PDFLib.PDFDocument.create()
      const páginas = await novo.copyPages(
        srcDoc,
        g.pags.map((p) => p - 1),
      )
      páginas.forEach((p: any) => novo.addPage(p))
      const bytes = await novo.save()
      const slug =
        limparNomeExtraido(meta.nomeFuncionario)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'holerite'
      arquivo = new File([bytes as BlobPart], `${slug}-${g.pags[0]}.pdf`, {
        type: 'application/pdf',
      })
    }

    const candidato = casarColaboradorPorNome(meta.nomeFuncionario, colaboradores)
    // Conferência de segurança: o NOME lido no bloco do recibo tem que ser o do
    // colaborador vinculado (caso real: bloco da Flavia Talita/L11 vinculado e
    // assinado como Vinicius/L02). Nome não bate → vai para Não identificados.
    const colaborador =
      candidato && nomeBateComColaborador(meta.nomeFuncionario, candidato.nome_completo)
        ? candidato
        : null
    if (candidato && !colaborador) {
      onProgresso?.(
        `Bloco "${meta.nomeFuncionario}" não confere com "${candidato.nome_completo}" — enviado para Não identificados.`,
      )
    }
    const { loja } = casarLojaPorEmpresa(meta.razaoSocial, meta.cnpj, empresas, lojas)
    blocos.push({
      idTemp: `bloco-${meta.pagina}`,
      paginasIndices: g.pags,
      arquivoPdf: arquivo,
      nomeFuncionario: nomeExibição(meta.nomeFuncionario) || meta.nomeFuncionario,
      codigoFuncionario: meta.codigoFuncionario,
      razaoSocial: meta.razaoSocial,
      cargo: meta.cargo,
      cnpj: meta.cnpj,
      competencia: meta.competencia || competenciaFallback,
      colaboradorSugerido: colaborador,
      colaboradorIdEscolhido: colaborador?.id || null,
      lojaIdEscolhida: colaborador?.loja_atuante_id || loja?.id || null,
    })
  }
  return blocos
}
