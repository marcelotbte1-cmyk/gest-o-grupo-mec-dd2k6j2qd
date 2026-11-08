/**
 * Geração do Relatório PDF de Usuários e Matriz de Acessos (/admin/usuarios)
 * Usa pdf-lib carregada sob demanda via src/lib/pdfLibLoader.ts (padrão já usado no projeto).
 *
 * Conteúdo:
 * - Seção 1: uma linha por usuário (nome, e-mail/login, perfil, lojas com acesso, situação,
 *   senha inicial APENAS enquanto trocar_senha_proximo_login=true; depois, traço)
 * - Seção 2: matriz de acessos por perfil (submódulos × ações)
 * - Rodapé: 'Senhas perdidas: use Redefinir senha'
 */
import { obterPDFLib } from '@/lib/pdfLibLoader'
import { SUBMODULOS_CONFIG } from '@/lib/permissoes'
import type { PerfilInfo } from '@/lib/permissoes'

export interface UsuarioParaPdf {
  id: string
  name: string
  email: string
  perfil: string
  ativo: boolean
  trocar_senha_proximo_login: boolean
  senhaInicial?: string
}

export interface PdfLojaInfo {
  id: string
  codigo: string
  nome: string
}

const COR_TEXTO = { r: 0.09, g: 0.13, b: 0.22 }
const COR_SUB = { r: 0.42, g: 0.47, b: 0.55 }
const COR_LINHA = { r: 0.85, g: 0.87, b: 0.9 }
const COR_ZEBRA = { r: 0.97, g: 0.97, b: 0.98 }
const COR_AMARELO = { r: 0.6, g: 0.36, b: 0.03 }

/**
 * Sanear texto para a fonte padrão WinAnsi (cp1252) do pdf-lib:
 * troca caracteres fora da tabela por equivalentes seguros.
 */
function sanearTexto(s: string): string {
  return (s || '')
    .replace(/…/g, '...')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0)
      if (ch === '\n' || ch === '\t') return ' '
      if (code >= 32 && code <= 126) return ch
      // faixa latin-1 suplementar suportada pelo WinAnsi
      if (code >= 160 && code <= 255) return ch
      if (ch === '€') return 'EUR'
      if (ch === '•') return '-'
      return '?'
    })
    .join('')
}

export async function gerarPdfUsuariosEPermissoes(
  usuarios: UsuarioParaPdf[],
  lojas: PdfLojaInfo[],
  vinculosPorUsuario: Record<string, string[]>,
  matriz: Record<
    string,
    Record<string, { visualizar: boolean; criar: boolean; editar: boolean; excluir: boolean }>
  >,
  perfis: PerfilInfo[],
  geradoPor: string,
): Promise<Uint8Array> {
  const PDFLib = await obterPDFLib()
  const { PDFDocument, StandardFonts, rgb } = PDFLib

  const doc = await PDFDocument.create()
  doc.setTitle('Usuários e Matriz de Permissões - Grupo MeC')
  doc.setAuthor('Gestão Grupo MeC')
  doc.setSubject('Relatório de acessos: usuários, perfis e matriz de permissões')

  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontB = await doc.embedFont(StandardFonts.HelveticaBold)

  const corTexto = rgb(COR_TEXTO.r, COR_TEXTO.g, COR_TEXTO.b)
  const corSub = rgb(COR_SUB.r, COR_SUB.g, COR_SUB.b)
  const corLinha = rgb(COR_LINHA.r, COR_LINHA.g, COR_LINHA.b)
  const corZebra = rgb(COR_ZEBRA.r, COR_ZEBRA.g, COR_ZEBRA.b)
  const corAmarelo = rgb(COR_AMARELO.r, COR_AMARELO.g, COR_AMARELO.b)

  const W = 842 // A4 paisagem
  const H = 595
  const M = 36
  const larguraUtil = W - M * 2

  let page = doc.addPage([W, H])
  let y = 0

  const novaPagina = () => {
    page = doc.addPage([W, H])
    y = H - M - 40
  }

  const precisaEspaco = (necessario: number) => {
    if (y - necessario < M + 30) novaPagina()
  }

  const texto = (
    s: string,
    x: number,
    yy: number,
    opts: { size?: number; bold?: boolean; cor?: any; larguraMax?: number } = {},
  ) => {
    const size = opts.size ?? 8
    const f = opts.bold ? fontB : font
    let str = sanearTexto(s)
    if (opts.larguraMax) {
      while (str.length > 1 && f.widthOfTextAtSize(str, size) > opts.larguraMax) {
        str = str.slice(0, -4) + '...'
      }
    }
    page.drawText(str, { x, y: yy, size, font: f, color: opts.cor ?? corTexto })
  }

  const linhaHorizontal = (yy: number) => {
    page.drawLine({
      start: { x: M, y: yy },
      end: { x: W - M, y: yy },
      thickness: 0.5,
      color: corLinha,
    })
  }

  // Seção 1 — colunas proporcionais
  const defColunas: { label: string; largura: number; centro?: boolean }[] = [
    { label: 'Nome', largura: 150 },
    { label: 'E-mail / Login', largura: 180 },
    { label: 'Perfil', largura: 110 },
    { label: 'Lojas com Acesso', largura: 190 },
    { label: 'Senha Inicial', largura: 80, centro: true },
    { label: 'Situação', largura: 60, centro: true },
  ]
  const totalLarg = defColunas.reduce((a, c) => a + c.largura, 0)
  const escala = larguraUtil / totalLarg
  const colunas = defColunas.map((c) => ({ ...c, largura: c.largura * escala }))

  const desenharCabecalhoUsuarios = () => {
    precisaEspaco(70)
    texto('Seção 1 — Usuários do Sistema', M, y, { size: 10, bold: true, cor: corAmarelo })
    y -= 8
    linhaHorizontal(y)
    y -= 11
    let x = M
    for (const c of colunas) {
      const largTxt = fontB.widthOfTextAtSize(c.label, 7)
      const posX = c.centro ? x + (c.largura - largTxt) / 2 : x + 2
      texto(c.label, posX, y, { size: 7, bold: true })
      x += c.largura
    }
    linhaHorizontal(y - 2)
    y -= 14
  }

  desenharCabecalhoUsuarios()

  const temSenhaInicial = (u: UsuarioParaPdf) =>
    Boolean(u.trocar_senha_proximo_login) && Boolean(u.senhaInicial)

  for (let i = 0; i < usuarios.length; i++) {
    const u = usuarios[i]
    const nomeLojas = (vinculosPorUsuario[u.id] || [])
      .map((idLoja) => {
        const l = lojas.find((x) => x.id === idLoja)
        return l ? `${l.codigo} - ${l.nome}` : idLoja
      })
      .join(', ')

    if (i % 2 === 1) {
      page.drawRectangle({ x: M, y: y - 3, width: larguraUtil, height: 12, color: corZebra })
    }

    const celulas: { v: string; bold?: boolean; cor?: any }[] = [
      { v: u.name || 'Sem nome', bold: true },
      { v: u.email },
      { v: u.perfil || 'Não definido' },
      { v: nomeLojas || 'Nenhuma loja vinculada' },
      {
        v: temSenhaInicial(u) ? String(u.senhaInicial) : '—',
        bold: temSenhaInicial(u),
        cor: temSenhaInicial(u) ? corAmarelo : corSub,
      },
      { v: u.ativo !== false ? 'Ativo' : 'Inativo' },
    ]

    let x = M
    for (let c = 0; c < colunas.length; c++) {
      const col = colunas[c]
      const cel = celulas[c]
      const size = 7.5
      const f = cel.bold ? fontB : font
      if (col.centro) {
        const wTxt = f.widthOfTextAtSize(sanearTexto(cel.v), size)
        texto(cel.v, x + (col.largura - wTxt) / 2, y, { size, bold: cel.bold, cor: cel.cor })
      } else {
        texto(cel.v, x + 2, y, { size, bold: cel.bold, cor: cel.cor, larguraMax: col.largura - 4 })
      }
      x += col.largura
    }

    y -= 12
    if (y < M + 30) {
      novaPagina()
      desenharCabecalhoUsuarios()
    }
  }

  // ================= SEÇÃO 2: MATRIZ DE ACESSOS POR PERFIL =================
  novaPagina()
  texto('Seção 2 — Matriz de Acessos por Perfil (submódulos × ações)', M, y, {
    size: 10,
    bold: true,
    cor: corAmarelo,
  })
  y -= 10

  const colSubLarg = larguraUtil * 0.46
  const colAcaoLarg = (larguraUtil - colSubLarg) / 4
  const acoes = ['Visualizar', 'Criar', 'Editar', 'Excluir'] as const
  const acoesKeys = ['visualizar', 'criar', 'editar', 'excluir'] as const

  for (const perfil of perfis) {
    const permissoesPerfil = matriz[perfil.key]
    if (!permissoesPerfil) continue

    precisaEspaco(70)

    texto(`Perfil: ${perfil.nome}`, M, y, { size: 9, bold: true })
    y -= 6
    linhaHorizontal(y)
    y -= 11

    texto('Submódulo', M + 2, y, { size: 7, bold: true })
    let xa = M + colSubLarg
    for (const acao of acoes) {
      const wTxt = fontB.widthOfTextAtSize(acao, 7)
      texto(acao, xa + (colAcaoLarg - wTxt) / 2, y, { size: 7, bold: true })
      xa += colAcaoLarg
    }
    linhaHorizontal(y - 2)
    y -= 12

    for (const sub of SUBMODULOS_CONFIG) {
      const perm = permissoesPerfil[sub.id]
      if (!perm) continue
      if (y < M + 30) novaPagina()
      texto(sub.nome, M + 2, y, { size: 7, larguraMax: colSubLarg - 8 })
      let xb = M + colSubLarg
      for (let ai = 0; ai < acoesKeys.length; ai++) {
        const valor = Boolean(perm[acoesKeys[ai]])
        const marca = valor ? 'Sim' : 'Não'
        const wTxt = font.widthOfTextAtSize(marca, 7)
        texto(marca, xb + (colAcaoLarg - wTxt) / 2, y, {
          size: 7,
          cor: valor ? corTexto : corSub,
        })
        xb += colAcaoLarg
      }
      y -= 10.5
    }
    y -= 8
  }

  // Cabeçalho e rodapé em todas as páginas
  const paginas = doc.getPages()
  for (let i = 0; i < paginas.length; i++) {
    const p = paginas[i]
    p.drawText(sanearTexto('Gestão Grupo MeC — Usuários e Matriz de Permissões'), {
      x: M,
      y: H - M - 4,
      size: 11,
      font: fontB,
      color: corTexto,
    })
    const agora = new Date()
    p.drawText(
      sanearTexto(
        `Emitido em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${geradoPor}   •   Página ${i + 1} de ${paginas.length}`,
      ),
      { x: M, y: H - M - 16, size: 7, font, color: corSub },
    )
    p.drawText(sanearTexto('Senhas perdidas: use Redefinir senha'), {
      x: M,
      y: M - 14,
      size: 7,
      font,
      color: corSub,
    })
  }

  return await doc.save()
}

/** Dispara o download do PDF gerado no navegador. */
export function baixarPdf(bytes: Uint8Array, nomeArquivo: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
