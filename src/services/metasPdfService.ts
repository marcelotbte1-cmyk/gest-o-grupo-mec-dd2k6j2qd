import { obterPDFLib } from '@/lib/pdfLibLoader'
import pb from '@/lib/pocketbase/client'
import type { Loja, MetaMensal } from '@/types'

/**
 * Definição estrita das lojas L1 a L11 conforme briefing do usuário:
 * LOJA | NOME DA LOJA
 * L1 CACAU SHOW TAUBATÉ SHOPPING
 * L2 CACAU SHOW CENTRO I
 * L3 UNDER DOWN
 * L4 HAVAIANAS TAUBATÉ SHOPPING
 * L5 CACAU SHOW PATIO PINDA
 * L6 PINFO DOCE TAUBATE SHOPPING
 * L7 CACAU SHOW CENTRO II
 * L8 CACAU SHOW SANTA TERESINHA
 * L9 HAVAIANAS TAUBATE CENTRO
 * L10 HAVAIANAS PATIO PINDA
 * L11 PINDO DOCE TAUBATE CENTRO
 */
export const LOJA_CANAIS_ID = 'lasdb60j4uujslt'

export interface LojaMetaPdfDef {
  codigoRotulo: string // 'L1', 'L2', ..., 'CANAIS'
  numero: number
  nomeExibicao: string // Rótulo verbatim informado pelo usuário
  tipoMarca: 'cacau' | 'havaianas' | 'outra' | 'canais'
  lojaIdFixo?: string
}

export const LOJAS_PDF_DEFINICAO: LojaMetaPdfDef[] = [
  {
    codigoRotulo: 'L1',
    numero: 1,
    nomeExibicao: 'CACAU SHOW TAUBATÉ SHOPPING',
    tipoMarca: 'cacau',
  },
  {
    codigoRotulo: 'L2',
    numero: 2,
    nomeExibicao: 'CACAU SHOW CENTRO I',
    tipoMarca: 'cacau',
  },
  {
    codigoRotulo: 'L3',
    numero: 3,
    nomeExibicao: 'UNDER DOWN',
    tipoMarca: 'outra',
  },
  {
    codigoRotulo: 'L4',
    numero: 4,
    nomeExibicao: 'HAVAIANAS TAUBATÉ SHOPPING',
    tipoMarca: 'havaianas',
  },
  {
    codigoRotulo: 'L5',
    numero: 5,
    nomeExibicao: 'CACAU SHOW PATIO PINDA',
    tipoMarca: 'cacau',
  },
  {
    codigoRotulo: 'L6',
    numero: 6,
    nomeExibicao: 'PINFO DOCE TAUBATE SHOPPING',
    tipoMarca: 'outra',
  },
  {
    codigoRotulo: 'L7',
    numero: 7,
    nomeExibicao: 'CACAU SHOW CENTRO II',
    tipoMarca: 'cacau',
  },
  {
    codigoRotulo: 'L8',
    numero: 8,
    nomeExibicao: 'CACAU SHOW SANTA TERESINHA',
    tipoMarca: 'cacau',
  },
  {
    codigoRotulo: 'L9',
    numero: 9,
    nomeExibicao: 'HAVAIANAS TAUBATE CENTRO',
    tipoMarca: 'havaianas',
  },
  {
    codigoRotulo: 'L10',
    numero: 10,
    nomeExibicao: 'HAVAIANAS PATIO PINDA',
    tipoMarca: 'havaianas',
  },
  {
    codigoRotulo: 'L11',
    numero: 11,
    nomeExibicao: 'PINDO DOCE TAUBATE CENTRO',
    tipoMarca: 'outra',
  },
  {
    codigoRotulo: 'L12',
    numero: 12,
    nomeExibicao: 'CANAIS — Vendas Corporativas',
    tipoMarca: 'canais',
    lojaIdFixo: LOJA_CANAIS_ID,
  },
]

export interface LinhaRelatorioMetasPdf {
  codigoRotulo: string // L1..L11
  nomeLoja: string
  m1: number | null
  m2: number | null
  m3: number | null
  temRegistro: boolean
}

export interface RelatorioMetasPdfDados {
  competencia: string // 'YYYY-MM'
  linhas: LinhaRelatorioMetasPdf[]
  totalM1: number
  totalM2: number
  totalM3: number
}

/**
 * Formata valores em moeda brasileira sem o prefixo R$ ou com R$ padronizado.
 * O usuário pediu: valores em R$ com 2 decimais.
 */
export function formatarValorMoedaPtBr(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || isNaN(valor)) return '-'
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/**
 * Identifica a qual item L1..L11 a loja pertence.
 */
export function associarLojaAoNumero(loja: Loja): number | null {
  // Verificação direta da loja Canais (id fixo ou código/nome)
  if (
    loja.id === LOJA_CANAIS_ID ||
    (loja.codigo || '').toUpperCase().trim() === 'CANAIS' ||
    (loja.nome || '').toUpperCase().trim().includes('CANAIS')
  ) {
    return 12
  }

  const codLimpo = (loja.codigo || '').toUpperCase().trim()
  const nomeLimpo = (loja.nome || '').toUpperCase().trim()

  // Evitar Retaguarda / Matriz
  if (codLimpo.includes('RET') || nomeLimpo.includes('RETAGUARDA') || nomeLimpo.includes('MATRIZ'))
    return null

  // Verificar apelidos
  if (Array.isArray(loja.apelidos)) {
    for (const apelido of loja.apelidos) {
      const a = String(apelido).toUpperCase().trim()
      for (const def of LOJAS_PDF_DEFINICAO) {
        if (a === def.codigoRotulo || a === `L0${def.numero}` || a === `LOJA ${def.numero}`) {
          return def.numero
        }
      }
    }
  }

  // Extrair números do código "Loja 01", "Loja 1", "L01", "L1"
  const apenasDigitos = loja.codigo.replace(/\D/g, '')
  if (apenasDigitos) {
    const num = parseInt(apenasDigitos, 10)
    if (num >= 1 && num <= 11) return num
  }

  return null
}

/**
 * Calcula os valores de M1, M2 e M3 para um registro de meta_mensal de acordo
 * com a regra do tipo de loja:
 * - CACAU:
 *     meta_mec e meta_cacau gravadas. A MENOR é M1 e a MAIOR é M2.
 *     M3 = meta_3 se existir > 0.
 * - HAVAIANAS:
 *     M1 = meta_1, M2 = meta_2, M3 = meta_3.
 * - OUTRAS (Under Down / Pingo Doce):
 *     M1 = meta_1, M2 = meta_2, M3 = meta_3. Se meta_1/meta_2 estiverem vazias mas meta_mec/meta_cacau preenchidas, usa menor/maior.
 */
export function calcularMetasLinha(
  def: LojaMetaPdfDef,
  meta?: MetaMensal | null,
): { m1: number | null; m2: number | null; m3: number | null; temRegistro: boolean } {
  if (!meta) {
    return { m1: null, m2: null, m3: null, temRegistro: false }
  }

  const vMec = Number(meta.meta_mec || 0)
  const vCacau = Number(meta.meta_cacau || 0)
  const v1 = Number(meta.meta_1 || 0)
  const v2 = Number(meta.meta_2 || 0)
  const v3 = Number(meta.meta_3 || 0)

  let m1: number | null = null
  let m2: number | null = null
  let m3: number | null = null

  if (def.tipoMarca === 'canais') {
    // Loja CANAIS (Vendas Corporativas): NÃO é loja Cacau
    // Usar diretamente meta_1, meta_2, meta_3 (ignorar meta_mec)
    m1 = v1 > 0 ? v1 : null
    m2 = v2 > 0 ? v2 : null
    m3 = v3 > 0 ? v3 : null
  } else if (def.tipoMarca === 'cacau') {
    // Regra explícita: nas lojas da Cacau, a menor entre meta_mec e meta_cacau é M1 e a maior é M2
    const valoresValidos = [vMec, vCacau].filter((v) => v > 0)

    if (valoresValidos.length === 2) {
      m1 = Math.min(vMec, vCacau)
      m2 = Math.max(vMec, vCacau)
    } else if (valoresValidos.length === 1) {
      // Se apenas uma foi informada, ou se ambas usaram meta_1 / meta_2
      if (v1 > 0 && v2 > 0) {
        m1 = Math.min(v1, v2)
        m2 = Math.max(v1, v2)
      } else {
        m1 = valoresValidos[0]
        m2 = null
      }
    } else if (v1 > 0 || v2 > 0) {
      const vMin = Math.min(v1 || v2, v2 || v1)
      const vMax = Math.max(v1, v2)
      m1 = vMin > 0 ? vMin : null
      m2 = vMax > 0 && vMax !== m1 ? vMax : null
    }

    if (v3 > 0) {
      m3 = v3
    }
  } else if (def.tipoMarca === 'havaianas') {
    // Nas lojas HAVAIANAS: M1 = meta_1, M2 = meta_2, M3 = meta_3
    m1 = v1 > 0 ? v1 : null
    m2 = v2 > 0 ? v2 : null
    m3 = v3 > 0 ? v3 : null
  } else {
    // Outras lojas (Under Down / Pingo Doce): M1 = meta_1, M2 = meta_2, M3 = meta_3
    // Com fallback caso meta_mec/meta_cacau tenham sido preenchidos
    if (v1 > 0 || v2 > 0) {
      m1 = v1 > 0 ? v1 : null
      m2 = v2 > 0 ? v2 : null
      m3 = v3 > 0 ? v3 : null
    } else if (vMec > 0 || vCacau > 0) {
      m1 = Math.min(vMec || vCacau, vCacau || vMec)
      m2 = Math.max(vMec, vCacau)
      if (m1 === m2) m2 = null
      m3 = v3 > 0 ? v3 : null
    }
  }

  const temRegistro = m1 !== null || m2 !== null || m3 !== null

  return { m1, m2, m3, temRegistro }
}

/**
 * Busca no PocketBase e monta a estrutura do relatório para a competência selecionada.
 */
export async function carregarDadosRelatorioMetasPdf(
  competencia: string,
): Promise<RelatorioMetasPdfDados> {
  const [lojas, metas] = await Promise.all([
    pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
    pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `competencia = "${competencia}"`,
    }),
  ])

  // Mapear cada id de loja ao seu número L1..L11 + 12 (Canais)
  const mapaLojaIdParaNumero = new Map<string, number>()
  for (const l of lojas) {
    const num = associarLojaAoNumero(l)
    if (num !== null) {
      mapaLojaIdParaNumero.set(l.id, num)
    }
  }
  // Garantia direta para o id fixo da loja Canais mesmo se não veio na listagem ou com outro código
  if (!mapaLojaIdParaNumero.has(LOJA_CANAIS_ID)) {
    mapaLojaIdParaNumero.set(LOJA_CANAIS_ID, 12)
  }

  // Mapear número L1..L11 e 12 (Canais) ao registro de meta mensal correspondente
  const mapaNumeroParaMeta = new Map<number, MetaMensal>()
  for (const m of metas) {
    const num = mapaLojaIdParaNumero.get(m.loja_id)
    if (num !== null && num !== undefined) {
      mapaNumeroParaMeta.set(num, m)
    } else if (m.loja_id === LOJA_CANAIS_ID) {
      mapaNumeroParaMeta.set(12, m)
    }
  }

  // Construir linhas L01 a L11 + CANAIS estritamente ordenadas
  const linhas: LinhaRelatorioMetasPdf[] = LOJAS_PDF_DEFINICAO.map((def) => {
    const meta = mapaNumeroParaMeta.get(def.numero)
    const { m1, m2, m3, temRegistro } = calcularMetasLinha(def, meta)
    return {
      codigoRotulo: def.codigoRotulo,
      nomeLoja: def.nomeExibicao,
      m1,
      m2,
      m3,
      temRegistro,
    }
  })

  // Totais gerais somando M1, M2 e M3 das lojas que têm meta
  let totalM1 = 0
  let totalM2 = 0
  let totalM3 = 0

  for (const linha of linhas) {
    if (linha.m1 !== null) totalM1 += linha.m1
    if (linha.m2 !== null) totalM2 += linha.m2
    if (linha.m3 !== null) totalM3 += linha.m3
  }

  return {
    competencia,
    linhas,
    totalM1,
    totalM2,
    totalM3,
  }
}

/**
 * Remove acentuação e caracteres incompatíveis com WinAnsiEncoding do StandardFonts.Helvetica
 */
function sanitizarParaWinAnsi(texto: string): string {
  if (!texto) return ''
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/–/g, '-')
    .replace(/—/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
}

/**
 * Gera o documento PDF binário usando pdf-lib com o modelo de tabela simples
 * enviado pelo usuário:
 * LOJA | NOME DA LOJA | M1 | M2 | M3
 * Linhas L1 a L11 + TOTAL GERAL
 */
export async function gerarPdfMetasBytes(dados: RelatorioMetasPdfDados): Promise<Uint8Array> {
  const PDFLib = await obterPDFLib()
  const { PDFDocument, StandardFonts, rgb } = PDFLib

  const pdfDoc = await PDFDocument.create()

  // Formato A4 retrato (595.28 x 841.89 pt) é ideal para esta tabela de 13 linhas (L1..L11 + CANAIS + TOTAL)
  const larguraPagina = 595.28
  const alturaPagina = 841.89
  const page = pdfDoc.addPage([larguraPagina, alturaPagina])

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const margemEsq = 40
  const margemDir = 40

  // Largura das colunas:
  // LOJA (52 pt) | NOME DA LOJA (223.28 pt) | M1 (80 pt) | M2 (80 pt) | M3 (80 pt)
  const colunas = [
    { id: 'loja', titulo: 'LOJA', largura: 52, alinhamento: 'left' as const },
    { id: 'nome', titulo: 'NOME DA LOJA', largura: 223.28, alinhamento: 'left' as const },
    { id: 'm1', titulo: 'M1', largura: 80, alinhamento: 'right' as const },
    { id: 'm2', titulo: 'M2', largura: 80, alinhamento: 'right' as const },
    { id: 'm3', titulo: 'M3', largura: 80, alinhamento: 'right' as const },
  ]

  // Título e cabeçalho do documento
  let yAtual = alturaPagina - 50

  const [anoComp, mesComp] = dados.competencia.split('-')
  const mesesNomes = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]
  const mesExtenso = mesesNomes[parseInt(mesComp, 10) - 1] || mesComp
  const textoTitulo = sanitizarParaWinAnsi(
    `RELATORIO DE METAS - COMPETENCIA ${mesExtenso.toUpperCase()} / ${anoComp}`,
  )

  page.drawText(textoTitulo, {
    x: margemEsq,
    y: yAtual,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.12, 0.2), // slate-900
  })

  yAtual -= 16
  const dataEmissao = new Date().toLocaleDateString('pt-BR')
  const textoSubtitulo = sanitizarParaWinAnsi(
    `Grupo MeC - Total da Meta do Mes por Loja (L01 a L11 + Canais) - Emissao: ${dataEmissao}`,
  )
  page.drawText(textoSubtitulo, {
    x: margemEsq,
    y: yAtual,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.4, 0.45, 0.5),
  })

  yAtual -= 22

  // Dimensões das células
  const alturaLinha = 24
  const alturaCabecalho = 26

  const corBorda = rgb(0.1, 0.1, 0.1) // Linhas pretas finas como na imagem de referência
  const espessuraBorda = 0.8

  // Desenhar cabeçalho
  let xOffset = margemEsq
  for (const col of colunas) {
    // Borda da célula
    page.drawRectangle({
      x: xOffset,
      y: yAtual - alturaCabecalho,
      width: col.largura,
      height: alturaCabecalho,
      borderWidth: espessuraBorda,
      borderColor: corBorda,
      color: rgb(1, 1, 1),
    })

    // Texto do cabeçalho
    const textoCol = sanitizarParaWinAnsi(col.titulo)
    const larguraTexto = fontBold.widthOfTextAtSize(textoCol, 9.5)
    let textoX = xOffset + 6
    if (col.alinhamento === 'right') {
      textoX = xOffset + col.largura - larguraTexto - 6
    }

    page.drawText(textoCol, {
      x: textoX,
      y: yAtual - alturaCabecalho + (alturaCabecalho - 9.5) / 2 + 1,
      size: 9.5,
      font: fontBold,
      color: rgb(0.1, 0.1, 0.1),
    })

    xOffset += col.largura
  }

  yAtual -= alturaCabecalho

  // Desenhar linhas das lojas L1 a L11 + CANAIS
  for (const linha of dados.linhas) {
    xOffset = margemEsq

    const valoresPorColuna: Record<string, string> = {
      loja: linha.codigoRotulo,
      nome: linha.nomeLoja,
      m1: formatarValorMoedaPtBr(linha.m1),
      m2: formatarValorMoedaPtBr(linha.m2),
      m3: formatarValorMoedaPtBr(linha.m3),
    }

    for (const col of colunas) {
      // Borda da célula
      page.drawRectangle({
        x: xOffset,
        y: yAtual - alturaLinha,
        width: col.largura,
        height: alturaLinha,
        borderWidth: espessuraBorda,
        borderColor: corBorda,
        color: rgb(1, 1, 1),
      })

      const texto = sanitizarParaWinAnsi(valoresPorColuna[col.id] || '-')
      const ehColunaNome = col.id === 'nome'
      const tamanhoFonte = ehColunaNome ? 7.5 : 8.5
      const font = col.id === 'loja' ? fontBold : fontRegular
      const larguraTexto = font.widthOfTextAtSize(texto, tamanhoFonte)

      let textoX = xOffset + 6
      if (col.alinhamento === 'right') {
        textoX = xOffset + col.largura - larguraTexto - 6
      }

      page.drawText(texto, {
        x: textoX,
        y: yAtual - alturaLinha + (alturaLinha - tamanhoFonte) / 2 + 1,
        size: tamanhoFonte,
        font,
        color: rgb(0.12, 0.12, 0.12),
      })

      xOffset += col.largura
    }

    yAtual -= alturaLinha
  }

  // Linha final TOTAL GERAL somando M1, M2 e M3 das lojas que têm meta
  xOffset = margemEsq
  const totalValores: Record<string, string> = {
    loja: '',
    nome: 'TOTAL GERAL',
    m1: formatarValorMoedaPtBr(dados.totalM1 > 0 ? dados.totalM1 : null),
    m2: formatarValorMoedaPtBr(dados.totalM2 > 0 ? dados.totalM2 : null),
    m3: formatarValorMoedaPtBr(dados.totalM3 > 0 ? dados.totalM3 : null),
  }

  // Célula LOJA + NOME mesclada visualmente ou desenhada com destaque
  for (const col of colunas) {
    page.drawRectangle({
      x: xOffset,
      y: yAtual - alturaLinha,
      width: col.largura,
      height: alturaLinha,
      borderWidth: espessuraBorda,
      borderColor: corBorda,
      color: rgb(0.96, 0.96, 0.97), // Fundo levemente sombreado para o total
    })

    const texto = sanitizarParaWinAnsi(totalValores[col.id] || '')
    if (texto) {
      const tamanhoFonte = 8.5
      const larguraTexto = fontBold.widthOfTextAtSize(texto, tamanhoFonte)
      let textoX = xOffset + 6
      if (col.alinhamento === 'right') {
        textoX = xOffset + col.largura - larguraTexto - 6
      }

      page.drawText(texto, {
        x: textoX,
        y: yAtual - alturaLinha + (alturaLinha - tamanhoFonte) / 2 + 1,
        size: tamanhoFonte,
        font: fontBold,
        color: rgb(0.08, 0.1, 0.15),
      })
    }

    xOffset += col.largura
  }

  yAtual -= alturaLinha + 15

  // Nota de rodapé linear sem badges
  const textoRodape = sanitizarParaWinAnsi(
    `* Regra de composicao: Lojas Cacau Show (M1 = Menor Meta, M2 = Maior Meta); Havaianas, Outras e Canais (M1/M2/M3). Lojas sem meta na competencia aparecem com tracos (-).`,
  )
  page.drawText(textoRodape, {
    x: margemEsq,
    y: yAtual,
    size: 7,
    font: fontRegular,
    color: rgb(0.45, 0.45, 0.45),
  })

  return await pdfDoc.save()
}

/**
 * Dispara o download ou visualização do PDF no navegador.
 */
export async function baixarRelatorioMetasPdf(competencia: string): Promise<void> {
  const dados = await carregarDadosRelatorioMetasPdf(competencia)
  const bytes = await gerarPdfMetasBytes(dados)

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = `Metas_GrupoMeC_${competencia}.pdf`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  // Liberar objeto da memória
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
