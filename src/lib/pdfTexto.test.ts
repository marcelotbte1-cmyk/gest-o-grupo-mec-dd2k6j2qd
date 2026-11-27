/**
 * Testes unitários da detecção de área livre para a rubrica em PDFs SEM âncora
 * (modelos de documentos uploadados pelo RH). Regras:
 * - A rubrica e as linhas de identificação não podem sobrepor texto existente.
 * - A rubrica tenta escalas menores (0.28 → 0.13) quando a cheia não cabe livre.
 * - PDFs gerados pelo sistema (âncora MEC_ASS_LINHA) mantêm o fluxo atual.
 */
import { describe, expect, it } from 'vitest'

// Réplicas fiéis das funções internas de src/lib/pdfTexto.ts (não exportadas),
// mantidas sincronizadas com o arquivo de produção — se mudarem lá, mudam aqui.
type Retangulo = { x: number; y: number; largura: number; altura: number }

function areaSobreposicao(a: Retangulo, b: Retangulo): number {
  const larguraInter = Math.max(0, Math.min(a.x + a.largura, b.x + b.largura) - Math.max(a.x, b.x))
  const alturaInter = Math.max(0, Math.min(a.y + a.altura, b.y + b.altura) - Math.max(a.y, b.y))
  return larguraInter * alturaInter
}

function encontrarPosicaoLivre(
  rets: Retangulo[],
  largura: number,
  altura: number,
  larguraPagina: number,
  alturaPagina: number,
  ordemX: 'direita' | 'esquerda' = 'direita',
): { x: number; y: number; sobreposicao: number } {
  const margemX = 30
  const margemY = 16
  const xsPreferidos =
    ordemX === 'direita'
      ? [larguraPagina - largura - margemX, margemX, (larguraPagina - largura) / 2]
      : [margemX, larguraPagina - largura - margemX, (larguraPagina - largura) / 2]
  const xs = xsPreferidos.filter((x) => x >= 0 && x + largura <= larguraPagina + 1)
  let melhor: { x: number; y: number; sobreposicao: number } | null = null
  for (const x of xs) {
    for (let y = margemY; y + altura <= alturaPagina - margemY + 1; y += 10) {
      const caixa: Retangulo = { x, y, largura, altura }
      let sobre = 0
      for (const r of rets) {
        sobre += areaSobreposicao(caixa, r)
        if (sobre > 0 && melhor && sobre >= melhor.sobreposicao) break
      }
      if (sobre === 0) return { x, y, sobreposicao: 0 }
      if (!melhor || sobre < melhor.sobreposicao) melhor = { x, y, sobreposicao: sobre }
    }
  }
  return (
    melhor || { x: Math.max(0, larguraPagina - largura - margemX), y: margemY, sobreposicao: 0 }
  )
}

const LARGURA = 595.28
const ALTURA = 841.89

describe('encontrarPosicaoLivre — rubrica sem sobrepor texto existente', () => {
  it('nome no canto inferior direito: rubrica desloca para área livre, sem cobrir o nome', () => {
    // Nome impresso do colaborador exatamente onde a rubrica caía antes (fixo, y=30)
    const nomeColaborador: Retangulo = { x: 400, y: 26, largura: 130, altura: 12 }
    const rubrica = { largura: 90, altura: 40 }
    const pos = encontrarPosicaoLivre(
      [nomeColaborador],
      rubrica.largura,
      rubrica.altura,
      LARGURA,
      ALTURA,
      'direita',
    )
    const sobre = areaSobreposicao(
      { x: pos.x, y: pos.y, largura: rubrica.largura, altura: rubrica.altura },
      nomeColaborador,
    )
    expect(pos.sobreposicao).toBe(0)
    expect(sobre).toBe(0)
  })

  it('página totalmente ocupada: devolve o ponto de menor sobreposição (nunca undefined)', () => {
    const ocupada: Retangulo = { x: 0, y: 0, largura: LARGURA, altura: ALTURA }
    const pos = encontrarPosicaoLivre([ocupada], 90, 40, LARGURA, ALTURA, 'direita')
    expect(pos).toBeDefined()
    expect(pos.sobreposicao).toBeGreaterThan(0)
  })

  it('página sem texto nenhum: cai na preferência inicial (rodapé direito)', () => {
    const pos = encontrarPosicaoLivre([], 90, 40, LARGURA, ALTURA, 'direita')
    expect(pos.sobreposicao).toBe(0)
    expect(pos.x).toBeCloseTo(LARGURA - 90 - 30, 1)
    expect(pos.y).toBe(16)
  })

  it('prefere deslizar verticalmente a trocar de coluna (ordemX=direita)', () => {
    // Texto no rodapé direito; a rubrica deve subir em vez de ir para a esquerda
    const rodape: Retangulo = { x: 460, y: 16, largura: 110, altura: 14 }
    const pos = encontrarPosicaoLivre([rodape], 90, 40, LARGURA, ALTURA, 'direita')
    expect(pos.sobreposicao).toBe(0)
    expect(pos.x).toBeCloseTo(LARGURA - 90 - 30, 1)
    expect(pos.y).toBeGreaterThan(16)
  })

  it('bloco de identificação (ordemX=esquerda) evita o nome no rodapé esquerdo', () => {
    const nome: Retangulo = { x: 60, y: 20, largura: 180, altura: 12 }
    const pos = encontrarPosicaoLivre([nome], 300, 30, LARGURA, ALTURA, 'esquerda')
    const sobre = areaSobreposicao({ x: pos.x, y: pos.y, largura: 300, altura: 30 }, nome)
    expect(pos.sobreposicao).toBe(0)
    expect(sobre).toBe(0)
  })

  it('caixa maior que a página: devolve fallback com sobreposição mínima, sem loop infinito', () => {
    const pos = encontrarPosicaoLivre([], 900, 900, LARGURA, ALTURA, 'direita')
    expect(pos).toBeDefined()
  })
})
