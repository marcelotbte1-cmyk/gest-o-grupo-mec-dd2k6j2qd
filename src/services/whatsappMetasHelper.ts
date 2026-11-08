/**
 * Utilitários para tratamento e validação de números de WhatsApp para envio de metas.
 * Aceita múltiplos números separados por vírgula (ex.: gerente da loja e supervisor).
 */

export interface NumeroWhatsAppValidado {
  /** Número limpo apenas com dígitos */
  rawDigits: string
  /** Número formatado para wa.me com DDI 55 (ex.: 5512988880330) */
  waPhone: string
  /** Se possui entre 10 e 13 dígitos válidos no padrão brasileiro */
  valido: boolean
  /** Mensagem de inconsistência quando inválido */
  motivoInvalido?: string
}

/**
 * Normaliza e valida um número individual para o formato aceito pelo WhatsApp.
 * - 10 dígitos: DDD + 8 dígitos (ex. telefone fixo 1234321004) -> waPhone: 551234321004
 * - 11 dígitos: DDD + 9 dígitos (ex. celular 12988661305) -> waPhone: 5512988661305
 * - 12 dígitos: DDI 55 + DDD + 8 dígitos (ex. 551234321004) -> waPhone: 551234321004
 * - 13 dígitos: DDI 55 + DDD + 9 dígitos (ex. 5512988661305) -> waPhone: 5512988661305
 */
export function normalizarNumeroWhatsApp(numeroBruto: string): NumeroWhatsAppValidado {
  const digits = (numeroBruto || '').replace(/\D/g, '')

  if (!digits) {
    return {
      rawDigits: '',
      waPhone: '',
      valido: false,
      motivoInvalido: 'vazio',
    }
  }

  // Comprimento aceito: 10 a 13 dígitos
  if (digits.length < 10) {
    return {
      rawDigits: digits,
      waPhone: '',
      valido: false,
      motivoInvalido: 'menos_10_digitos',
    }
  }

  if (digits.length > 13) {
    return {
      rawDigits: digits,
      waPhone: '',
      valido: false,
      motivoInvalido: 'mais_13_digitos',
    }
  }

  // Monta o waPhone com DDI 55
  let waPhone = digits
  if (digits.length === 10 || digits.length === 11) {
    waPhone = `55${digits}`
  } else if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith('55')) {
      // Se não começa com 55 mas tem 12 ou 13 dígitos, aceita usando os dígitos como estão
      waPhone = digits
    }
  }

  return {
    rawDigits: digits,
    waPhone,
    valido: true,
  }
}

/**
 * Faz o parsing de uma string que pode conter múltiplos números separados por vírgula (ou ponto e vírgula).
 * Retorna a lista de números analisados.
 */
export function extrairNumerosWhatsApp(campo: string | undefined | null): NumeroWhatsAppValidado[] {
  if (!campo || !campo.trim()) {
    return []
  }

  // Divide por vírgula ou ponto e vírgula
  const partes = campo
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)

  return partes.map(normalizarNumeroWhatsApp)
}

/**
 * Valida os números cadastrados para o formulário de Cadastros Gerais.
 * Retorna se há algum número inválido ou com menos de 10 dígitos.
 */
export function validarCampoWhatsAppCadastros(campo: string | undefined | null): {
  temNumeros: boolean
  numerosValidos: NumeroWhatsAppValidado[]
  numerosCurtos: string[]
  numerosInvalidos: string[]
} {
  const lista = extrairNumerosWhatsApp(campo)
  const numerosValidos = lista.filter((n) => n.valido)
  const numerosCurtos = lista
    .filter((n) => !n.valido && n.motivoInvalido === 'menos_10_digitos')
    .map((n) => n.rawDigits)
  const numerosInvalidos = lista
    .filter((n) => !n.valido && n.motivoInvalido !== 'menos_10_digitos')
    .map((n) => n.rawDigits)

  return {
    temNumeros: lista.length > 0,
    numerosValidos,
    numerosCurtos,
    numerosInvalidos,
  }
}

export interface DadosMensagemWhatsAppMetas {
  lojaCodigo: string
  lojaNome: string
  mesNome: string
  ano: number
  /**
   * Itens da distribuição diária do mês atual
   */
  distribuicaoDiaria?: Array<{
    meta_mec_dia?: number
    meta_cacau_dia?: number
    meta_1_dia?: number
    meta_2_dia?: number
    meta_faturamento_dia?: number
    realizado_faturamento_dia?: number
  }>
  /**
   * Metas cadastradas no registro mensal como fallback caso a distribuição diária esteja zerada
   */
  metaMensal?: {
    meta_mec?: number
    meta_cacau?: number
    meta_1?: number
    meta_2?: number
  } | null
}

export interface MensagemWhatsAppMetasResultado {
  texto: string
  metaMec: number
  metaCacau: number
  /**
   * Mantido para compatibilidade onde invocado, mas não entra mais na mensagem.
   * Representa a soma se houver, ou 0.
   */
  metaTotal?: number
  realizado: number
  /**
   * Mantido para compatibilidade retroativa (opcional).
   */
  atingimentoPct?: number
  atingimentoMecPct: number | null
  atingimentoCacauPct: number | null
}

function formatarMoedaBRL(val: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
}

/**
 * Monta o texto completo da mensagem de WhatsApp das Metas.
 *
 * REGRAS DO NEGÓCIO (Grupo MeC):
 * 1. NÃO EXISTE 'Meta Total' — Meta MeC e Meta Cacau são metas DIFERENTES, INDEPENDENTES e INDIVIDUAIS.
 * 2. As linhas de meta e atingimento são independentes por meta:
 *    - '• *Total da Meta MeC:* R$ X'
 *    - '• *Atingimento Meta MeC:* X%' (Realizado ÷ Meta MeC)
 *    - '• *Total da Meta Cacau:* R$ Y'
 *    - '• *Atingimento Meta Cacau:* Y%' (Realizado ÷ Meta Cacau)
 * 3. Quando uma das metas for R$ 0,00 ou não existir para a loja, OMITIR a linha inteira dela
 *    (tanto a meta quanto o atingimento) em vez de exibir R$ 0,00.
 * 4. Dividir por zero nunca deve exibir % (omitir quando meta <= 0).
 * 5. Se NENHUMA das duas metas tiver valor positivo (> 0), exibe apenas o Realizado (e omite atingimentos).
 *
 * Formato padrão para loja MeC (ex.: L01):
 * *Resumo de Metas — L01 (Cacau Show Taubaté Shopping)*
 * Competência: Novembro/2026
 *
 * • *Total da Meta MeC:* R$ 420.000,00
 * • *Realizado:* R$ 150.000,00
 * • *Atingimento Meta MeC:* 35.7%
 *
 * _Acompanhamento gerado pelo Gestão Grupo MeC_
 */
export function formatarMensagemWhatsAppMetas(
  dados: DadosMensagemWhatsAppMetas,
): MensagemWhatsAppMetasResultado {
  const { lojaCodigo, lojaNome, mesNome, ano, distribuicaoDiaria = [], metaMensal } = dados

  // Soma a distribuição diária da competência
  let somaMec = 0
  let somaCacau = 0
  let somaRealizado = 0

  for (const d of distribuicaoDiaria) {
    somaRealizado += Number(d.realizado_faturamento_dia || 0)
    // Se existir meta_mec_dia, soma em MeC; fallback para meta_1_dia ou meta_faturamento_dia quando apropriado
    if (d.meta_mec_dia !== undefined && d.meta_mec_dia !== null) {
      somaMec += Number(d.meta_mec_dia || 0)
    } else if (d.meta_1_dia !== undefined && d.meta_1_dia !== null) {
      somaMec += Number(d.meta_1_dia || 0)
    } else if (d.meta_faturamento_dia !== undefined && d.meta_faturamento_dia !== null) {
      somaMec += Number(d.meta_faturamento_dia || 0)
    }

    if (d.meta_cacau_dia !== undefined && d.meta_cacau_dia !== null) {
      somaCacau += Number(d.meta_cacau_dia || 0)
    } else if (d.meta_2_dia !== undefined && d.meta_2_dia !== null) {
      somaCacau += Number(d.meta_2_dia || 0)
    }
  }

  // Fallback caso a distribuição diária não tenha metas cadastradas (soma = 0)
  if (somaMec === 0 && metaMensal) {
    somaMec = Number(metaMensal.meta_mec || metaMensal.meta_1 || 0)
  }
  if (somaCacau === 0 && metaMensal) {
    somaCacau = Number(metaMensal.meta_cacau || metaMensal.meta_2 || 0)
  }

  const atingimentoMecPct = somaMec > 0 ? (somaRealizado / somaMec) * 100 : null
  const atingimentoCacauPct = somaCacau > 0 ? (somaRealizado / somaCacau) * 100 : null

  // Monta as linhas da mensagem
  const linhas: string[] = [
    `*Resumo de Metas — ${lojaCodigo || ''} (${lojaNome || ''})*`,
    `Competência: ${mesNome}/${ano}`,
    ``,
  ]

  // Linhas de metas: exibe apenas se meta > 0
  if (somaMec > 0) {
    linhas.push(`• *Total da Meta MeC:* ${formatarMoedaBRL(somaMec)}`)
  }
  if (somaCacau > 0) {
    linhas.push(`• *Total da Meta Cacau:* ${formatarMoedaBRL(somaCacau)}`)
  }

  // Linha de Realizado
  linhas.push(`• *Realizado:* ${formatarMoedaBRL(somaRealizado)}`)

  // Atingimento individual por meta (apenas para metas > 0)
  if (somaMec > 0 && atingimentoMecPct !== null) {
    linhas.push(`• *Atingimento Meta MeC:* ${atingimentoMecPct.toFixed(1)}%`)
  }
  if (somaCacau > 0 && atingimentoCacauPct !== null) {
    linhas.push(`• *Atingimento Meta Cacau:* ${atingimentoCacauPct.toFixed(1)}%`)
  }

  linhas.push(``)
  linhas.push(`_Acompanhamento gerado pelo Gestão Grupo MeC_`)

  return {
    texto: linhas.join('\n'),
    metaMec: somaMec,
    metaCacau: somaCacau,
    metaTotal: somaMec + somaCacau,
    realizado: somaRealizado,
    atingimentoPct: atingimentoMecPct ?? atingimentoCacauPct ?? 0,
    atingimentoMecPct,
    atingimentoCacauPct,
  }
}
