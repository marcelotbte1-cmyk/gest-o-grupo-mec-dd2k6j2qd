// Importação de holerites em PDF para o módulo Salários (Financeiro):
// extrai por recibo o líquido e as rubricas codificadas da folha, dedup por
// código+nome+competência e traduz o CNPJ da empresa em loja de registro.
// Nenhum valor fica fixado aqui — tudo vem do PDF enviado pelo usuário.
// Tolerância a falha: página que lançar erro é pulada e anotada como ilegível;
// se a abertura do documento falhar, tenta caminho alternativo antes de abortar.
import pb from '@/lib/pocketbase/client'
import { obterPdfJs } from '@/lib/pdfLibLoader'
import {
  ErroTimeoutPagina,
  ErroWorkerPdf,
  LeitorPdfSeguro,
  TIMEOUT_ABERTURA_MS,
  cederThread,
  comTimeout,
  destruirPdf,
} from '@/lib/pdfLeituraSegura'
import {
  casarLojaPorEmpresa,
  extrairMetadadosPaginaHolerite,
  nomePareceEmpresa,
} from '@/services/holeritesPdfParser'
import { extrairReciboDeItens } from '@/services/holeritesPdfParserPosicional'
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
  // Motivo de cada página ilegível (mesmo índice de paginasIlegiveis)
  motivosIlegiveis?: Record<number, string>
  // Páginas que estouraram o TEMPO de leitura (subconjunto de paginasIlegiveis)
  paginasTempo?: number[]
  // Total de páginas varridas com sucesso (ilegíveis não contam)
  paginasLidas: number
}

// Tempo máximo de leitura de UMA página (getPage/getTextContent podem NUNCA
// resolver — worker morto após o fallback disableWorker; try/catch não pega
// promessa que não rejeita). Estourou: página marcada como ilegível (tempo).
export const TIMEOUT_PADRAO_PAGINA_MS = 15000
export { TIMEOUT_ABERTURA_MS, ErroTimeoutPagina, ErroWorkerPdf }

export interface OpcoesExtracaoHolerites {
  timeoutPaginaMs?: number
  aoProgresso?: (paginaAtual: number, totalPaginas: number) => void
}

// Âncoras da rubrica: pelo CÓDIGO fixo (lookarounds evitam casar "294" dentro
// de "1.294,00") e pela DESCRIÇÃO (o código do VT já apareceu como 294 e 217;
// a descrição cobre os dois). A última âncora casada vence (2ª via no fim).
// Todas LINEARES: nada de quantificador dentro de quantificador com ambiguidade
// (o retrocesso catastrófico do tipo (\w+\s*)+ contra texto de 66 páginas
// trava a importação sem erro — o caso real '118,686,00VALE TRANSPORTE 6%217').
const ANCORAS: { campo: keyof ValoresHolerite; re: RegExp }[] = [
  { campo: 'decimo_terceiro', re: /(?:^|[^0-9])13[ºo°]?[ \t]{0,3}sal[aá]ri/gi },
  { campo: 'por_fora', re: /(?:^|[^0-9.])(?:931|937)(?![0-9.,])/g },
  { campo: 'por_fora', re: /f[ée]rias|maternidade/i },
  { campo: 'adiantamento', re: /(?:^|[^0-9.])981(?![0-9.,])/g },
  { campo: 'vale_transporte', re: /(?:^|[^0-9.])294(?![0-9.,])/g },
  { campo: 'alimentacao', re: /(?:^|[^0-9.])241(?![0-9.,])/g },
  { campo: 'combustivel', re: /(?:^|[^0-9.])361(?![0-9.,])/g },
  { campo: 'adiantamento', re: /desc[.]?[ \t]{0,2}adiant|adiant[.]?[ \t]{0,2}salarial/gi },
  { campo: 'vale_transporte', re: /vale[ \t]{1,4}transp/gi },
  { campo: 'alimentacao', re: /aux[ií]lio[ \t]{1,4}alimenta|alimenta[cç][aã]o/gi },
  { campo: 'combustivel', re: /aux[ií]lio[ \t]{1,4}combust|combust[ií]vel/gi },
  { campo: 'salario_liquido', re: /(?:^|[^a-záàâãéêíóôõúç])(?:valor[ \t]{0,3})?l[ií]quido/gi },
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
// não à rubrica seguinte — rejeitado na leitura "antes". Linear (sem \s* junto
// de quantificadores aninhados): retrocesso limitado, sem caminho exponencial.
const RE_ROTULO_TOTAL = /(?:total|descontos?|vencimentos?|base)[ \t]{0,2}:?[ \t]{0,2}$/i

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
// CADA await vai por Promise.race com timeout: getPage/getTextContent podem
// NUNCA resolver (worker morto após o fallback disableWorker) e o try/catch do
// chamador não pega promessa que não rejeita — era o travamento sem erro.
// Devolve os ITENS de texto (str + transform x,y) para o parser posicional e,
// como cortesia, o texto linear (fallback quando os itens vêm sem posição).
interface PaginaLida {
  itens: unknown[]
  texto: string
}

async function lerPagina(pdf: any, i: number, timeoutMs: number): Promise<PaginaLida> {
  const page = await comTimeout(Promise.resolve(pdf.getPage(i)), timeoutMs)
  const tc = await comTimeout(Promise.resolve(page.getTextContent()), timeoutMs)
  const itens = (tc?.items || []) as unknown[]
  const texto = itens.map((it: any) => (it && it.str ? it.str : '')).join(' ')
  return { itens, texto }
}

// Lê o PDF página a página (cada página = um recibo) e consolida recibos
// duplicados (1ª/2ª via) pela chave código|nome|competência. Página sem nome
// ou sem valores (ex.: comunicado de empréstimo no fim do PDF) é ignorada
// silenciosamente; página que LANÇA erro é pulada e volta em paginasIlegiveis.
export async function extrairHoleritesDoPdf(
  arquivo: File,
  opcoes?: OpcoesExtracaoHolerites,
): Promise<HoleriteRecebido[] | ResultadoExtracaoHolerites> {
  const timeoutPaginaMs = opcoes?.timeoutPaginaMs ?? TIMEOUT_PADRAO_PAGINA_MS
  const aoProgresso = opcoes?.aoProgresso
  const pdfjs = await obterPdfJs()
  const buffer = await arquivo.arrayBuffer()
  // Abertura também protegida por tempo: getDocument().promise pode nunca
  // resolver (worker morto) e a importação ficaria 'processando' sem erro.
  // Piso: 2× o tempo da página — testes usam timeout curto e não ficam 30s.
  const timeoutAbertura = Math.min(TIMEOUT_ABERTURA_MS, timeoutPaginaMs * 2)

  // Abertura do documento: tenta o caminho normal e, se falhar (worker,
  // transferível, range), reabre sem worker (main thread) — só aborta se
  // todos falharem.
  let pdf: any
  try {
    pdf = await comTimeout(pdfjs.getDocument({ data: buffer.slice(0) }).promise, timeoutAbertura)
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
        pdf = await comTimeout(api.getDocument(opts).promise, timeoutAbertura)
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
  const motivosIlegiveis: Record<number, string> = {}
  const paginasTempo: number[] = []
  let paginasLidas = 0
  // Marca a página como ilegível com o MOTIVO (exibido na tela de importação).
  const marcarIlegível = (i: number, motivo: string) => {
    if (!paginasIlegiveis.includes(i)) paginasIlegiveis.push(i)
    if (!motivosIlegiveis[i]) motivosIlegiveis[i] = motivo
  }
  // Recuperação (pdfLeituraSegura): página que estoura DESTRÓI o documento e
  // reabre SEM worker uma vez antes de repetir a página — as 65 páginas não
  // ficam cada uma 15s esperando o mesmo pdf morto. 5 timeouts consecutivos
  // lança ErroWorkerPdf e a importação aborta com erro claro.
  const leitor = new LeitorPdfSeguro(pdf, () =>
    comTimeout(
      pdfjs.getDocument({
        data: buffer.slice(0),
        disableWorker: true,
        isEvalSupported: false,
      }).promise,
      timeoutAbertura,
    ),
  )
  const totalPaginas = pdf.numPages
  for (let i = 1; i <= totalPaginas; i++) {
    // Progresso visível: a UI mostra 'página N de M' durante a leitura.
    if (aoProgresso) {
      try {
        aoProgresso(i, totalPaginas)
      } catch {
        /* callback de progresso nunca derruba a importação */
      }
    }
    // Cede a thread a cada página: o navegador respira, o toast/botão pinta.
    await cederThread()
    let página: PaginaLida
    try {
      página = await leitor.ler(i, (doc, n) => lerPagina(doc, n, timeoutPaginaMs))
      if (!página.texto.trim()) {
        // Sem texto (comunicado, imagem) não é erro: página ignorada em silêncio.
        continue
      }
      paginasLidas++
    } catch (erroPagina) {
      // Worker morto de vez: ABORTA (não varre as páginas restantes).
      if (erroPagina instanceof ErroWorkerPdf) throw erroPagina
      // Página ilegível: anotada e pulada, as demais seguem. ErroTimeoutPagina
      // (promessa que nunca resolveu) também cai aqui e é anotada à parte.
      marcarIlegível(
        i,
        erroPagina instanceof ErroTimeoutPagina
          ? 'tempo de leitura excedido'
          : 'erro de leitura do PDF',
      )
      if (erroPagina instanceof ErroTimeoutPagina) paginasTempo.push(i)
      continue
    }
    // Processamento pós-leitura DENTRO do mesmo try/catch por página:
    // metadados + rubricas + casamento de loja lançando erro = página ilegível
    // (anotada e pulada), as demais seguem. Antes disso, qualquer RangeError
    // desses passos abortava a importação inteira ('Invalid array length').
    try {
      // 1º caminho: leitura POSICIONAL (x,y) — reconstrói linhas e colunas e
      // sai com o valor da coluna certa (Vencimentos/Descontos); resolve os
      // valores trocados do parser linear (TROCO no lugar de alimentação etc.).
      const reciboPos = extrairReciboDeItens(página.itens, i)
      let nome = (reciboPos?.meta.nomeFuncionario || '').trim()
      let valores: ValoresHolerite = reciboPos?.valores || {}
      let código = reciboPos?.meta.codigoFuncionario || ''
      let competência = reciboPos?.meta.competencia || ''
      let cnpj = reciboPos?.meta.cnpj || ''
      let razão = reciboPos?.meta.razaoSocial || ''

      // 2º caminho (fallback): itens sem transform (posição indisponível) ou
      // recibo incompleto — parser antigo por texto, como antes.
      if (!reciboPos || !nome || qtdCampos(valores) === 0) {
        const meta = extrairMetadadosPaginaHolerite(página.texto, i)
        const valoresTexto = extrairValoresDeTexto(página.texto)
        // O linear NUNCA se mistura ao posicional: ele não distingue coluna —
        // código/referência de rubrica viram valor (9750, 871, 6,00 do VT 217,
        // 998...). Posicional leu algo → fica SÓ com o posicional (campo que o
        // recibo não trouxe fica ausente e é gravado 0 — fonte da verdade).
        // Posicional não leu nada (itens sem posição) → caminho linear inteiro.
        if (qtdCampos(valores) === 0) valores = valoresTexto
        if (!nome) nome = (meta.nomeFuncionario || '').trim()
        if (!código) código = meta.codigoFuncionario
        if (!competência) competência = meta.competencia
        if (!cnpj) cnpj = meta.cnpj
        if (!razão) razão = meta.razaoSocial
      }
      // Trava de segurança (layout CACAUS): nome lido = razão social/CNPJ é
      // FALHA DE PARSE — a página vai para ilegíveis com motivo, nunca vira
      // bloco 'Não identificados' com nome de empresa.
      if (nome && nomePareceEmpresa(nome)) {
        marcarIlegível(i, `nome lido como razão social/CNPJ ("${nome.slice(0, 60)}")`)
        continue
      }
      if (!nome || qtdCampos(valores) === 0) {
        // Tinha cara de recibo (CNPJ/rótulo do nome) mas não saiu nome/valores:
        // falha de parse anotada com motivo em vez de silêncio.
        if (cnpj || /Nome do Funcion[áa]ri/i.test(página.texto)) {
          marcarIlegível(i, !nome ? 'nome do funcionário ilegível' : 'nenhum valor de rubrica lido')
        }
        continue // sem recibo: ignorada
      }

      const chave = `${código || ''}|${normalizarNome(nome)}|${competência || ''}`
      const anterior = porChave.get(chave)
      // Dedup dupla via carbonada: primeira ocorrência vence.
      if (anterior) continue

      // Casamento CNPJ → loja de registro. CNPJ não casou com nenhuma loja:
      // cai na RETAGUARDA ('escritorio') — nunca espalha o colaborador por uma
      // loja errada nem deixa a coluna vazia (caso real: todos 'escritorio'
      // por CNPJ que não casava; agora o CNPJ vem do parser posicional).
      let registroLojaCodigo: string = 'RET'
      if (cnpj) {
        const { loja } = casarLojaPorEmpresa(
          razão,
          cnpj,
          empresasRecs,
          lojasRecs as unknown as Loja[],
        )
        registroLojaCodigo = loja?.codigo?.trim() || 'RET'
      }

      porChave.set(chave, {
        chave,
        nome,
        codigo: código,
        competencia: competência,
        registroLojaCodigo,
        valores,
      })
    } catch (erroProcessamento) {
      // Página lida mas processamento falhou: tratada como ilegível, não aborta.
      marcarIlegível(i, 'erro ao processar o recibo da página')
      continue
    }
  }
  const holerites = Array.from(porChave.values())
  if (!paginasIlegiveis.length) return holerites
  return { holerites, paginasIlegiveis, motivosIlegiveis, paginasTempo, paginasLidas }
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
  // Trava de segurança (layout CACAUS): chave de razão social/CNPJ nunca vira
  // vínculo — casaria TODA importação futura com um colaborador errado.
  if (nomePareceEmpresa(nomeHolerite)) {
    throw new Error(
      `"${nomeHolerite}" é razão social/CNPJ de empresa, não nome de funcionário — vínculo não gravado.`,
    )
  }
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
