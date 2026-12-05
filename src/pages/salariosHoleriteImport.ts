// Importação de holerites em PDF para o módulo Salários (Financeiro):
// extrai por recibo o líquido e as rubricas codificadas da folha, dedup por
// código+nome+competência e traduz o CNPJ da empresa em loja de registro.
// Nenhum valor fica fixado aqui — tudo vem do PDF enviado pelo usuário.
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
}

export interface HoleriteRecebido {
  chave: string
  nome: string
  codigo?: string
  competencia?: string // 'YYYY-MM'
  registroLojaCodigo?: string
  valores: ValoresHolerite
}

// Rúbricas com código fixo na folha: o código precede a descrição e o valor.
// Lookarounds evitam casar "294" dentro de "1.294,00".
const ANCORAS: { campo: keyof ValoresHolerite; re: RegExp }[] = [
  { campo: 'decimo_terceiro', re: /(?:^|[^0-9])13[ºo°]?\s*sal[aá]ri/gi },
  { campo: 'adiantamento', re: /(?:^|[^0-9.])981(?![0-9.,])/g },
  { campo: 'vale_transporte', re: /(?:^|[^0-9.])294(?![0-9.,])/g },
  { campo: 'alimentacao', re: /(?:^|[^0-9.])241(?![0-9.,])/g },
  { campo: 'combustivel', re: /(?:^|[^0-9.])361(?![0-9.,])/g },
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
    const fim = i + 1 < hits.length ? hits[i + 1].anchorStart : texto.length
    const v = ultimoValorDeSegmento(texto.slice(hits[i].anchorEnd, fim))
    if (v != null) valores[hits[i].campo] = v // última ocorrência vence (2ª via no fim da página)
  }
  return valores
}

function qtdCampos(v: ValoresHolerite): number {
  return Object.values(v).filter((x) => x != null && x > 0).length
}

// Lê o PDF página a página (cada página = um recibo) e consolida recibos
// duplicados (1ª/2ª via) pela chave código|nome|competência.
export async function extrairHoleritesDoPdf(arquivo: File): Promise<HoleriteRecebido[]> {
  const pdfjs = await obterPdfJs()
  const buffer = await arquivo.arrayBuffer()
  const pdf = await pdfjs.getDocument({ data: buffer }).promise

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
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    const texto = tc.items.map((it: any) => (it.str ? it.str : '')).join(' ')
    if (!texto.trim()) continue
    const meta = extrairMetadadosPaginaHolerite(texto, i)
    const nome = (meta.nomeFuncionario || '').trim()
    const valores = extrairValoresDeTexto(texto)
    if (!nome || qtdCampos(valores) === 0) continue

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
  }
  return Array.from(porChave.values())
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
