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

export interface ItemDistribuicaoDiariaWhatsApp {
  data?: string
  dia_mes?: number
  meta_mec_dia?: number
  meta_cacau_dia?: number
  meta_1_dia?: number
  meta_2_dia?: number
  meta_3_dia?: number
  meta_pe_dia?: number
  meta_faturamento_dia?: number
  realizado_faturamento_dia?: number
}

export interface DadosMensagemWhatsAppMetas {
  lojaCodigo: string
  lojaNome: string
  mesNome: string
  ano: number
  /**
   * Número do mês (1 a 12). Opcional, deduzido a partir de mesNome ou da competência dos dados se omitido.
   */
  mesNum?: number
  /**
   * Itens da distribuição diária do mês atual
   */
  distribuicaoDiaria?: ItemDistribuicaoDiariaWhatsApp[]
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
   * Mantido para compatibilidade onde invocado, mas não entra mais no resumo.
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

const MESES_MAPA: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  março: 3,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
}

/**
 * Retorna a meta de referência do dia para a linha da tabela diária.
 * Respeita a regra de perfis de loja do Grupo MeC:
 * - Cacau Show (L01, L02, etc.): MeC (meta_mec_dia > 0) ou Cacau (meta_cacau_dia > 0).
 *   Se ambas existirem no dia, usa a meta ativa MeC (ou Cacau se MeC for 0).
 * - Pingo Doce / Havaianas / Under Down: meta_1_dia, meta_faturamento_dia ou meta_pe_dia.
 */
export interface MetasDiaPar {
  metaMecDia: number
  metaCacauDia: number
}

/**
 * Extrai os valores diários de Meta MeC e Meta Cacau para uma linha da distribuição diária.
 * Respeita a regra de perfis de loja do Grupo MeC:
 * - Cacau Show (L01, L02, etc.): Meta MeC e Meta Cacau diretas.
 * - Lojas sem divisão Cacau (Pingo Doce, Havaianas, Under Down):
 *   a meta da loja é tratada em metaMecDia e metaCacauDia fica 0.
 */
export function extrairMetasDia(
  d: ItemDistribuicaoDiariaWhatsApp,
  lojaCodigo = '',
  lojaNome = '',
): MetasDiaPar {
  const codUpper = (lojaCodigo || '').toUpperCase()
  const nomeUpper = (lojaNome || '').toUpperCase()

  const ehPingoDoce =
    ['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => codUpper.includes(c)) ||
    nomeUpper.includes('PINGO DOCE')

  const ehUnderDown =
    ['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => codUpper.includes(c)) ||
    nomeUpper.includes('UNDER DOWN') ||
    codUpper.includes('CANAIS') ||
    nomeUpper.includes('CANAIS')

  const ehHavaianas =
    ['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => codUpper.includes(c),
    ) || nomeUpper.includes('HAVAIANAS')

  const ehCacauShow = !ehPingoDoce && !ehUnderDown && !ehHavaianas

  if (ehCacauShow) {
    const metaDiaMec = d.meta_mec_dia ?? d.meta_1_dia ?? d.meta_faturamento_dia ?? 0
    const metaDiaCacau = d.meta_cacau_dia ?? d.meta_2_dia ?? 0
    return {
      metaMecDia: Number(metaDiaMec || 0),
      metaCacauDia: Number(metaDiaCacau || 0),
    }
  }

  if (ehPingoDoce) {
    const m1 = d.meta_1_dia ?? d.meta_faturamento_dia ?? d.meta_mec_dia ?? 0
    const m2 = d.meta_2_dia ?? d.meta_cacau_dia ?? 0
    return {
      metaMecDia: Number((m1 > 0 ? m1 : m2) || 0),
      metaCacauDia: 0,
    }
  }

  // Under Down ou Havaianas
  const m1 = d.meta_1_dia ?? d.meta_faturamento_dia ?? 0
  const mPe = d.meta_pe_dia ?? d.meta_mec_dia ?? 0
  const m2 = d.meta_2_dia ?? 0
  const m3 = d.meta_3_dia ?? 0
  const escolhida = m1 > 0 ? m1 : mPe > 0 ? mPe : m2 > 0 ? m2 : m3
  return {
    metaMecDia: Number(escolhida || 0),
    metaCacauDia: 0,
  }
}

/**
 * Retorna a meta de referência do dia para a linha da tabela diária (compatibilidade).
 */
export function extrairMetaDiaRef(
  d: ItemDistribuicaoDiariaWhatsApp,
  lojaCodigo = '',
  lojaNome = '',
): number {
  const { metaMecDia, metaCacauDia } = extrairMetasDia(d, lojaCodigo, lojaNome)
  if (metaMecDia > 0) return metaMecDia
  if (metaCacauDia > 0) return metaCacauDia
  return 0
}

/**
 * Monta o texto completo da mensagem de WhatsApp das Metas, contendo:
 * 1. Cabeçalho de resumo da loja e competência
 * 2. Bloco de metas ativas:
 *    - '• Total da Meta MeC: R$ X' (apenas se meta_mec > 0)
 *    - '• Total da Meta Cacau: R$ Y' (apenas se meta_cacau > 0)
 *    - Se realizado > 0 (uso no meio do mês):
 *        • Realizado: R$ R
 *        • Atingimento Meta MeC: X% (se meta_mec > 0)
 *        • Atingimento Meta Cacau: Y% (se meta_cacau > 0)
 *      Se realizado === 0 (envio pré-mês):
 *        OMITIR Realizado e Atingimentos (não exibir valores zerados)
 * 3. Tabela diária de metas no corpo da mensagem:
 *    - SEM colunas Real e %
 *    - Cada linha mostra somente as metas do dia:
 *      * Se a loja tiver Meta MeC e Meta Cacau ativas:
 *        '*DD/MM — Meta MeC R$ X — Meta Cacau R$ Y*'
 *      * Se só tiver Meta MeC:
 *        '*DD/MM — Meta MeC R$ X*'
 *      * Se só tiver Meta Cacau:
 *        '*DD/MM — Meta Cacau R$ Y*'
 *      * Se a loja não tiver nenhuma das duas no mês:
 *        '*DD/MM — Meta R$ 0,00*'
 * 4. Linha de total ao fim da tabela:
 *    - Segue a mesma regra das linhas diárias:
 *      * '*Total — Meta MeC R$ X — Meta Cacau R$ Y*'
 *      * '*Total — Meta MeC R$ X*'
 *      * '*Total — Meta Cacau R$ Y*'
 *      * '*Total — Meta R$ 0,00*'
 *
 * REGRAS DO NEGÓCIO (Grupo MeC):
 * 1. NÃO EXISTE 'Meta Total' no resumo — Meta MeC e Meta Cacau são independentes.
 * 2. Envio pré-mês não exibe Realizado zerado nem Atingimento zerado.
 * 3. A mensagem NÃO contém frases soltas sem tabela (link wa.me carrega todo o texto).
 * 4. A mensagem pode ficar longa (28–31 dias) — NÃO truncar.
 */
export function formatarMensagemWhatsAppMetas(
  dados: DadosMensagemWhatsAppMetas,
): MensagemWhatsAppMetasResultado {
  const {
    lojaCodigo,
    lojaNome,
    mesNome,
    ano,
    mesNum: mesNumParam,
    distribuicaoDiaria = [],
    metaMensal,
  } = dados

  // Determina o número do mês (1 a 12)
  let mesNum = mesNumParam
  if (!mesNum) {
    const limpo = (mesNome || '').toLowerCase().trim()
    mesNum = MESES_MAPA[limpo] || 1
    // Tenta deduzir a partir dos itens se não achou pelo nome
    if (!mesNum && distribuicaoDiaria.length > 0) {
      for (const d of distribuicaoDiaria) {
        if (d.data && d.data.length >= 7) {
          const m = parseInt(d.data.substring(5, 7), 10)
          if (m >= 1 && m <= 12) {
            mesNum = m
            break
          }
        }
      }
    }
  }
  const mesFormatado = String(mesNum).padStart(2, '0')

  // Quantidade de dias no mês da competência
  const totalDiasMes = new Date(ano, mesNum, 0).getDate()

  // Mapeia os itens da distribuição diária por dia do mês (1..totalDiasMes)
  const mapaPorDia = new Map<number, ItemDistribuicaoDiariaWhatsApp>()
  for (const d of distribuicaoDiaria) {
    let dia = d.dia_mes
    if (!dia && d.data) {
      const parteDia = d.data.substring(8, 10)
      dia = parseInt(parteDia, 10)
    }
    if (dia && dia >= 1 && dia <= 31) {
      mapaPorDia.set(dia, d)
    }
  }

  // Soma a distribuição diária da competência
  let somaMec = 0
  let somaCacau = 0
  let somaRealizado = 0

  for (const d of distribuicaoDiaria) {
    somaRealizado += Number(d.realizado_faturamento_dia || 0)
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

  // Identifica se a loja tem meta MeC e/ou meta Cacau ativas na competência
  const temMec = somaMec > 0
  const temCacau = somaCacau > 0

  // Monta as linhas da mensagem
  const linhas: string[] = [
    `*Resumo de Metas — ${lojaCodigo || ''} (${lojaNome || ''})*`,
    `Competência: ${mesNome}/${ano}`,
    ``,
  ]

  // Linhas de metas do resumo: exibe apenas se meta > 0
  if (temMec) {
    linhas.push(`• *Total da Meta MeC:* ${formatarMoedaBRL(somaMec)}`)
  }
  if (temCacau) {
    linhas.push(`• *Total da Meta Cacau:* ${formatarMoedaBRL(somaCacau)}`)
  }

  // REGRA PRÉ-MÊS VS MEIO DO MÊS:
  // Se o realizado for zero (envio pré-mês), removemos Realizado e Atingimentos
  // Se o realizado for maior que zero (meio do mês), mantemos as linhas de Realizado e Atingimentos
  if (somaRealizado > 0) {
    linhas.push(`• *Realizado:* ${formatarMoedaBRL(somaRealizado)}`)

    if (temMec && atingimentoMecPct !== null) {
      linhas.push(`• *Atingimento Meta MeC:* ${atingimentoMecPct.toFixed(1)}%`)
    }
    if (temCacau && atingimentoCacauPct !== null) {
      linhas.push(`• *Atingimento Meta Cacau:* ${atingimentoCacauPct.toFixed(1)}%`)
    }
  }

  linhas.push(``)
  linhas.push(`*Distribuição Diária:*`)

  // TABELA DIÁRIA DE METAS (sem colunas Real e %)
  // Formatos:
  // - Ambas: *01/11 — Meta MeC R$ X — Meta Cacau R$ Y*
  // - Só MeC: *01/11 — Meta MeC R$ X*
  // - Só Cacau: *01/11 — Meta Cacau R$ Y*
  // - Nenhuma ativa: *01/11 — Meta R$ 0,00*
  let totalTabelaMec = 0
  let totalTabelaCacau = 0

  for (let dia = 1; dia <= totalDiasMes; dia++) {
    const diaFormatado = `${String(dia).padStart(2, '0')}/${mesFormatado}`
    const item = mapaPorDia.get(dia)

    let diaMec = 0
    let diaCacau = 0

    if (item) {
      const extraido = extrairMetasDia(item, lojaCodigo, lojaNome)
      diaMec = extraido.metaMecDia
      diaCacau = extraido.metaCacauDia
    }

    totalTabelaMec += diaMec
    totalTabelaCacau += diaCacau

    let linhaDia = ''
    if (temMec && temCacau) {
      linhaDia = `*${diaFormatado} — Meta MeC ${formatarMoedaBRL(diaMec)} — Meta Cacau ${formatarMoedaBRL(diaCacau)}*`
    } else if (temMec) {
      linhaDia = `*${diaFormatado} — Meta MeC ${formatarMoedaBRL(diaMec)}*`
    } else if (temCacau) {
      linhaDia = `*${diaFormatado} — Meta Cacau ${formatarMoedaBRL(diaCacau)}*`
    } else {
      linhaDia = `*${diaFormatado} — Meta ${formatarMoedaBRL(0)}*`
    }

    linhas.push(linhaDia)
  }

  // Linha final da tabela (Total):
  // Usa o somatório da tabela se > 0, senão os totais consolidados somaMec / somaCacau
  const totalFinalMec = totalTabelaMec > 0 ? totalTabelaMec : somaMec
  const totalFinalCacau = totalTabelaCacau > 0 ? totalTabelaCacau : somaCacau

  let linhaTotal = ''
  if (temMec && temCacau) {
    linhaTotal = `*Total — Meta MeC ${formatarMoedaBRL(totalFinalMec)} — Meta Cacau ${formatarMoedaBRL(totalFinalCacau)}*`
  } else if (temMec) {
    linhaTotal = `*Total — Meta MeC ${formatarMoedaBRL(totalFinalMec)}*`
  } else if (temCacau) {
    linhaTotal = `*Total — Meta Cacau ${formatarMoedaBRL(totalFinalCacau)}*`
  } else {
    linhaTotal = `*Total — Meta ${formatarMoedaBRL(0)}*`
  }

  linhas.push(linhaTotal)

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
