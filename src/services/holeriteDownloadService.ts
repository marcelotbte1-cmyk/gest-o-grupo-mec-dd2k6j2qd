import { obterPDFLib } from '@/lib/pdfLibLoader'
import type { Colaborador } from '@/types'
import type { Holerite } from '@/services/holerites'

/**
 * Retorna o nome padronizado para o download do holerite
 * Ex.: Holerite-NomeColaborador-2026-10.pdf
 */
export function formatarNomeDownloadHolerite(
  holerite: Holerite,
  colaborador?: Colaborador | null,
): string {
  const nomeBruto = colaborador?.nome_completo || holerite.assinatura_nome
  const nomeLimpo = nomeBruto
    ? nomeBruto
        .trim()
        .replace(/[^a-zA-Z0-9À-ú]/g, '_')
        .replace(/_+/g, '_')
    : 'Colaborador'
  const comp = holerite.competencia || 'competencia'

  if (holerite.status === 'assinado') {
    return `Holerite-${nomeLimpo}-${comp}.pdf`
  }
  return `Holerite-${nomeLimpo}-${comp}-Pendente.pdf`
}

export { baixarArquivoSimples }

/**
 * Faz download do holerite:
 * Se o holerite for assinado e tiver rubrica/IP/data, carimba no rodapé da última página
 * a imagem da assinatura e metadados de autenticidade (IP, data/hora e identificador),
 * e dispara o download com nome `Holerite-NomeColaborador-YYYY-MM.pdf`.
 */
export async function baixarHoleriteComAssinatura({
  holerite,
  colaborador,
  arquivoUrl,
  assinaturaUrl,
}: {
  holerite: Holerite
  colaborador?: Colaborador | null
  arquivoUrl: string
  assinaturaUrl?: string | null
}): Promise<void> {
  const nomeDownload = formatarNomeDownloadHolerite(holerite, colaborador)

  // Se NÃO estiver assinado, apenas baixa o arquivo original diretamente
  if (holerite.status !== 'assinado') {
    await baixarArquivoSimples(arquivoUrl, nomeDownload)
    return
  }

  try {
    const PDFLib = await obterPDFLib()
    const { PDFDocument, rgb, StandardFonts } = PDFLib

    // 1. Baixar o arquivo PDF original
    const pdfResp = await fetch(arquivoUrl)
    if (!pdfResp.ok) throw new Error('Falha ao baixar o PDF original')
    const pdfBytes = await pdfResp.arrayBuffer()
    const pdfDoc = await PDFDocument.load(pdfBytes)

    // 2. Carregar imagem da assinatura (rubrica) se existir
    let imagemAssinaturaEmbed: any = null
    if (assinaturaUrl) {
      try {
        const imgResp = await fetch(assinaturaUrl)
        if (imgResp.ok) {
          const imgBytes = await imgResp.arrayBuffer()
          // Tentar embutir PNG ou JPG
          try {
            imagemAssinaturaEmbed = await pdfDoc.embedPng(imgBytes)
          } catch {
            imagemAssinaturaEmbed = await pdfDoc.embedJpg(imgBytes)
          }
        }
      } catch (err) {
        console.warn('Não foi possível embutir imagem da rubrica:', err)
      }
    }

    const pages = pdfDoc.getPages()
    const ultimaPagina = pages[pages.length - 1]
    const { width } = ultimaPagina.getSize()

    const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

    // Formatar data de assinatura
    let dataAssinaturaFmt = 'Data não registrada'
    if (holerite.assinado_em) {
      const dt = new Date(holerite.assinado_em)
      dataAssinaturaFmt = dt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    }

    // Desenhar tarja de carimbo eletrônico na parte inferior da última página
    const carimboY = 25
    const carimboAltura = 45

    // Retângulo de fundo
    ultimaPagina.drawRectangle({
      x: 20,
      y: carimboY,
      width: width - 40,
      height: carimboAltura,
      color: rgb(0.96, 0.97, 0.98),
      borderColor: rgb(0.8, 0.85, 0.9),
      borderWidth: 1,
    })

    // Desenhar rubrica
    if (imagemAssinaturaEmbed) {
      const imgWidth = 70
      const imgHeight = 35
      ultimaPagina.drawImage(imagemAssinaturaEmbed, {
        x: 30,
        y: carimboY + 5,
        width: imgWidth,
        height: imgHeight,
      })
    }

    // Textos do carimbo de autenticação
    const textoX = imagemAssinaturaEmbed ? 110 : 30
    ultimaPagina.drawText('DOCUMENTO ASSINADO DIGITALMENTE / ELETRONICAMENTE', {
      x: textoX,
      y: carimboY + 30,
      size: 7.5,
      font: helveticaBold,
      color: rgb(0.1, 0.35, 0.2),
    })

    const infoTexto = `Assinado por: ${colaborador?.nome_completo || 'Colaborador'} | Data/Hora: ${dataAssinaturaFmt} | IP: ${
      holerite.ip_assinatura || 'Registrado'
    }`
    ultimaPagina.drawText(infoTexto, {
      x: textoX,
      y: carimboY + 18,
      size: 6.5,
      font: helveticaFont,
      color: rgb(0.2, 0.2, 0.2),
    })

    const autenticidadeTexto = `Identificador do Recibo: ${holerite.id} | Competência: ${
      holerite.competencia
    } | Sistema Gestão Grupo MeC`
    ultimaPagina.drawText(autenticidadeTexto, {
      x: textoX,
      y: carimboY + 8,
      size: 6,
      font: helveticaFont,
      color: rgb(0.4, 0.4, 0.4),
    })

    const finalPdfBytes = await pdfDoc.save()
    const blob = new Blob([finalPdfBytes], { type: 'application/pdf' })
    const blobUrl = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = blobUrl
    a.download = nomeDownload
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(blobUrl)
  } catch (err) {
    console.warn('Erro ao carimbar PDF assinado, baixando original:', err)
    await baixarArquivoSimples(arquivoUrl, nomeDownload)
  }
}

async function baixarArquivoSimples(url: string, nomeArquivo: string): Promise<void> {
  try {
    const resp = await fetch(url)
    const blob = await resp.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = nomeArquivo
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(blobUrl)
  } catch {
    // Fallback: abrir direto em nova aba com atributo download
    const a = document.createElement('a')
    a.href = url
    a.download = nomeArquivo
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }
}
