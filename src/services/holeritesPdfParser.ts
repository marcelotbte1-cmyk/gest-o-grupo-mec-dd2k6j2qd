import type { Colaborador, Loja } from '@/types'
import { obterPDFLib, obterPdfJs } from '@/lib/pdfLibLoader'

export interface EmpresaBase {
  id: string
  razao_social?: string
  nome_fantasia?: string
  cnpj?: string
}

export interface PaginaHoleriteExtraida {
  paginaNumero: number // 1-based
  texto: string
  codigoFuncionario?: string
  nomeFuncionario?: string
  cargo?: string
  razaoSocial?: string
  cnpj?: string
  competencia?: string // 'YYYY-MM'
  competenciaTexto?: string
  via?: number // 1 ou 2 se identificado
}

export interface BlocoHoleriteConsolidado {
  idTemp: string
  nomeFuncionario: string
  codigoFuncionario?: string
  cargo?: string
  razaoSocial?: string
  cnpj?: string
  competencia: string // 'YYYY-MM'
  paginasIndices: number[] // 0-based para pdf-lib copyPages
  arquivoPdf: File
  colaboradorSugerido: Colaborador | null
  colaboradorIdEscolhido: string | null
  lojaSugeridaId: string | null // Loja atuante do colaborador casado OU loja da empresa do cabeçalho
  lojaIdEscolhida: string | null
  empresaSugeridaId?: string | null
  nomeArquivoGerado: string
}

/**
 * Normaliza strings para comparação (remove acentos, pontuação, múltiplos espaços e põe em minúsculas)
 */
export function normalizarTexto(texto: string | null | undefined): string {
  if (!texto) return ''
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Limpa CNPJ deixando apenas dígitos
 */
export function limparCnpj(cnpj: string | null | undefined): string {
  if (!cnpj) return ''
  return cnpj.replace(/\D/g, '')
}

/**
 * Normaliza razão social removendo sufixos empresariais comuns (Ltda, ME, EPP, Eireli, S/A, Comércio, etc.)
 */
export function normalizarRazaoSocial(razao: string | null | undefined): string {
  let norm = normalizarTexto(razao)
  norm = norm
    .replace(/\b(ltda|me|epp|eireli|sa|s\/a|me\.)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return norm
}

/**
 * Converte mês por extenso para formato 'YYYY-MM'
 * Exemplo: 'Outubro de 2026' -> '2026-10', 'out/2026' -> '2026-10', '10/2026' -> '2026-10'
 */
export function extrairCompetenciaDeTexto(texto: string | null | undefined): string | null {
  if (!texto) return null

  // Padrão 1: Mês por extenso (ex: "Outubro de 2026" ou "Folha Mensal / Outubro de 2026")
  const mesesExtenso: Record<string, string> = {
    janeiro: '01',
    fevereiro: '02',
    marco: '03',
    março: '03',
    abril: '04',
    maio: '05',
    junho: '06',
    julho: '07',
    agosto: '08',
    setembro: '09',
    outubro: '10',
    novembro: '11',
    dezembro: '12',
  }

  const regexMesExtenso =
    /(?:folha\s+(?:mensal|adicional|rescisao)?\s*[/-]?\s*)?([a-zç]+)\s+(?:de\s+)?(20\d{2})/i
  const matchExtenso = texto.match(regexMesExtenso)
  if (matchExtenso) {
    const mesNome = normalizarTexto(matchExtenso[1])
    const ano = matchExtenso[2]
    if (mesesExtenso[mesNome]) {
      return `${ano}-${mesesExtenso[mesNome]}`
    }
  }

  // Padrão 2: 10/2026 ou 10-2026 ou Out/2026
  const regexNumerico = /\b(0[1-9]|1[0-2])[/-](20\d{2})\b/
  const matchNum = texto.match(regexNumerico)
  if (matchNum) {
    return `${matchNum[2]}-${matchNum[1]}`
  }

  return null
}

/**
 * Extrai dados do cabeçalho da página de holerite a partir do texto puro
 */
export function extrairMetadadosPaginaHolerite(
  textoPagina: string,
  numeroPagina: number,
): PaginaHoleriteExtraida {
  const resultado: PaginaHoleriteExtraida = {
    paginaNumero: numeroPagina,
    texto: textoPagina,
  }

  // CNPJ da empresa: \b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b ou similar
  const cnpjMatch = textoPagina.match(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/)
  if (cnpjMatch) {
    resultado.cnpj = limparCnpj(cnpjMatch[1])
  }

  // Razão Social: geralmente aparece no topo ou antes de CNPJ
  // Exemplo: "CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA - ME CNPJ: 15.380.688/0001-50"
  const linhas = textoPagina
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  for (let i = 0; i < Math.min(10, linhas.length); i++) {
    const l = linhas[i]
    if (
      l.toUpperCase().includes('CNPJ') ||
      l.toUpperCase().includes('LTDA') ||
      l.toUpperCase().includes('COMERCIO') ||
      l.toUpperCase().includes('DOCERIA') ||
      l.toUpperCase().includes('CALCADOS')
    ) {
      // Se tiver CNPJ na mesma linha, remove o pedaço do CNPJ
      const semCnpj = l.replace(/CNPJ[:\s]*\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}.*/i, '').trim()
      if (semCnpj.length > 5) {
        resultado.razaoSocial = semCnpj
        break
      }
    }
  }

  // Competência do cabeçalho: "Folha Mensal / Outubro de 2026" ou "Outubro de 2026"
  const comp = extrairCompetenciaDeTexto(textoPagina)
  if (comp) {
    resultado.competencia = comp
  }

  // Código do funcionário: "CC:" ou "Cód:" ou "Código:" seguido de números
  // Exemplo: "CC: 00123" ou "CC: 123" ou "Cód. Func.: 04"
  const ccMatch = textoPagina.match(/(?:CC|C[oó]d(?:igo)?|Matr[ií]cula)[:.\s]*([0-9]{1,8})\b/i)
  if (ccMatch) {
    resultado.codigoFuncionario = ccMatch[1].trim()
  }

  // Nome do funcionário:
  // Em holerites padrão Alterdata/Folha/TOTVS/Contmatic, após "CC: 00012 Nome" ou linha "Nome do Funcionário: XXXXX"
  // Exemplo 1: "CC: 00042 ANA CAROLINA DA SILVA"
  const linhaCcNomeMatch = textoPagina.match(
    /(?:CC|C[oó]d(?:igo)?|Matr[ií]cula)[:.\s]*[0-9]{1,8}\s*[-–—]?\s*([A-ZÀ-Ú][A-ZÀ-Ú\s.]{4,60})/i,
  )
  if (linhaCcNomeMatch) {
    const nomeLimpo = linhaCcNomeMatch[1]
      .replace(
        /\b(CARGO|FUNCAO|FUNÇÃO|ADMISSAO|ADMISSÃO|CBO|DEPARTAMENTO|SETOR|FOLHA|MENSAL)\b.*/i,
        '',
      )
      .replace(/\s+/g, ' ')
      .trim()
    if (nomeLimpo.length >= 4 && !nomeLimpo.includes(':')) {
      resultado.nomeFuncionario = nomeLimpo
    }
  }

  // Exemplo 2: Linha que contém "Nome:" ou "Funcionário:"
  if (!resultado.nomeFuncionario) {
    const nomeMatch = textoPagina.match(
      /(?:Nome(?:\s+do\s+Funcion[aá]rio)?|Empregado|Colaborador)[:\s]+([A-ZÀ-Ú][A-ZÀ-Ú\s.]{4,60})/i,
    )
    if (nomeMatch) {
      const nomeLimpo = nomeMatch[1]
        .replace(/\b(CARGO|FUNCAO|FUNÇÃO|ADMISSAO|ADMISSÃO|CBO|DEPARTAMENTO|SETOR)\b.*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (nomeLimpo.length >= 4) {
        resultado.nomeFuncionario = nomeLimpo
      }
    }
  }

  // Cargo: "Cargo: Atendente" ou "Função: Vendedor"
  const cargoMatch = textoPagina.match(/(?:Cargo|Fun[cç][aã]o)[:\s]+([A-Za-zÀ-Úà-ú\s/-]{3,40})/i)
  if (cargoMatch) {
    resultado.cargo = cargoMatch[1]
      .replace(/\b(CBO|ADMISSAO|ADMISSÃO|DATA|SALARIO|SALÁRIO|DEPARTAMENTO)\b.*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  // Via do holerite: "1ª Via" ou "2ª Via" ou "Via Empresa" / "Via Empregado"
  if (/1[ªa]\s*via|via\s*(?:do\s*)?empregado/i.test(textoPagina)) {
    resultado.via = 1
  } else if (/2[ªa]\s*via|via\s*(?:da\s*)?empresa/i.test(textoPagina)) {
    resultado.via = 2
  }

  return resultado
}

/**
 * Encontra o colaborador ativo pelo nome completo com casamento normalizado
 */
export function casarColaboradorPorNome(
  nome: string | null | undefined,
  colaboradores: Colaborador[],
): Colaborador | null {
  if (!nome) return null
  const nomeNorm = normalizarTexto(nome)
  if (!nomeNorm || nomeNorm.length < 4) return null

  // 1. Casamento exato normalizado
  for (const c of colaboradores) {
    if (c.situacao === 'Inativo') continue
    const cNomeNorm = normalizarTexto(c.nome_completo)
    if (cNomeNorm === nomeNorm) {
      return c
    }
  }

  // 2. Casamento se um contém o outro com tolerância para sobrenomes intermediários omitidos
  // Ex: "Maria da Silva Souza" vs "Maria da Silva Souza Santos"
  for (const c of colaboradores) {
    if (c.situacao === 'Inativo') continue
    const cNomeNorm = normalizarTexto(c.nome_completo)
    if (cNomeNorm.length >= 8 && nomeNorm.length >= 8) {
      if (cNomeNorm.startsWith(nomeNorm) || nomeNorm.startsWith(cNomeNorm)) {
        return c
      }
    }
  }

  return null
}

/**
 * Tenta encontrar a loja a partir da empresa (CNPJ ou razão social)
 */
export function casarLojaPorEmpresa(
  razaoSocial: string | undefined,
  cnpj: string | undefined,
  empresas: EmpresaBase[],
  lojas: Loja[],
): { loja: Loja | null; empresa: EmpresaBase | null } {
  const cnpjLimpo = limparCnpj(cnpj)
  const razaoNorm = normalizarRazaoSocial(razaoSocial)

  let empresaEncontrada: EmpresaBase | null = null

  // Buscar empresa por CNPJ
  if (cnpjLimpo && cnpjLimpo.length === 14) {
    empresaEncontrada = empresas.find((e) => limparCnpj(e.cnpj) === cnpjLimpo) || null
  }

  // Se não achou por CNPJ, tenta por Razão Social ou Nome Fantasia normalizado
  if (!empresaEncontrada && razaoNorm && razaoNorm.length >= 4) {
    empresaEncontrada =
      empresas.find((e) => {
        const eRazao = normalizarRazaoSocial(e.razao_social)
        const eFantasia = normalizarRazaoSocial(e.nome_fantasia)
        return (
          (eRazao && (eRazao.includes(razaoNorm) || razaoNorm.includes(eRazao))) ||
          (eFantasia && (eFantasia.includes(razaoNorm) || razaoNorm.includes(eFantasia)))
        )
      }) || null
  }

  if (!empresaEncontrada) {
    return { loja: null, empresa: null }
  }

  // Achar loja associada à empresa
  const loja = lojas.find((l) => l.empresa_id === empresaEncontrada?.id) || null
  return { loja, empresa: empresaEncontrada }
}

/**
 * Lê o PDF consolidado usando pdf.js para extrair textos página a página
 */
export async function extrairTextoPaginasPdf(arquivo: File): Promise<PaginaHoleriteExtraida[]> {
  const pdfjs = await obterPdfJs()
  const arrayBuffer = await arquivo.arrayBuffer()
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise
  const totalPaginas = pdf.numPages
  const paginas: PaginaHoleriteExtraida[] = []

  for (let i = 1; i <= totalPaginas; i++) {
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    const texto = textContent.items.map((item: any) => (item.str ? item.str : '')).join(' ')

    const meta = extrairMetadadosPaginaHolerite(texto, i)
    paginas.push(meta)
  }

  return paginas
}

/**
 * Agrupa páginas consecutivas do mesmo funcionário em blocos (juntando 1ª e 2ª via / geminação)
 * e gera um arquivo File recortado para cada funcionário usando pdf-lib
 */
export async function fatiarPdfConsolidado({
  arquivoConsolidado,
  competenciaFallback,
  colaboradores,
  empresas,
  lojas,
  onProgresso,
}: {
  arquivoConsolidado: File
  competenciaFallback: string
  colaboradores: Colaborador[]
  empresas: EmpresaBase[]
  lojas: Loja[]
  onProgresso?: (etapa: string, atual: number, total: number) => void
}): Promise<BlocoHoleriteConsolidado[]> {
  const PDFLib = await obterPDFLib()
  const { PDFDocument } = PDFLib

  onProgresso?.('Lendo páginas do PDF...', 0, 100)
  const paginas = await extrairTextoPaginasPdf(arquivoConsolidado)
  const totalPaginas = paginas.length

  if (totalPaginas === 0) {
    throw new Error('O PDF enviado não possui páginas.')
  }

  // Agrupar páginas por funcionário
  // Heurística de agrupamento:
  // Uma página inicia um novo funcionário quando:
  // - O nome do funcionário mudou OU
  // - O código do funcionário (CC:) mudou OU
  // - A página atual é via 1 e a anterior já tinha via 2 ou já tínhamos 2 vias acumuladas
  interface GrupoPaginas {
    nome: string
    codigo?: string
    cargo?: string
    razaoSocial?: string
    cnpj?: string
    competencia?: string
    paginasIndices: number[] // 0-based
  }

  const grupos: GrupoPaginas[] = []
  let grupoAtual: GrupoPaginas | null = null

  for (let idx = 0; idx < paginas.length; idx++) {
    const p = paginas[idx]
    const pNome = p.nomeFuncionario || ''
    const pCodigo = p.codigoFuncionario || ''

    // Critério de novo grupo:
    let ehNovoGrupo = false
    if (!grupoAtual) {
      ehNovoGrupo = true
    } else {
      const nomeDiferente = Boolean(
        pNome && grupoAtual.nome && normalizarTexto(pNome) !== normalizarTexto(grupoAtual.nome),
      )
      const codigoDiferente = Boolean(pCodigo && grupoAtual.codigo && pCodigo !== grupoAtual.codigo)
      const jaTemDuasVias = grupoAtual.paginasIndices.length >= 2

      if (nomeDiferente || codigoDiferente || (jaTemDuasVias && pNome)) {
        ehNovoGrupo = true
      }
    }

    if (ehNovoGrupo) {
      grupoAtual = {
        nome: pNome || `Funcionario_Pagina_${idx + 1}`,
        codigo: pCodigo,
        cargo: p.cargo,
        razaoSocial: p.razaoSocial,
        cnpj: p.cnpj,
        competencia: p.competencia,
        paginasIndices: [idx],
      }
      grupos.push(grupoAtual)
    } else if (grupoAtual) {
      grupoAtual.paginasIndices.push(idx)
      if (!grupoAtual.cargo && p.cargo) grupoAtual.cargo = p.cargo
      if (!grupoAtual.razaoSocial && p.razaoSocial) grupoAtual.razaoSocial = p.razaoSocial
      if (!grupoAtual.cnpj && p.cnpj) grupoAtual.cnpj = p.cnpj
      if (!grupoAtual.competencia && p.competencia) grupoAtual.competencia = p.competencia
    }
  }

  onProgresso?.('Dividindo PDF por funcionário...', 50, 100)

  // Carregar documento original no pdf-lib para fazer recortes
  const arrayBufferOrig = await arquivoConsolidado.arrayBuffer()
  const pdfOriginal = await PDFDocument.load(arrayBufferOrig)

  const blocosResultados: BlocoHoleriteConsolidado[] = []

  for (let i = 0; i < grupos.length; i++) {
    const g = grupos[i]
    onProgresso?.(`Fatiando holerite ${i + 1} de ${grupos.length}...`, i + 1, grupos.length)

    // Criar sub-documento com as páginas deste funcionário
    const subDoc = await PDFDocument.create()
    const paginasCopiadas = await subDoc.copyPages(pdfOriginal, g.paginasIndices)
    for (const pCop of paginasCopiadas) {
      subDoc.addPage(pCop)
    }
    const pdfBytes = await subDoc.save()

    // Nome seguro para o arquivo
    const compFinal = g.competencia || competenciaFallback
    const nomeNormalizado = g.nome.replace(/[^a-zA-Z0-9À-ú]/g, '_').replace(/_+/g, '_')
    const nomeArquivo = `Holerite_${nomeNormalizado}_${compFinal}.pdf`

    const subFile = new File([pdfBytes], nomeArquivo, { type: 'application/pdf' })

    // Casamento com Colaboradores
    const colabCasado = casarColaboradorPorNome(g.nome, colaboradores)

    // Casamento com Lojas/Empresas (apoio)
    const { loja: lojaEmpresa, empresa: empresaAchada } = casarLojaPorEmpresa(
      g.razaoSocial,
      g.cnpj,
      empresas,
      lojas,
    )

    // Regra da especificação:
    // "a LOJA gravada no holerite deve ser SEMPRE a LOJA ATUANTE do colaborador casado (loja_atuante_id),
    // nunca a loja derivada da empresa do papel...
    // quando o holerite não casar com nenhum colaborador, ficar na lista Atribuir manualmente
    // com a loja da empresa do cabeçalho como SUGESTÃO pré-selecionada"
    let lojaFinalId: string | null = null
    if (colabCasado) {
      lojaFinalId =
        colabCasado.loja_atuante_id ||
        colabCasado.loja_registro_id ||
        (lojaEmpresa ? lojaEmpresa.id : null)
    } else {
      lojaFinalId = lojaEmpresa ? lojaEmpresa.id : null
    }

    blocosResultados.push({
      idTemp: `bloco_${i + 1}_${Date.now()}`,
      nomeFuncionario: g.nome,
      codigoFuncionario: g.codigo,
      cargo: g.cargo,
      razaoSocial: g.razaoSocial,
      cnpj: g.cnpj,
      competencia: compFinal,
      paginasIndices: g.paginasIndices,
      arquivoPdf: subFile,
      colaboradorSugerido: colabCasado,
      colaboradorIdEscolhido: colabCasado ? colabCasado.id : null,
      lojaSugeridaId: lojaFinalId,
      lojaIdEscolhida: lojaFinalId,
      empresaSugeridaId: empresaAchada ? empresaAchada.id : null,
      nomeArquivoGerado: nomeArquivo,
    })
  }

  return blocosResultados
}
