import type { Loja } from '@/types'

/**
 * Normaliza string removendo acentos, caracteres não alfanuméricos,
 * múltiplos espaços e convertendo para minúsculas.
 */
export function normalizarTextoComparacao(str: any): string {
  if (str === null || str === undefined) return ''
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type StatusCorrespondenciaLoja =
  | 'correspondencia_unica' // Identificou exatamente uma loja (igual à atual ou outra)
  | 'correspondencia_multipla' // Mais de uma loja candidata encontrada (ambiguidade)
  | 'nao_identificada' // Nenhuma loja conhecida correspondeu ao texto

export interface ResultadoIdentificacaoLoja {
  status: StatusCorrespondenciaLoja
  lojaIdentificada?: Loja // presente quando correspondencia_unica
  candidatos: Loja[]
  ehLojaAtual: boolean
  bloquearImportacao: boolean
  precisaConfirmacao: boolean
  mensagem?: string
}

/**
 * Identifica a loja de um rótulo presente no arquivo importado (ex: "SP TAUBATE CENTRO")
 * contra uma lista de lojas conhecidas e a loja atualmente selecionada no fechamento.
 *
 * Regras:
 * 1. Correspondência exata/parcial por Apelidos (aliases) normalizados.
 *    - Se um apelido coincidir de forma única com uma loja, essa é a loja identificada.
 * 2. Correspondência por Código ("Loja 02", "L02", "L2") ou Nome oficial ("Cacau Show Centro I").
 * 3. Se houver correspondência ÚNICA:
 *    - Se for a mesma loja do fechamento atual -> liberado (sem bloqueio, sem confirmação).
 *    - Se for de OUTRA loja conhecida -> BLOQUEIO por segurança.
 * 4. Se houver correspondência MÚLTIPLA ou NÃO IDENTIFICADA:
 *    - Pergunta / pede confirmação do usuário (não bloqueia sumariamente se não for de outra loja certa).
 */
export function identificarLojaArquivo(
  lojaArquivoTexto: string | undefined | null,
  lojaAtual: Loja | null,
  todasLojas: Loja[],
): ResultadoIdentificacaoLoja {
  if (!lojaArquivoTexto || !lojaArquivoTexto.trim()) {
    return {
      status: 'nao_identificada',
      candidatos: [],
      ehLojaAtual: true,
      bloquearImportacao: false,
      precisaConfirmacao: false,
    }
  }

  const normArquivo = normalizarTextoComparacao(lojaArquivoTexto)
  const normArquivoCompacto = normArquivo.replace(/\s+/g, '')

  if (!normArquivo) {
    return {
      status: 'nao_identificada',
      candidatos: [],
      ehLojaAtual: true,
      bloquearImportacao: false,
      precisaConfirmacao: false,
    }
  }

  // Mapa de pontuação ou matching por loja
  // Estratégia em camadas:
  // Camada 1: Match EXATO de apelido, código ou nome
  const matchExato: Loja[] = []
  // Camada 2: Match por inclusão mútua (substring) de apelido, código ou nome
  const matchInclusao: Loja[] = []

  for (const loja of todasLojas) {
    const apelidos = Array.isArray(loja.apelidos) ? loja.apelidos : []
    const normCodigo = normalizarTextoComparacao(loja.codigo)
    const normCodigoCompacto = normCodigo.replace(/\s+/g, '')
    const normNome = normalizarTextoComparacao(loja.nome)
    const normNomeCompacto = normNome.replace(/\s+/g, '')

    const normApelidos = apelidos.map((a) => normalizarTextoComparacao(a)).filter(Boolean)
    const normApelidosCompactos = normApelidos.map((a) => a.replace(/\s+/g, ''))

    // 1. Match exato
    const ehMatchExatoApelido = normApelidos.some((a) => a === normArquivo)
    const ehMatchExatoCodigo =
      normCodigo === normArquivo || normCodigoCompacto === normArquivoCompacto
    const ehMatchExatoNome = normNome === normArquivo || normNomeCompacto === normArquivoCompacto

    if (ehMatchExatoApelido || ehMatchExatoCodigo || ehMatchExatoNome) {
      matchExato.push(loja)
      continue
    }

    // 2. Match por inclusão
    // Regra de segurança: evitar falsos positivos de números (ex: "Centro I" não pode bater em "Centro II")
    // Se o arquivo termina em "centro" e a loja é "centro ii", não deve casar
    const ehMatchInclusaoApelido = normApelidos.some((a) => {
      if (!a) return false
      // Se um tem sufixo romano " ii" ou " 2" e o outro não tem, não é match
      const aTemII = /\b(ii|2)\b/.test(a)
      const arqTemII = /\b(ii|2)\b/.test(normArquivo)
      if (aTemII !== arqTemII) return false

      return (
        normArquivo.includes(a) ||
        a.includes(normArquivo) ||
        normArquivoCompacto.includes(a.replace(/\s+/g, '')) ||
        a.replace(/\s+/g, '').includes(normArquivoCompacto)
      )
    })

    const arqTemII = /\b(ii|2)\b/.test(normArquivo)
    const nomeTemII = /\b(ii|2)\b/.test(normNome)
    const podeCasarNome = arqTemII === nomeTemII

    const ehMatchInclusaoNome =
      podeCasarNome &&
      (normArquivo.includes(normNome) ||
        normNome.includes(normArquivo) ||
        normArquivoCompacto.includes(normNomeCompacto) ||
        normNomeCompacto.includes(normArquivoCompacto))

    const ehMatchInclusaoCodigo =
      normArquivo.includes(normCodigo) ||
      normCodigo.includes(normArquivo) ||
      normArquivoCompacto.includes(normCodigoCompacto) ||
      normCodigoCompacto.includes(normArquivoCompacto)

    if (ehMatchInclusaoApelido || ehMatchInclusaoNome || ehMatchInclusaoCodigo) {
      matchInclusao.push(loja)
    }
  }

  // Determinar candidatos finais priorizando match exato
  let candidatos = matchExato
  if (candidatos.length === 0) {
    candidatos = matchInclusao
  }

  // Deduplicar candidatos por id
  const mapUnicos = new Map<string, Loja>()
  candidatos.forEach((l) => mapUnicos.set(l.id, l))
  candidatos = Array.from(mapUnicos.values())

  // Se a lojaAtual estiver nos candidatos e houver ambiguidade,
  // checamos se lojaAtual possui match mais específico
  if (candidatos.length > 1 && lojaAtual) {
    const atualNoExato = matchExato.find((l) => l.id === lojaAtual.id)
    if (atualNoExato && matchExato.length === 1) {
      candidatos = [atualNoExato]
    }
  }

  // CASO 1: Correspondência ÚNICA
  if (candidatos.length === 1) {
    const lojaMatch = candidatos[0]
    const ehMesmaLoja = Boolean(lojaAtual && lojaMatch.id === lojaAtual.id)

    if (ehMesmaLoja) {
      return {
        status: 'correspondencia_unica',
        lojaIdentificada: lojaMatch,
        candidatos,
        ehLojaAtual: true,
        bloquearImportacao: false,
        precisaConfirmacao: false,
      }
    } else {
      // Arquivo pertence a outra loja conhecida -> BLOQUEIO
      return {
        status: 'correspondencia_unica',
        lojaIdentificada: lojaMatch,
        candidatos,
        ehLojaAtual: false,
        bloquearImportacao: true,
        precisaConfirmacao: false,
        mensagem: `O arquivo pertence à ${lojaMatch.codigo} (${lojaMatch.nome}), mas o fechamento atual é da ${
          lojaAtual ? `${lojaAtual.codigo} (${lojaAtual.nome})` : 'loja não selecionada'
        }. Por segurança, a importação foi bloqueada.`,
      }
    }
  }

  // CASO 2: Correspondência MÚLTIPLA (Ambiguidade)
  if (candidatos.length > 1) {
    const contemAtual = lojaAtual && candidatos.some((c) => c.id === lojaAtual.id)
    return {
      status: 'correspondencia_multipla',
      candidatos,
      ehLojaAtual: Boolean(contemAtual),
      bloquearImportacao: false,
      precisaConfirmacao: true,
      mensagem: `O rótulo "${lojaArquivoTexto}" corresponde a múltiplas lojas (${candidatos
        .map((c) => `${c.codigo} - ${c.nome}`)
        .join(', ')}). Confirme se deseja importar para a ${
        lojaAtual ? `${lojaAtual.codigo} (${lojaAtual.nome})` : 'loja atual'
      }.`,
    }
  }

  // CASO 3: Rótulo não identificado entre lojas conhecidas
  // Se não foi identificado, não temos certeza se é de outra loja conhecida:
  // Permite com pedido de confirmação/aviso, sem bloqueio sumário
  return {
    status: 'nao_identificada',
    candidatos: [],
    ehLojaAtual: false,
    bloquearImportacao: false,
    precisaConfirmacao: true,
    mensagem: `O rótulo da loja no arquivo ("${lojaArquivoTexto}") não corresponde com certeza a nenhuma loja cadastrada. Confirme se este relatório pertence realmente à ${
      lojaAtual ? `${lojaAtual.codigo} (${lojaAtual.nome})` : 'loja atual'
    }.`,
  }
}
