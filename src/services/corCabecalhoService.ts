/**
 * Serviço de gerenciamento da cor dos títulos e subtítulos de seção do Sistema Grupo MeC.
 * Permite ao usuário escolher entre 7 cores tradicionais pré-definidas ou restaurar ao padrão.
 *
 * Contraste de texto automático:
 * - Laranja: fonte preta (#000000)
 * - Azul escuro, Verde escuro, Vermelho vinho, Roxo, Cinza grafite, Azul marinho: fonte branca (#ffffff)
 *
 * Persistência: localStorage ('grupomec_cor_cabecalhos_secao') por usuário/navegador.
 * Aplica variáveis CSS globais no document.documentElement:
 * - --cor-cabecalho-fundo
 * - --cor-cabecalho-texto
 * - --cor-cabecalho-borda
 * - --cor-cabecalho-faixa (fundo mais suave para barras de filtros/abas)
 * - --cor-cabecalho-faixa-texto
 * - --cor-cabecalho-botao-ativo
 * - --cor-cabecalho-botao-hover
 * - --cor-cabecalho-destaque
 */

export interface OpcaoCorCabecalho {
  id: string
  nome: string
  corHex: string
  bordaHex: string
  textoCor: 'preto' | 'branco'
  textoHex: '#000000' | '#ffffff'
  faixaBgRgba: string
  faixaBordaRgba: string
  botaoInativoBgRgba: string
  botaoAtivoBg: string
  botaoAtivoBorda: string
  inputBg: string
  inputBorder: string
  destaqueBg: string
}

export const CORES_TRADICIONAIS_CABECALHO: OpcaoCorCabecalho[] = [
  {
    id: 'laranja',
    nome: 'Laranja',
    corHex: '#f59e0b', // amber-500
    bordaHex: '#d97706', // amber-600
    textoCor: 'preto',
    textoHex: '#000000',
    faixaBgRgba: 'rgba(251, 191, 36, 0.35)', // amber-400/35
    faixaBordaRgba: 'rgba(217, 119, 6, 0.60)', // amber-600/60
    botaoInativoBgRgba: 'rgba(251, 191, 36, 0.80)',
    botaoAtivoBg: '#f59e0b',
    botaoAtivoBorda: '#d97706',
    inputBg: 'rgba(254, 243, 199, 0.95)', // amber-50/95
    inputBorder: '#d97706',
    destaqueBg: '#fbbf24', // amber-400
  },
  {
    id: 'azul_escuro',
    nome: 'Azul escuro',
    corHex: '#1e3a8a', // blue-900
    bordaHex: '#172554', // blue-950
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(30, 58, 138, 0.18)',
    faixaBordaRgba: 'rgba(30, 58, 138, 0.45)',
    botaoInativoBgRgba: 'rgba(30, 58, 138, 0.28)',
    botaoAtivoBg: '#1e3a8a',
    botaoAtivoBorda: '#172554',
    inputBg: 'rgba(239, 246, 255, 0.95)', // blue-50/95
    inputBorder: '#1e3a8a',
    destaqueBg: '#2563eb', // blue-600
  },
  {
    id: 'verde_escuro',
    nome: 'Verde escuro',
    corHex: '#14532d', // green-900
    bordaHex: '#052e16', // green-950
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(20, 83, 45, 0.18)',
    faixaBordaRgba: 'rgba(20, 83, 45, 0.45)',
    botaoInativoBgRgba: 'rgba(20, 83, 45, 0.28)',
    botaoAtivoBg: '#14532d',
    botaoAtivoBorda: '#052e16',
    inputBg: 'rgba(240, 253, 244, 0.95)', // green-50/95
    inputBorder: '#14532d',
    destaqueBg: '#16a34a', // green-600
  },
  {
    id: 'vermelho_vinho',
    nome: 'Vermelho vinho',
    corHex: '#831843', // pink-900 / wine
    bordaHex: '#500724', // pink-950
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(131, 24, 67, 0.18)',
    faixaBordaRgba: 'rgba(131, 24, 67, 0.45)',
    botaoInativoBgRgba: 'rgba(131, 24, 67, 0.28)',
    botaoAtivoBg: '#831843',
    botaoAtivoBorda: '#500724',
    inputBg: 'rgba(253, 242, 248, 0.95)', // pink-50/95
    inputBorder: '#831843',
    destaqueBg: '#be185d', // pink-700
  },
  {
    id: 'roxo',
    nome: 'Roxo',
    corHex: '#581c87', // purple-900
    bordaHex: '#3b0764', // purple-950
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(88, 28, 135, 0.18)',
    faixaBordaRgba: 'rgba(88, 28, 135, 0.45)',
    botaoInativoBgRgba: 'rgba(88, 28, 135, 0.28)',
    botaoAtivoBg: '#581c87',
    botaoAtivoBorda: '#3b0764',
    inputBg: 'rgba(250, 245, 255, 0.95)', // purple-50/95
    inputBorder: '#581c87',
    destaqueBg: '#7e22ce', // purple-700
  },
  {
    id: 'cinza_grafite',
    nome: 'Cinza grafite',
    corHex: '#334155', // slate-700
    bordaHex: '#1e293b', // slate-800
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(51, 65, 85, 0.18)',
    faixaBordaRgba: 'rgba(51, 65, 85, 0.45)',
    botaoInativoBgRgba: 'rgba(51, 65, 85, 0.28)',
    botaoAtivoBg: '#334155',
    botaoAtivoBorda: '#1e293b',
    inputBg: 'rgba(248, 250, 252, 0.95)', // slate-50/95
    inputBorder: '#334155',
    destaqueBg: '#475569', // slate-600
  },
  {
    id: 'azul_marinho',
    nome: 'Azul marinho',
    corHex: '#0c4a6e', // sky-900 / navy
    bordaHex: '#082f49', // sky-950
    textoCor: 'branco',
    textoHex: '#ffffff',
    faixaBgRgba: 'rgba(12, 74, 110, 0.18)',
    faixaBordaRgba: 'rgba(12, 74, 110, 0.45)',
    botaoInativoBgRgba: 'rgba(12, 74, 110, 0.28)',
    botaoAtivoBg: '#0c4a6e',
    botaoAtivoBorda: '#082f49',
    inputBg: 'rgba(240, 249, 255, 0.95)', // sky-50/95
    inputBorder: '#0c4a6e',
    destaqueBg: '#0284c7', // sky-600
  },
]

export const STORAGE_KEY_COR_CABECALHO = 'grupomec_cor_cabecalhos_secao'

/**
 * Lê o ID da cor ativa do localStorage ou null (padrão)
 */
export function obterCorCabecalhoSalva(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(STORAGE_KEY_COR_CABECALHO)
  } catch {
    return null
  }
}

/**
 * Salva no localStorage (se null, remove a chave para voltar ao padrão)
 */
export function salvarCorCabecalhoLocal(corId: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (!corId) {
      localStorage.removeItem(STORAGE_KEY_COR_CABECALHO)
    } else {
      localStorage.setItem(STORAGE_KEY_COR_CABECALHO, corId)
    }
  } catch {
    /* intentionally ignored */
  }
}

/**
 * Busca o objeto completo da cor pelo ID
 */
export function obterOpcaoCorPorId(corId: string | null | undefined): OpcaoCorCabecalho | null {
  if (!corId) return null
  return CORES_TRADICIONAIS_CABECALHO.find((c) => c.id === corId) || null
}

/**
 * Aplica as variáveis CSS no document.documentElement:
 * Quando corId for null ou 'padrao':
 * - Remove ou reseta as variáveis para o padrão do sistema (laranja em /despesas e neutro em cards)
 * Quando corId for uma das 7 opções:
 * - Define --cor-cabecalho-fundo, --cor-cabecalho-texto, etc. e a classe 'tema-cabecalho-personalizado'
 */
export function aplicarCorCabecalhoNoDocumento(corId: string | null | undefined): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const opcao = obterOpcaoCorPorId(corId)

  if (!opcao) {
    // Voltar ao padrão
    root.classList.remove('tema-cabecalho-personalizado')
    root.style.removeProperty('--cor-cabecalho-fundo')
    root.style.removeProperty('--cor-cabecalho-texto')
    root.style.removeProperty('--cor-cabecalho-borda')
    root.style.removeProperty('--cor-cabecalho-faixa')
    root.style.removeProperty('--cor-cabecalho-faixa-borda')
    root.style.removeProperty('--cor-cabecalho-botao-inativo')
    root.style.removeProperty('--cor-cabecalho-botao-ativo')
    root.style.removeProperty('--cor-cabecalho-botao-ativo-borda')
    root.style.removeProperty('--cor-cabecalho-input-bg')
    root.style.removeProperty('--cor-cabecalho-input-border')
    root.style.removeProperty('--cor-cabecalho-destaque')
    return
  }

  // Ativa modo personalizado
  root.classList.add('tema-cabecalho-personalizado')
  root.style.setProperty('--cor-cabecalho-fundo', opcao.corHex)
  root.style.setProperty('--cor-cabecalho-texto', opcao.textoHex)
  root.style.setProperty('--cor-cabecalho-borda', opcao.bordaHex)
  root.style.setProperty('--cor-cabecalho-faixa', opcao.faixaBgRgba)
  root.style.setProperty('--cor-cabecalho-faixa-borda', opcao.faixaBordaRgba)
  root.style.setProperty('--cor-cabecalho-botao-inativo', opcao.botaoInativoBgRgba)
  root.style.setProperty('--cor-cabecalho-botao-ativo', opcao.botaoAtivoBg)
  root.style.setProperty('--cor-cabecalho-botao-ativo-borda', opcao.botaoAtivoBorda)
  root.style.setProperty('--cor-cabecalho-input-bg', opcao.inputBg)
  root.style.setProperty('--cor-cabecalho-input-border', opcao.inputBorder)
  root.style.setProperty('--cor-cabecalho-destaque', opcao.destaqueBg)
}
