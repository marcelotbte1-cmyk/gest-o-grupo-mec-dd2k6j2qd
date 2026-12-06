// Importação de holerites em PDF para o módulo Salários (Financeiro):
// extrai por recibo o líquido e as rubricas codificadas da folha, dedup por
// código+nome+competência e traduz o CNPJ da empresa em loja de registro.
// Nenhum valor fica fixado aqui — tudo vem do PDF enviado pelo usuário.
// Tolerância a falha: página que lançar erro é pulada e anotada como ilegível;
// se a abertura do documento falhar, tenta caminho alternativo antes de abortar.
import pb from '@/lib/pocketbase/client'
import { obterPdfJs } from '@/lib/pdfLibLoader'
import { casarLojaPorEmpresa, extrairMetadadosPaginaHolerite } from '@/services/holeritesPdfParser'
import type { Loja } from '@/types'
import { normalizarNome } from './salariosMensalUtil'

export interface ValoresHolerite {
  salario_liquido?: number
  adiantamento?: number
  vale_transporte?: number
  alimentacao?: number
  combustivel?: number
  decimo_terceiro?: number
  // Férias (931/937) e maternidade: gravadas na coluna "Por fora" da matriz.
  por_fora?: number
}

export interface HoleriteRecebido {
  chave: string
  nome: string
  codigo?: string
  competencia?: string // 'YYYY-MM'
  registroLojaCodigo?: string
  valores: ValoresHolerite
}

export interface ResultadoExtracaoHolerites {
  holerites: HoleriteRecebido[]
  // Páginas que lançaram erro na leitura (RangeError etc.), ex.: [23, 41]
  paginasIlegiveis: number[]
  // Total de páginas varridas com sucesso (ilegíveis não contam)
  paginasLidas: number
}

// Âncoras da rubrica: pelo CÓDIGO fixo (lookarounds evitam casar "294" dentro
// de "1.294,00") e pela DESCRIÇÃO (o código do VT já apareceu como 294 e 217;
// a descrição cobre os dois). A última âncora casada vence (2ª via no fim).
const ANCORAS: { campo: keyof ValoresHolerite; re: RegExp }[] = [
  { campo: 'decimo_terceiro', re: /(?:^|[^0-9])13[ºo°]?\s*sal[aá]ri/gi },
  { campo: 'por_fora', re: /(?:^|[^0-9.])(?:931|937)(?![0-9.,])/g },
  { campo: 'por_fora', re: /f[ée]rias|maternidade/i },
  { campo: 'adiantamento', re: /(?:^|[^0-9.])981(?![0-9.,])/g },
  { campo: 'vale_transporte', re: /(?:^|[^0-9.])294(?![0-9.,])/g },
  { campo: 'alimentacao', re: /(?:^|[^0-9.])241(?![0-9.,])/g },
  { campo: 'combustivel', re: /(?:^|[^0-9.])361(?![0-9.,])/g },
  { campo: 'adiantamento', re: /desc\.?\s*adiant|adiant\.?\s*salarial/i },
  { campo: 'vale_transporte', re: /vale\s+transp/i },
  { campo: 'alimentacao', re: /aux[ií]lio\s+alimenta|alimenta[cç][aã]o/i },
  { campo: 'combustivel', re: /aux[ií]lio\s+combust|combust[ií]vel/i },
  { campo: 'salario_liquido', re: /\b(?:valor\s+)?l[ií]quido\b/gi },
]

function parseNumeroBr(s: string): number {
  let t = (s || '').replace(/[R$\s]/g, '')
  if (!t) return 0
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = parseFloat(t)
  return Number.isFinite(n) ? n : 0
}

// Último valor monetário do trecho (coluna de valor fica à direita);
// descarta anos (1900–2100) e, no fallback inteiro, números triviais (< 10).
function ultimoValorDeSegmento(seg: string): number | null {
  const bruto: string[] = seg.match(/[0-9][0-9.,]*/g) || []
  const vivos = bruto.map(parseNumeroBr).filter((n) => n > 0 && !(n >= 1900 && n <= 2100))
  if (!vivos.length) return null
  const comDecimais = bruto.filter((b) => b.includes(','))
  const escolha = comDecimais.length
    ? parseNumeroBr(comDecimais[comDecimais.length - 1])
    : vivos[vivos.length - 1]
  if (!(escolha > 0) || (escolha >= 1900 && escolha <= 2100)) return null
  if (!comDecimais.length && escolha < 10) return null
  return Math.round(escolha * 100) / 100
}

// Layout real: os VALORES vêm DUPLICADOS ANTES da descrição da rubrica, colados
// (ex.: "118,686,00VALE TRANSPORTE 6%217" = valor 118,68 + referência 6,00 +
// código 217 no fim). Este bloco captura o número monetário que precede a
// âncora; o PRIMEIRO número do bloco é o valor, o segundo é a referência.
const RE_BLOCO_VALORES = /(?:\d{1,3}(?:\.\d{3})*,\d{2}){1,3}/g

// Rótulos de totais: um bloco logo após "Total Descontos:" pertence ao total,
// não à rubrica seguinte — rejeitado na leitura "antes".
const RE_ROTULO_TOTAL = /(?:total|descontos?|vencimentos?|base)\s*:?\s*$/i

function valorAntesDaAncora(texto: string, anchorStart: number): number | null {
  const início = Math.max(0, anchorStart - 90)
  const janela = texto.slice(início, anchorStart)
  let escolhido: { v: number; fim: number } | null = null
  for (const m of janela.matchAll(RE_BLOCO_VALORES)) {
    const nums = [...m[0].matchAll(/\d{1,3}(?:\.\d{3})*,\d{2}/g)].map((x) => parseNumeroBr(x[0]))
    if (!nums.length) continue
    escolhido = { v: nums[0], fim: m.index + m[0].length }
  }
  if (!escolhido) return null
  const gap = anchorStart - (início + escolhido.fim)
  if (gap > 30) return null // bloco longe demais: é de outra rubrica
  const antes = janela.slice(
    Math.max(0, escolhido.fim - escolhido.v.toString().length - 40),
    escolhido.fim - escolhido.v.toString().length,
  )
  if (RE_ROTULO_TOTAL.test(antes.trim())) return null
  return escolhido.v
}

export function extrairValoresDeTexto(texto: string): ValoresHolerite {
  const hits: { anchorStart: number; anchorEnd: number; campo: keyof ValoresHolerite }[] = []
  for (const a of ANCORAS) {
    const re = new RegExp(a.re.source, a.re.flags)
    let m: RegExpExecArray | null
    while ((m = re.exec(texto)) !== null) {
      hits.push({ anchorStart: m.index, anchorEnd: m.index + m[0].length, campo: a.campo })
      if (m.index === re.lastIndex) re.lastIndex++
    }
  }
  hits.sort((x, y) => x.anchorStart - y.anchorStart)
  const valores: ValoresHolerite = {}
  for (let i = 0; i < hits.length; i++) {
    // 1ª tentativa: layout real, VALOR antes da descrição (duplicado).
    let v = valorAntesDaAncora(texto, hits[i].anchorStart)
    if (v == null) {
      // 2ª tentativa: layout antigo, valor na coluna à direita logo após a
      // descrição — janela curta para não roubar o valor da rubrica seguinte.
      const fim = Math.min(
        i + 1 < hits.length ? hits[i + 1].anchorStart : texto.length,
        hits[i].anchorEnd + 15,
      )
      v = ultimoValorDeSegmento(texto.slice(hits[i].anchorEnd, fim))
    }
    if (v != null) valores[hits[i].campo] = v // última ocorrência vence (2ª via no fim da página)
  }
  return valores
}

function qtdCampos(v: ValoresHolerite): number {
  return Object.values(v).filter((x) => x != null && x > 0).length
}

// Lê o texto de UMA página; erros sobem para o chamador (que anota a ilegível).
async function lerPagina(pdf: any, i: number): Promise<string> {
  const page = await pdf.getPage(i)
  const tc = await page.getTextContent()
  return tc.items.map((it: any) => (it && it.str ? it.str : '')).join(' ')
}

// Lê o PDF página a página (cada página = um recibo) e consolida recibos
// duplicados (1ª/2ª via) pela chave código|nome|competência. Página sem nome
// ou sem valores (ex.: comunicado de empréstimo no fim do PDF) é ignorada
// silenciosamente; página que LANÇA erro é pulada e volta em paginasIlegiveis.
export async function extrairHoleritesDoPdf(
  arquivo: File,
): Promise<HoleriteRecebido[] | ResultadoExtracaoHolerites> {
  const pdfjs = await obterPdfJs()
  const buffer = await arquivo.arrayBuffer()

  // Abertura do documento: tenta o caminho normal e, se falhar (worker,
  // transferível, range), reabre sem worker (main thread) — só aborta se
  // todos falharem.
  let pdf: any
  try {
    pdf = await pdfjs.getDocument({ data: buffer.slice(0) }).promise
  } catch (erroAbertura) {
    const api = pdfjs as any
    const tentativas: Record<string, unknown>[] = [
      { data: buffer.slice(0), disableWorker: true, isEvalSupported: false },
      {
        data: buffer.slice(0),
        disableWorker: true,
        isEvalSupported: false,
        useSystemFonts: false,
      },
    ]
    try {
      if (api.GlobalWorkerOptions) api.GlobalWorkerOptions.workerSrc = ''
    } catch {
      /* workerSrc é otimização: a tentativa seguinte já roda sem worker */
    }
    let aberto = false
    let ultimoErro: unknown = erroAbertura
    for (const opts of tentativas) {
      try {
        pdf = await api.getDocument(opts).promise
        aberto = true
        break
      } catch (e) {
        ultimoErro = e
      }
    }
    if (!aberto) throw ultimoErro
  }

  const [empresasRecs, lojasRecs] = await Promise.all([
    pb
      .collection('empresas')
      .getFullList<{ id: string; razao_social?: string; nome_fantasia?: string; cnpj?: string }>()
      .catch(() => []),
    pb
      .collection('lojas')
      .getFullList<{ id: string; codigo: string; empresa_id?: string }>({ sort: 'codigo' })
      .catch(() => []),
  ])

  const porChave = new Map<string, HoleriteRecebido>()
  const paginasIlegiveis: number[] = []
  let paginasLidas = 0
  for (let i = 1; i <= pdf.numPages; i++) {
    let texto = ''
    try {
      texto = await lerPagina(pdf, i)
      if (!texto.trim()) {
        // Sem texto (comunicado, imagem) não é erro: página ignorada em silêncio.
        continue
      }
      paginasLidas++
    } catch (erroPagina) {
      // Página ilegível: anotada e pulada, as demais seguem.
      paginasIlegiveis.push(i)
      continue
    }
    // Processamento pós-leitura DENTRO do mesmo try/catch por página:
    // metadados + rubricas + casamento de loja lançando erro = página ilegível
    // (anotada e pulada), as demais seguem. Antes disto, qualquer RangeError
    // desses passos abortava a importação inteira ('Invalid array length').
    try {
      const meta = extrairMetadadosPaginaHolerite(texto, i)
      const nome = (meta.nomeFuncionario || '').trim()
      const valores = extrairValoresDeTexto(texto)
      if (!nome || qtdCampos(valores) === 0) continue // sem recibo: ignorada

      const chave = `${meta.codigoFuncionario || ''}|${normalizarNome(nome)}|${meta.competencia || ''}`
      const anterior = porChave.get(chave)
      if (anterior && qtdCampos(anterior.valores) >= qtdCampos(valores)) continue

      let registroLojaCodigo: string | undefined
      if (meta.cnpj) {
        const { loja } = casarLojaPorEmpresa(
          meta.razaoSocial,
          meta.cnpj,
          empresasRecs,
          lojasRecs as unknown as Loja[],
        )
        registroLojaCodigo = loja?.codigo?.trim() || undefined
      }

      porChave.set(chave, {
        chave,
        nome,
        codigo: meta.codigoFuncionario,
        competencia: meta.competencia,
        registroLojaCodigo,
        valores,
      })
    } catch (erroProcessamento) {
      // Página lida mas processamento falhou: tratada como ilegível, não aborta.
      paginasIlegiveis.push(i)
      continue
    }
  }
  const holerites = Array.from(porChave.values())
  if (!paginasIlegiveis.length) return holerites
  return { holerites, paginasIlegiveis, paginasLidas }
}

// Vínculos holerite → colaborador, chaveados pelo nome normalizado do recibo
// (sem mês), para valer também nos meses seguintes.
export async function listarVinculosHolerite(): Promise<Map<string, string>> {
  try {
    const recs = await pb
      .collection('salarios_holerite_vinculos')
      .getFullList<{ nome_holerite: string; colaborador_id: string }>()
    const mapa = new Map<string, string>()
    recs.forEach((r) => mapa.set(normalizarNome(r.nome_holerite), r.colaborador_id))
    return mapa
  } catch {
    return new Map()
  }
}

export async function salvarVinculoHolerite(
  nomeHolerite: string,
  colaboradorId: string,
): Promise<void> {
  const norm = normalizarNome(nomeHolerite)
  const existentes = await pb
    .collection('salarios_holerite_vinculos')
    .getFullList<{ id: string; nome_holerite: string }>({
      filter: pb.filter('nome_holerite = {:n}', { n: nomeHolerite }),
    })
  const exato = existentes.find((r) => normalizarNome(r.nome_holerite) === norm)
  if (exato) {
    await pb
      .collection('salarios_holerite_vinculos')
      .update(exato.id, { colaborador_id: colaboradorId })
  } else {
    await pb
      .collection('salarios_holerite_vinculos')
      .create({ nome_holerite: nomeHolerite, colaborador_id: colaboradorId })
  }
}
