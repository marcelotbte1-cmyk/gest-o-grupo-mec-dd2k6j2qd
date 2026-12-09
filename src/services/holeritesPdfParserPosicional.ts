// Leitura POSICIONAL do PDF de holerites (Financeiro — Salários Mensais).
//
// O texto extraído do PDF sai EMBARALHADO (ordem de desenho, não de leitura) e
// DUPLICADO: o recibo aparece 2× na página (1ª/2ª via carbonada, cópias lado a
// lado). Valores vêm COLADOS: '791,20791,20' é o MESMO valor desenhado 2×, e
// '118,686,00' é valor 118,68 + referência 6,00. Códigos de rubrica (992, 871,
// 998, 993, 981, 217, 203, 9750, 9755...) saem colados no FIM de linhas de
// descrição e até DENTRO de valores ('TROCO DO MES 0,58992').
//
// Aqui cada item de texto vem com transform[4]=x, transform[5]=y do pdf.js:
//  1. agrupa por y (tolerância ~3px) e ordena por x → reconstrói LINHAS;
//  2. identifica as COLUNAS pelo cabeçalho 'Código | Descrição | Referência |
//     Vencimentos | Descontos' (x dos rótulos) e escolhe o valor da célula da
//     MESMA coluna (célula colada de duas colunas é EXPANDIDA e a parte da
//     coluna pedida é usada);
//  3. rubricas pelo CÓDIGO fixo: 241→alimentação, 361→combustível,
//     294→vale_transporte (pag), 981→adiantamento (desconto), 931/937→por_fora;
//  4. IGNORA trocos (992/871/993/982), INSS (998), contrib. assistencial (203),
//     dias normais (8781), faltas (8792/8794/8069) e o VT referência 217;
//  5. líquido = rótulo 'Valor Líquido' → a linha NUMÉRICA seguinte traz os
//     TOTAIS colados ('3.700,70 1.046,70 2.654,00'): o do MEIO é o líquido;
//     sem a linha numérica, total de vencimentos − total de descontos;
//  6. nome/código/razão social/CNPJ/competência lidos por linha posicional.
//
// SEM ÂNCORA DE COLUNAS o valor NUNCA é chutado: devolve null — o chamador usa
// o caminho antigo por texto (extrairMetadadosPaginaHolerite + extrairValoresDeTexto).
import type { MetaPaginaHolerite } from './holeritesPdfParser'
import {
  extrairCompetenciaDeTexto,
  limparCnpj,
  limparNomeExtraido,
  nomePareceEmpresa,
} from './holeritesPdfParser'

export interface CelulaPdf {
  x: number
  y: number
  str: string
}

export interface LinhaPdf {
  y: number
  texto: string
  celulas: CelulaPdf[]
}

// Mesmas chaves de ValoresHolerite (src/pages/salariosHoleriteImport.ts)
export interface ValoresPosicionais {
  salario_liquido?: number
  adiantamento?: number
  vale_transporte?: number
  alimentacao?: number
  combustivel?: number
  decimo_terceiro?: number
  por_fora?: number
}

export interface ReciboPosicional {
  meta: MetaPaginaHolerite
  valores: ValoresPosicionais
  totais?: { vencimentos?: number; descontos?: number }
}

const TOLERANCIA_Y = 3
const RE_CNPJ = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14}/
const RE_MONETARIO = /\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g

// Código fixo → rubrica e coluna de onde o valor sai
const CODIGO_RUBRICA: Record<string, { campo: keyof ValoresPosicionais; coluna: 'venc' | 'desc' }> =
  {
    '241': { campo: 'alimentacao', coluna: 'venc' }, // AUXILIO ALIMENTACAO
    '361': { campo: 'combustivel', coluna: 'venc' }, // AUXILIO COMBUSTIVEL
    '294': { campo: 'vale_transporte', coluna: 'venc' }, // VALE TRANSPORTE PAG
    '981': { campo: 'adiantamento', coluna: 'desc' }, // DESC.ADIANT.SALARIAL
    '931': { campo: 'por_fora', coluna: 'venc' }, // férias
    '937': { campo: 'por_fora', coluna: 'venc' }, // maternidade
  }

// Ignorados: trocos, INSS, contribuição assistencial, dias normais, faltas e o
// VT referência (217)
const CODIGOS_IGNORADOS = new Set([
  '992',
  '871',
  '993',
  '982',
  '998',
  '203',
  '8781',
  '8792',
  '8794',
  '8069',
  '217',
])
const DESCRICAO_IGNORADA = /i\.n\.s\.s|\binss\b|contrib.*assist|troco|dias normais/i

// Fallback pela descrição (quando o código não veio ou não é conhecido)
const RUBRICA_POR_DESCRICAO: Array<[RegExp, keyof ValoresPosicionais, 'venc' | 'desc']> = [
  [/13[ºo°]?[ \t]{0,2}sal/i, 'decimo_terceiro', 'venc'],
  [/f[ée]rias|maternidade|por\s*fora/i, 'por_fora', 'venc'],
  [/adiant/i, 'adiantamento', 'desc'],
  [/alimenta/i, 'alimentacao', 'venc'],
  [/combust/i, 'combustivel', 'venc'],
  [/vale\s*transp/i, 'vale_transporte', 'venc'],
]

// Cargos que NUNCA são nome de pessoa (aparecem perto do rótulo no PDF)
const RE_CARGO =
  /\b(auxiliar|assistente|atendente|operador|gerente|subgerente|l[íi]der|lider|vendedor|vendedora|caixa|estoquista|consultor|supervisor|encarregado|conferente|repositor|fiscal|motorista|mensalista|aprendiz|estagi[áa]ri[oa]|diretor|diretora|frentista|embalador|empacotador|copeir[oa]|faxineir[oa]|gar[çc]om|padeiro|confeiteiro|manicure|cabeleireir[oa]|barbeiro)\b/i

const RE_ROTULO =
  /c[óo]digo|cbo|cargo|nome do funcion|recibo|folha mensal|cnpj|raz[ãa]o social|via/i

function ehCandidatoNome(t: string): boolean {
  const s = String(t || '').trim()
  if (s.length < 4 || s.length > 80) return false
  if (!/[A-Za-zÀ-ü]{3,}/.test(s)) return false
  if (RE_CARGO.test(s)) return false
  if (RE_ROTULO.test(s)) return false
  const palavras = s.split(/\s+/).filter((w) => /^[A-Za-zÀ-ü'.]+$/.test(w))
  return palavras.length >= 2
}

function númeroBr(s: string): number {
  const n = parseFloat(String(s).replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/** Agrupa itens por y (±3px), ordena por x e devolve as linhas reconstruídas.
 *  Sem posição em algum item essencial → devolve [] (caminho antigo no chamador). */
export function linhasPosicionaisDeItens(items: unknown[]): LinhaPdf[] {
  const celulas: CelulaPdf[] = []
  for (const it of items || []) {
    const obj = it as { str?: unknown; transform?: unknown; x?: unknown; y?: unknown }
    const str = typeof obj?.str === 'string' ? obj.str : ''
    if (!str.trim()) continue
    const tr = Array.isArray(obj?.transform) ? (obj.transform as number[]) : null
    const x = tr ? Number(tr[4]) : typeof obj?.x === 'number' ? obj.x : NaN
    const y = tr ? Number(tr[5]) : typeof obj?.y === 'number' ? obj.y : NaN
    if (!Number.isFinite(x) || !Number.isFinite(y)) return []
    celulas.push({ x, y, str })
  }
  if (!celulas.length) return []
  celulas.sort((a, b) => b.y - a.y || a.x - b.x)
  const linhas: LinhaPdf[] = []
  let grupo: CelulaPdf[] = []
  let yGrupo = NaN
  const descarregar = () => {
    if (!grupo.length) return
    grupo.sort((a, b) => a.x - b.x)
    linhas.push({
      y: yGrupo,
      celulas: grupo,
      texto: grupo
        .map((c) => c.str.trim())
        .filter(Boolean)
        .join(' '),
    })
    grupo = []
  }
  for (const c of celulas) {
    if (!Number.isFinite(yGrupo) || Math.abs(c.y - yGrupo) <= TOLERANCIA_Y) {
      if (!Number.isFinite(yGrupo)) yGrupo = c.y
      grupo.push(c)
    } else {
      descarregar()
      yGrupo = c.y
      grupo = [c]
    }
  }
  descarregar()
  return linhas
}

/** Números monetários da linha, EXPANDINDO tokens colados: '118,686,00' =
 *  118,68 + 6,00 (valor + referência) e '1.978,481.978,48' é o MESMO valor
 *  desenhado 2× (via carbonada — mantém os dois, o dedup da página resolve). */
function valoresDaLinha(texto: string): { nums: number[]; algumColado: boolean } {
  const nums: number[] = []
  let algumColado = false
  for (const m of String(texto || '').matchAll(/\d[\d.,]*/g)) {
    const partes = m[0].match(RE_MONETARIO)
    if (!partes) continue
    if (partes.length > 1) algumColado = true
    for (const p of partes) {
      const n = númeroBr(p)
      if (n > 0) nums.push(n)
    }
  }
  return { nums, algumColado }
}

// Cabeçalho da tabela de rubricas (não é o cabeçalho de totais do rodapé)
const EH_CABECALHO_TABELA = (t: string) =>
  /vencimentos/i.test(t) && /descontos/i.test(t) && /refer[êe]ncia|descri[çc][ãa]o/i.test(t)

/** x dos rótulos 'Vencimentos' e 'Descontos' no cabeçalho da tabela.
 *  Só a linha de cabeçalho da TABELA (com 'Descrição'/'Referência' junto):
 *  o rodapé também tem 'Vencimentos/Descontos' e uma âncora errada degrada
 *  TODAS as rubricas. */
function ancorasColunas(linhas: LinhaPdf[]): { xVenc: number; xDesc: number } | null {
  for (const l of linhas) {
    if (/total|base|l[ií]quido/i.test(l.texto)) continue
    if (!EH_CABECALHO_TABELA(l.texto)) continue
    const cv = l.celulas.find((c) => /vencimentos/i.test(c.str))
    const cd = l.celulas.find((c) => /descontos/i.test(c.str))
    if (cv && cd && cd.x !== cv.x) return { xVenc: cv.x, xDesc: cd.x }
  }
  return null
}

/** Parte de UMA célula (que pode conter vários números colados) mais próxima do
 *  alvo: escolhe o número monetário cujo início esteja mais próximo da largura
 *  do token. Devolve { n, offsetRelativo (0=antes, 1=depois do meio) }. */
function númeroMaisPróximoDe(
  str: string,
  alvoRelativo: number, // 0 = começo da célula, 1 = fim
): number | null {
  const partes = str.match(RE_MONETARIO)
  if (!partes || !partes.length) return null
  // posiciona cada parte pelo índice relativo dentro da string
  let buscou = 0
  let melhor: { n: number; centro: number } | null = null
  for (const p of partes) {
    const i = str.indexOf(p, buscou)
    buscou = i + p.length
    const centro = (i + p.length / 2) / str.length
    if (!melhor || Math.abs(centro - alvoRelativo) < Math.abs(melhor.centro - alvoRelativo)) {
      melhor = { n: númeroBr(p), centro }
    }
  }
  return melhor ? melhor.n : null
}

/** Valor da célula da coluna pedida (mais próxima da âncora); null se ambíguo.
 *  Célula COLADA entre as duas colunas ('791,20791,20DESC...' desenhada sobre o
 *  meio): expande os números e usa o do lado da coluna pedida. */
function valorPorColuna(
  linha: LinhaPdf,
  coluna: 'venc' | 'desc',
  ancoras: { xVenc: number; xDesc: number },
): number | null {
  const alvo = coluna === 'venc' ? ancoras.xVenc : ancoras.xDesc
  const outra = coluna === 'venc' ? ancoras.xDesc : ancoras.xVenc
  const total = Math.max(ancoras.xDesc - ancoras.xVenc, 1)
  let melhor: { d: number; n: number; x: number; str: string } | null = null
  for (const c of linha.celulas) {
    if (!/\d/.test(c.str)) continue
    const partes = c.str.match(RE_MONETARIO)
    if (!partes) continue
    const d = Math.abs(c.x - alvo)
    if (!melhor || d < melhor.d) melhor = { d, n: númeroBr(partes[0]), x: c.x, str: c.str }
  }
  if (!melhor) return null
  // célula estritamente da OUTRA coluna (bem perto dela e longe da nossa)
  if (Math.abs(melhor.x - outra) < melhor.d) return null
  if (melhor.d <= total * 0.35) return melhor.n
  // célula no MEIO (colada/rotulada por cima): separa pelo lado da coluna
  const relativo = (alvo - melhor.x) / (total * 0.5)
  const lado = relativo <= 0 ? 0 : 1
  return númeroMaisPróximoDe(melhor.str, lado)
}

/** Valor da rubrica APENAS pela coluna certa. Sem âncora de colunas → null
 *  (o chamador cai no parser por texto): sem a âncora, um valor da linha
 *  vizinha (TROCO etc.) era lido no lugar — heurística banida de propósito. */
function escolherValor(
  linha: LinhaPdf,
  coluna: 'venc' | 'desc',
  ancoras: ReturnType<typeof ancorasColunas>,
): number | null {
  if (!ancoras) return null
  const v = valorPorColuna(linha, coluna, ancoras)
  return v != null && v > 0 ? v : null
}

function lerLinhaRubrica(
  linha: LinhaPdf,
  ancoras: ReturnType<typeof ancorasColunas>,
): { campo: keyof ValoresPosicionais; valor: number } | null {
  const texto = linha.texto
  if (
    /total|base de c[aá]lculo|l[ií]quido|provento|vencimentos|descontos|c[áa]lculo/i.test(texto)
  ) {
    return null
  }
  const mCod = /^\s*(\d{2,4})\s+/.exec(texto)
  const código = mCod ? mCod[1] : ''
  if (código && CODIGOS_IGNORADOS.has(código)) return null
  const descrição = mCod ? texto.slice(mCod[0].length) : texto
  if (DESCRICAO_IGNORADA.test(descrição)) return null
  if (código && CODIGO_RUBRICA[código]) {
    const { campo, coluna } = CODIGO_RUBRICA[código]
    const valor = escolherValor(linha, coluna, ancoras)
    return valor != null ? { campo, valor } : null
  }
  for (const [re, campo, coluna] of RUBRICA_POR_DESCRICAO) {
    if (re.test(descrição)) {
      const valor = escolherValor(linha, coluna, ancoras)
      return valor != null ? { campo, valor } : null
    }
  }
  return null
}

// Rodapé do recibo: os rótulos 'Total de Vencimentos', 'Valor Líquido' e
// 'Total de Descontos' saem juntos numa linha, e a linha NUMÉRICA seguinte
// traz os três valores colados ('3.700,70 1.046,70 2.654,00' — o do MEIO é
// o líquido). Página 56 real: '... 3.700,70 1.046,70 ... 2.654,00'.
function lerLiquido(
  linhas: LinhaPdf[],
  de: number,
): {
  líquido: number
  totais: { vencimentos?: number; descontos?: number }
} {
  const totais: { vencimentos?: number; descontos?: number } = {}
  for (let i = de; i < linhas.length; i++) {
    const t = linhas[i].texto
    if (!/l[ií]quido/i.test(t)) {
      // Totais podem vir em linha própria antes do rótulo do líquido
      if (/total de vencimentos/i.test(t)) {
        const { nums } = valoresDaLinha(t)
        if (nums.length) totais.vencimentos = round2(nums[nums.length - 1])
      }
      if (/total de descontos/i.test(t)) {
        const { nums } = valoresDaLinha(t)
        if (nums.length) totais.descontos = round2(nums[nums.length - 1])
      }
      continue
    }
    const { nums } = valoresDaLinha(t)
    if (nums.length >= 3) {
      // rótulos + valores na MESMA linha: vencimentos, descontos, líquido
      totais.vencimentos = totais.vencimentos ?? round2(nums[nums.length - 3])
      totais.descontos = totais.descontos ?? round2(nums[nums.length - 2])
      return { líquido: round2(nums[nums.length - 1]), totais }
    }
    if (nums.length === 1) return { líquido: round2(nums[0]), totais }
    // Rótulo sozinho: a linha seguinte traz os totais colados — o do MEIO é
    // o líquido (vencimentos, descontos, líquido). Com 2 números, líquido é o
    // último. Desempate: valida contra vencimentos − descontos.
    for (let j = i + 1; j <= i + 3 && j < linhas.length; j++) {
      const tj = linhas[j].texto.trim()
      if (!/^[\d.,\s]*$/.test(tj)) break
      const { nums: n2 } = valoresDaLinha(tj)
      if (!n2.length) continue
      let líquido: number
      if (n2.length >= 3) {
        totais.vencimentos = totais.vencimentos ?? round2(n2[n2.length - 3])
        totais.descontos = totais.descontos ?? round2(n2[n2.length - 2])
        líquido = round2(n2[n2.length - 1])
      } else {
        líquido = round2(n2[n2.length - 1])
      }
      if (
        totais.vencimentos != null &&
        totais.descontos != null &&
        Math.abs(totais.vencimentos - totais.descontos - líquido) < 0.02
      ) {
        return { líquido, totais }
      }
      return { líquido, totais }
    }
    if (totais.vencimentos != null && totais.descontos != null) {
      return {
        líquido: round2(totais.vencimentos - totais.descontos),
        totais,
      }
    }
    return { líquido: 0, totais }
  }
  return { líquido: 0, totais }
}

function lerMetadados(
  linhas: LinhaPdf[],
  idxMarcador: number,
  pag: number,
): MetaPaginaHolerite | null {
  let nome = ''
  let idxNome = idxMarcador
  // Trava (layout CACAUS): linha de razão social/CNPJ nunca é nome de pessoa.
  const aceita = (t: string) => ehCandidatoNome(t) && !nomePareceEmpresa(t)
  // O nome pode estar na própria linha do rótulo (antes de 'Nome do Funcionário')
  const prefixo = linhas[idxMarcador].texto.split(/nome do funcion[áa]rio/i)[0].trim()
  if (aceita(prefixo)) {
    nome = limparNomeExtraido(prefixo)
  }
  if (!nome) {
    // Layout real: o NOME vem na linha ANTES do rótulo; cargos ('AUXILIAR DE
    // LOGISTICA', 'MENSALISTA') e a razão social da empresa são descartados.
    for (let k = idxMarcador - 1, passos = 0; k >= 0 && passos < 5; k--, passos++) {
      const t = linhas[k].texto.trim()
      if (!t) continue
      if (aceita(t)) {
        nome = limparNomeExtraido(t)
        idxNome = k
        break
      }
    }
  }
  nome = limparNomeExtraido(nome)
  if (!nome) return null

  // Código do colaborador: linha acima do nome ('162 Código' / 'Código 162')
  let registro = ''
  for (let k = idxNome - 1, passos = 0; k >= 0 && passos < 4; k--, passos++) {
    const t = linhas[k].texto.trim()
    const m =
      /^(\d{1,8})\s*(?:C[óo]digo)?\.?\s*$/i.exec(t) ||
      /^\s*(\d{1,8})\s+C[óo]digo/i.exec(t) ||
      /^C[óo]digo\s+(\d{1,8})/i.exec(t)
    if (m) {
      registro = m[1]
      break
    }
  }

  // CNPJ + razão social: antes do bloco do nome
  let cnpj = ''
  let idxCnpj = -1
  for (let i = 0; i < linhas.length; i++) {
    const m = RE_CNPJ.exec(linhas[i].texto)
    if (m) {
      cnpj = limparCnpj(m[1])
      idxCnpj = i
      break
    }
  }
  let razao = ''
  for (let k = (idxCnpj >= 0 ? idxCnpj : 0) - 1; k >= 0; k--) {
    const t = linhas[k].texto.trim()
    if (!t) continue
    if (/cnpj|recibo|folha|espelho/i.test(t)) continue
    if (/^[A-ZÀ-Ü0-9 .,&/-]{5,110}$/.test(t)) {
      razao = t
      break
    }
    break
  }
  if (!razao && idxCnpj >= 0) {
    const m = RE_CNPJ.exec(linhas[idxCnpj].texto)
    if (m && m.index > 0) {
      const antes = linhas[idxCnpj].texto
        .slice(0, m.index)
        .replace(/CNPJ:?\s*$/i, '')
        .trim()
      if (/^[A-ZÀ-Ü0-9 .,&/-]{5,110}$/.test(antes)) razao = antes
    }
  }

  const textoJun = linhas.map((l) => l.texto).join(' ')
  const mCargo = /Cargo:?\s*([A-Za-zÀ-ü0-9 .-]{2,60}?)(?=\s+CBO\b|\s+Sal[áa]rio\b|$)/i.exec(
    textoJun,
  )
  const mVia = /(\d)\s*[ªao°]?\s*Via\b/i.exec(textoJun)

  return {
    pagina: pag,
    nomeFuncionario: nome,
    codigoFuncionario: registro,
    razaoSocial: razao,
    cargo: mCargo ? mCargo[1].trim() : '',
    cnpj,
    competencia: extrairCompetenciaDeTexto(textoJun),
    via: mVia ? parseInt(mVia[1], 10) : 0,
  }
}

function lerReciboDeLinhasPdf(linhas: LinhaPdf[], pag: number): ReciboPosicional | null {
  const idxMarcador = linhas.findIndex((l) => /nome do funcion[áa]rio/i.test(l.texto))
  if (idxMarcador < 0) return null
  const meta = lerMetadados(linhas, idxMarcador, pag)
  if (!meta) return null
  const ancoras = ancorasColunas(linhas)
  const valores: ValoresPosicionais = {}
  for (let i = idxMarcador + 1; i < linhas.length; i++) {
    const r = lerLinhaRubrica(linhas[i], ancoras)
    if (!r) continue
    // Cada recibo aparece 2× na página (via carbonada) — a ÚLTIMA leitura vence
    // (é a cópia completa); linhas repetidas NÃO são somadas.
    valores[r.campo] = round2(r.valor)
  }
  const { líquido, totais } = lerLiquido(linhas, idxMarcador)
  if (líquido > 0) valores.salario_liquido = round2(líquido)
  return { meta, valores, totais }
}

/** Recibo de UMA página a partir dos itens do pdf.js (com transform). null sem
 *  posição (o chamador cai no caminho antigo) ou sem recibo (comunicado etc.). */
export function extrairReciboDeItens(items: unknown[], pag: number): ReciboPosicional | null {
  const linhas = linhasPosicionaisDeItens(items || [])
  if (!linhas.length) return null
  return lerReciboDeLinhasPdf(linhas, pag)
}

/** Recibo a partir de linhas de texto já reconstruídas (testes / texto limpo). */
export function extrairReciboDeLinhas(linhasTexto: string[], pag = 1): ReciboPosicional | null {
  const linhas: LinhaPdf[] = []
  linhasTexto.forEach((t, i) => {
    const s = String(t || '').trim()
    if (!s) return
    linhas.push({ y: -i, texto: s, celulas: [{ x: 0, y: -i, str: s }] })
  })
  if (!linhas.length) return null
  return lerReciboDeLinhasPdf(linhas, pag)
}
