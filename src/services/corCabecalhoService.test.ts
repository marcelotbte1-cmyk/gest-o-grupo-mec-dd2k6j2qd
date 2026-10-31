import { describe, it, expect, beforeEach } from 'vitest'
import {
  CORES_TRADICIONAIS_CABECALHO,
  obterCorCabecalhoSalva,
  salvarCorCabecalhoLocal,
  obterOpcaoCorPorId,
  aplicarCorCabecalhoNoDocumento,
  STORAGE_KEY_COR_CABECALHO,
} from './corCabecalhoService'

describe('corCabecalhoService', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.className = ''
    document.documentElement.removeAttribute('style')
  })

  it('possui exatamente as 7 cores tradicionais pré-definidas', () => {
    expect(CORES_TRADICIONAIS_CABECALHO).toHaveLength(7)
    const nomes = CORES_TRADICIONAIS_CABECALHO.map((c) => c.nome)
    expect(nomes).toContain('Laranja')
    expect(nomes).toContain('Azul escuro')
    expect(nomes).toContain('Verde escuro')
    expect(nomes).toContain('Vermelho vinho')
    expect(nomes).toContain('Roxo')
    expect(nomes).toContain('Cinza grafite')
    expect(nomes).toContain('Azul marinho')
  })

  it('define contraste automático por cor: Laranja -> preto; tons escuros -> branco', () => {
    const laranja = obterOpcaoCorPorId('laranja')
    expect(laranja).not.toBeNull()
    expect(laranja?.textoCor).toBe('preto')
    expect(laranja?.textoHex).toBe('#000000')

    const tonsEscuros = [
      'azul_escuro',
      'verde_escuro',
      'vermelho_vinho',
      'roxo',
      'cinza_grafite',
      'azul_marinho',
    ]
    for (const id of tonsEscuros) {
      const opcao = obterOpcaoCorPorId(id)
      expect(opcao).not.toBeNull()
      expect(opcao?.textoCor).toBe('branco')
      expect(opcao?.textoHex).toBe('#ffffff')
    }
  })

  it('persiste a cor no localStorage e recupera corretamente', () => {
    expect(obterCorCabecalhoSalva()).toBeNull()

    salvarCorCabecalhoLocal('azul_marinho')
    expect(localStorage.getItem(STORAGE_KEY_COR_CABECALHO)).toBe('azul_marinho')
    expect(obterCorCabecalhoSalva()).toBe('azul_marinho')

    // Voltar ao padrão (null)
    salvarCorCabecalhoLocal(null)
    expect(localStorage.getItem(STORAGE_KEY_COR_CABECALHO)).toBeNull()
    expect(obterCorCabecalhoSalva()).toBeNull()
  })

  it('aplica variáveis CSS e classe tema-cabecalho-personalizado no documento', () => {
    aplicarCorCabecalhoNoDocumento('azul_escuro')
    expect(document.documentElement.classList.contains('tema-cabecalho-personalizado')).toBe(true)
    expect(document.documentElement.style.getPropertyValue('--cor-cabecalho-fundo')).toBe('#1e3a8a')
    expect(document.documentElement.style.getPropertyValue('--cor-cabecalho-texto')).toBe('#ffffff')

    // Ao voltar ao padrão (null)
    aplicarCorCabecalhoNoDocumento(null)
    expect(document.documentElement.classList.contains('tema-cabecalho-personalizado')).toBe(false)
    expect(document.documentElement.style.getPropertyValue('--cor-cabecalho-fundo')).toBe('')
  })
})
