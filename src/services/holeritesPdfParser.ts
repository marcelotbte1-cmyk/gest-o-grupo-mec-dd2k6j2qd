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
  cpf?: string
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
  cpf?: string
  cargo?: string
  razaoSocial?: string
  cnpj?: string
  competencia: string // 'YYYY-MM'
  paginasIndices: number[] // 0-based para pdf-lib copyPages
  arquivoPdf: File
  colaboradorSugerido: Colaborador | null
  colaboradorIdEscolhido: string | null
  lojaSugeridaId: string | null // Loja atuante do colaborador casado
  lojaIdEscolhida: string | null
  empresaSugeridaId?: string | null
  nomeArquivoGerado: string
}

/**
 * IDs fixos de lojas virtuais conhecidas (locais de arquivamento válidos para colaboradores centralizados em holerites)
 */
export const LOJA_ID_CANAIS_VIRTUAL = 'lasdb60j4uujslt'
export const LOJA_ID_RETAGUARDA_VIRTUAL = 'bu6xg2jtq1br3x6'

/**
 * Limpa termos de cabeçalho colados ao nome do colaborador
 * Exemplo: "Código MARIA LAURA LOBO DA SILVA Nome do Funcionári" -> "MARIA LAURA LOBO DA SILVA"
 */
export function limparNomeExtraido(nomeBruto: string | null | undefined): string {
  if (!nomeBruto) return ''
  let limpo = nomeBruto

  // Rótulos de cabeçalhos que vêm antes do nome
  limpo = limpo.replace(
    /^(?:c[oó]digo|cod\.?|cc:?|matr[ií]cula|nome\s+do\s+funcion[aá]rio|funcion[aá]rio|empregado|colaborador)[:.\s\d-]*/i,
    '',
  )

  // Rótulos de cabeçalhos ou dados que vêm depois do nome
  limpo = limpo.replace(
    /\b(?:nome\s+do\s+funcion[aá]ri\w*|nome\s+do\s+empregad\w*|cbo|cargo|fun[cç][aã]o|admiss[aã]o|departamento|setor|folha|mensal|banco|agencia|cc|salario|sal[aá]rio)\b.*/i,
    '',
  )

  // Remover números isolados ou pontuação solta (ex: CC: 170)
  limpo = limpo.replace(/\b\d{1,8}\b/g, '')
  limpo = limpo.replace(/[^\p{L}\s.'-]/gu, ' ')
  limpo = limpo.replace(/\s+/g, ' ').trim()

  return limpo
}

/**
 * Calcula a distância de Levenshtein entre duas strings
 */
export function distanciaLevenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  const matrix: number[][] = []
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i]
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1]
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substituição
          matrix[i][j - 1] + 1, // inserção
          matrix[i - 1][j] + 1, // remoção
        )
      }
    }
  }

  return matrix[b.length][a.length]
}

/**
 * Calcula similaridade entre duas strings (0 a 1)
 */
export function similaridadeTexto(a: string, b: string): number {
  const normA = normalizarTexto(a)
  const normB = normalizarTexto(b)
  if (!normA || !normB) return 0
  if (normA === normB) return 1

  const maxLen = Math.max(normA.length, normB.length)
  if (maxLen === 0) return 1
  const dist = distanciaLevenshtein(normA, normB)
  return (maxLen - dist) / maxLen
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

  // CPF do funcionário caso conste no corpo da página
  // Padrão: "CPF: 123.456.789-00" ou "CPF: 12345678900"
  const cpfMatch = textoPagina.match(/\bCPF[:\s]*([0-9]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9]{2})\b/i)
  if (cpfMatch) {
    resultado.cpf = cpfMatch[1].replace(/\D/g, '')
  }

  // Código do funcionário: "CC:" ou "Cód:" ou "Código:" seguido de números
  // Exemplo: "CC: 00123" ou "CC: 123" ou "Cód. Func.: 04" ou "Código 170"
  const ccMatch = textoPagina.match(/(?:CC|C[oó]d(?:igo)?|Matr[ií]cula)[:.\s]*([0-9]{1,8})\b/i)
  if (ccMatch) {
    resultado.codigoFuncionario = ccMatch[1].trim()
  }

  // Extração do Nome do Funcionário com limpeza de rótulos de cabeçalhos colados
  // No PDF consolidado Alterdata/Folha contábil comum, aparecem padrões como:
  // "Código Nome do Funcionário CBO Cargo Admissão"
  // "000170 MARIA LAURA LOBO DA SILVA 5211-10 ATENDENTE 01/10/2023"
  // ou "Código MARIA LAURA LOBO DA SILVA Nome do Funcionári"
  // ou "CC: 170 MARIA LAURA LOBO DA SILVA"
  // ou "Nome do Funcionário: MARIA LAURA LOBO DA SILVA"
  let nomeExtraido: string | null = null

  // Padrão A: "Nome do Funcionário[: ] <NOME>"
  const matchNomeRotulo = textoPagina.match(
    /(?:Nome(?:\s+do)?\s+(?:Funcion[aá]rio|Colaborador|Empregado))[:\s]+([A-ZÀ-Úa-zà-ú\s.'-]{4,60})/i,
  )
  if (matchNomeRotulo) {
    nomeExtraido = limparNomeExtraido(matchNomeRotulo[1])
  }

  // Padrão B: "CC: NNN <NOME>" ou "Código NNN <NOME>" ou "<NNN> <NOME>"
  if (!nomeExtraido) {
    const linhaCcNomeMatch = textoPagina.match(
      /(?:CC|C[oó]d(?:igo)?|Matr[ií]cula)[:.\s]*[0-9]{1,8}\s*[-–—]?\s*([A-ZÀ-Úa-zà-ú\s.'-]{4,60})/i,
    )
    if (linhaCcNomeMatch) {
      nomeExtraido = limparNomeExtraido(linhaCcNomeMatch[1])
    }
  }

  // Padrão C: "Código <NOME> Nome do Funcionário" (rótulos de tabela invertidos/mesclados pelo layout do PDF)
  if (!nomeExtraido) {
    const matchRotuloInvertido = textoPagina.match(
      /(?:C[oó]digo|CC[:.\s]*\d*)\s+([A-ZÀ-Ú\s]{5,50}?)\s+(?:Nome(?:\s+do\s+Funcion[aá]rio)?|CBO|Cargo|Fun[cç][aã]o|Admiss[aã]o)/i,
    )
    if (matchRotuloInvertido) {
      nomeExtraido = limparNomeExtraido(matchRotuloInvertido[1])
    }
  }

  // Padrão D: Linha genérica com "Colaborador:" ou "Empregado:"
  if (!nomeExtraido) {
    const matchEmpregado = textoPagina.match(
      /(?:Empregado|Colaborador)[:\s]+([A-ZÀ-Úa-zà-ú\s.'-]{4,60})/i,
    )
    if (matchEmpregado) {
      nomeExtraido = limparNomeExtraido(matchEmpregado[1])
    }
  }

  if (nomeExtraido && nomeExtraido.length >= 4) {
    resultado.nomeFuncionario = nomeExtraido
  }

  // Cargo: "Cargo: Atendente" ou "Função: Vendedor"
  const cargoMatch = textoPagina.match(/(?:Cargo|Fun[cç][aã]o)[:\s]+([A-Za-zÀ-Úà-ú\s/-]{3,40})/i)
  if (cargoMatch) {
    resultado.cargo = cargoMatch[1]
      .replace(
        /\b(CBO|ADMISSAO|ADMISSÃO|DATA|SALARIO|SALÁRIO|DEPARTAMENTO|SETOR|BANCO|AGENCIA)\b.*/i,
        '',
      )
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
 * Normaliza CPF para apenas 11 dígitos numéricos
 */
export function limparCpf(cpf: string | null | undefined): string {
  if (!cpf) return ''
  return cpf.replace(/\D/g, '')
}

/**
 * Encontra o colaborador ativo por CPF ou pelo nome completo com casamento tolerante
 * - Prioridade 1: CPF limpo de 11 dígitos se presente
 * - Prioridade 2: Nome exato normalizado (com e sem acento/caixa)
 * - Prioridade 3: Nome limpo com prefixo/sufixo idêntico
 * - Prioridade 4: Primeiro nome + Último sobrenome idênticos (quando nomes têm pelo menos 2 partes)
 * - Prioridade 5: Similaridade de Levenshtein >= 0.85
 */
export function casarColaboradorPorNome(
  nomeOuTexto: string | null | undefined,
  colaboradores: Colaborador[],
  cpf?: string | null | undefined,
): Colaborador | null {
  const cpfLimpo = limparCpf(cpf)
  // 1. Casamento por CPF (prioridade máxima se vier no holerite)
  if (cpfLimpo.length === 11) {
    const achadoPorCpf = colaboradores.find(
      (c) => c.situacao !== 'Inativo' && limparCpf(c.cpf) === cpfLimpo,
    )
    if (achadoPorCpf) {
      return achadoPorCpf
    }
  }

  if (!nomeOuTexto) return null
  const nomeLimpo = limparNomeExtraido(nomeOuTexto)
  const nomeNorm = normalizarTexto(nomeLimpo || nomeOuTexto)
  if (!nomeNorm || nomeNorm.length < 3) return null

  const ativos = colaboradores.filter((c) => c.situacao !== 'Inativo')

  // 2. Casamento exato normalizado
  for (const c of ativos) {
    const cNomeNorm = normalizarTexto(c.nome_completo)
    if (cNomeNorm === nomeNorm) {
      return c
    }
  }

  // 3. Casamento onde um começa com o outro (ex: nomes abreviados no final)
  for (const c of ativos) {
    const cNomeNorm = normalizarTexto(c.nome_completo)
    if (cNomeNorm.length >= 6 && nomeNorm.length >= 6) {
      if (cNomeNorm.startsWith(nomeNorm) || nomeNorm.startsWith(cNomeNorm)) {
        return c
      }
    }
  }

  // 4. Primeiro nome + Último sobrenome idênticos
  const partesBusca = nomeNorm.split(' ').filter((p) => p.length > 2)
  if (partesBusca.length >= 2) {
    const primeiro = partesBusca[0]
    const ultimo = partesBusca[partesBusca.length - 1]

    const candidatosPrimeiroEUltimo = ativos.filter((c) => {
      const cPartes = normalizarTexto(c.nome_completo)
        .split(' ')
        .filter((p) => p.length > 2)
      if (cPartes.length < 2) return false
      return cPartes[0] === primeiro && cPartes[cPartes.length - 1] === ultimo
    })

    if (candidatosPrimeiroEUltimo.length === 1) {
      return candidatosPrimeiroEUltimo[0]
    }
  }

  // 5. Maior similaridade acima de 0.82
  let melhorScore = 0
  let melhorColaborador: Colaborador | null = null

  for (const c of ativos) {
    const cNomeNorm = normalizarTexto(c.nome_completo)
    const score = similaridadeTexto(nomeNorm, cNomeNorm)
    if (score > melhorScore) {
      melhorScore = score
      melhorColaborador = c
    }
  }

  if (melhorScore >= 0.82 && melhorColaborador) {
    return melhorColaborador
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
  interface GrupoPaginas {
    nome: string
    codigo?: string
    cpf?: string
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
    const pCpf = p.cpf || ''

    // Critério de novo grupo:
    let ehNovoGrupo = false
    if (!grupoAtual) {
      ehNovoGrupo = true
    } else {
      const nomeDiferente = Boolean(
        pNome && grupoAtual.nome && normalizarTexto(pNome) !== normalizarTexto(grupoAtual.nome),
      )
      const codigoDiferente = Boolean(pCodigo && grupoAtual.codigo && pCodigo !== grupoAtual.codigo)
      const cpfDiferente = Boolean(pCpf && grupoAtual.cpf && pCpf !== grupoAtual.cpf)
      const jaTemDuasVias = grupoAtual.paginasIndices.length >= 2

      if (nomeDiferente || codigoDiferente || cpfDiferente || (jaTemDuasVias && pNome)) {
        ehNovoGrupo = true
      }
    }

    if (ehNovoGrupo) {
      grupoAtual = {
        nome: pNome || `Funcionario_Pagina_${idx + 1}`,
        codigo: pCodigo,
        cpf: pCpf,
        cargo: p.cargo,
        razaoSocial: p.razaoSocial,
        cnpj: p.cnpj,
        competencia: p.competencia,
        paginasIndices: [idx],
      }
      grupos.push(grupoAtual)
    } else if (grupoAtual) {
      grupoAtual.paginasIndices.push(idx)
      if (!grupoAtual.cpf && p.cpf) grupoAtual.cpf = p.cpf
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
    const nomeLimpoParaArquivo = limparNomeExtraido(g.nome) || g.nome
    const nomeNormalizado = nomeLimpoParaArquivo
      .replace(/[^a-zA-Z0-9À-ú]/g, '_')
      .replace(/_+/g, '_')
    const nomeArquivo = `Holerite_${nomeNormalizado}_${compFinal}.pdf`

    const subFile = new File([pdfBytes], nomeArquivo, { type: 'application/pdf' })

    // Casamento com Colaboradores ativos tolerante a rótulos e por CPF/nome
    const colabCasado = casarColaboradorPorNome(g.nome, colaboradores, g.cpf)

    // Casamento com Empresas (apenas apoio)
    const { empresa: empresaAchada } = casarLojaPorEmpresa(g.razaoSocial, g.cnpj, empresas, lojas)

    // Regras de negócio estritas solicitadas pelo usuário:
    // (1) Tanto Retaguarda (bu6xg2jtq1br3x6) quanto Canais (lasdb60j4uujslt) são locais de arquivamento válidos (como se fossem lojas) para colaboradores centralizados.
    // (2) Loja gravada no holerite = loja_atuante_id (ou loja_registro_id) do colaborador ativo casado.
    // (3) NÃO casados: campo colaborador e loja em branco para atribuição manual, SEM sugestão automática de loja.
    let lojaFinalId: string | null = null
    if (colabCasado) {
      const lAtuante = colabCasado.loja_atuante_id || colabCasado.loja_registro_id || null
      if (lAtuante) {
        lojaFinalId = lAtuante
      }
    }

    blocosResultados.push({
      idTemp: `bloco_${i + 1}_${Date.now()}`,
      nomeFuncionario: limparNomeExtraido(g.nome) || g.nome,
      codigoFuncionario: g.codigo,
      cpf: g.cpf,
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
