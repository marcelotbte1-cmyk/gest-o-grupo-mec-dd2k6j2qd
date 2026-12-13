import pb from '@/lib/pocketbase/client'
import type {
  MetaModeloOperacao,
  MetaLojaConfig,
  MetaMensal,
  MetaDistribuicaoDiaria,
  Fechamento,
  CodigoModeloOperacao,
  Loja,
} from '@/types'
import { obterFeriado } from '@/lib/pontoCalculos'
import { obterPesosDiarios2025 } from './metasPesos2025'
import { encontrarDataEquivalente2025 } from '@/shared/metas-regra-definitiva'
import { garantirPesosDiarios2025 } from './metasPesosAuto2025'
import {
  ehLojaSemReferencia2025,
  calcularPesosDiasSemanaMediaPropriaL11,
} from './metasL11PesosMediaPropria'

/**
 * Listar modelos de operação cadastrados
 */
export async function listarModelosOperacao(): Promise<MetaModeloOperacao[]> {
  try {
    return await pb.collection('metas_modelos_operacao').getFullList<MetaModeloOperacao>({
      filter: 'ativo = true',
      sort: 'codigo',
    })
  } catch (err) {
    console.warn('Erro ao listar modelos de operação:', err)
    return []
  }
}

/**
 * Obter ou criar vínculo de configuração de modelo de uma loja
 */
export async function obterOuCriarConfigLoja(lojaId: string): Promise<MetaLojaConfig | null> {
  try {
    const list = await pb.collection('metas_lojas_config').getFullList<MetaLojaConfig>({
      filter: `loja_id = '${lojaId}'`,
      expand: 'modelo_id,loja_id',
    })

    if (list.length > 0) {
      return list[0]
    }

    // Se não existir, descobre o modelo padrão pela loja
    const loja = await pb.collection('lojas').getOne(lojaId)
    const cod = (loja.codigo || '').toUpperCase()
    const seg = (loja.segmento || '').toLowerCase()

    let codModelo: CodigoModeloOperacao = 'cacau_pingo'
    if (
      cod.includes('03') ||
      cod.includes('UNDER') ||
      seg.includes('multimarcas') ||
      cod.includes('CANAIS') ||
      (loja.nome || '').toUpperCase().includes('CANAIS')
    ) {
      // Canais (Vendas Corporativas da Loja 02 Cacau Show) segue o mesmo modelo Under Down (M1, M2, M3)
      codModelo = 'under_down'
    } else if (
      cod.includes('04') ||
      cod.includes('09') ||
      cod.includes('10') ||
      seg.includes('havaianas')
    ) {
      codModelo = 'havaianas'
    }

    const modRec = await pb
      .collection('metas_modelos_operacao')
      .getFirstListItem(`codigo = '${codModelo}'`)

    const novo = await pb.collection('metas_lojas_config').create<MetaLojaConfig>({
      loja_id: lojaId,
      modelo_id: modRec.id,
      observacoes: 'Vínculo automático criado',
    })

    return await pb.collection('metas_lojas_config').getOne<MetaLojaConfig>(novo.id, {
      expand: 'modelo_id,loja_id',
    })
  } catch (err) {
    console.error('Erro ao obter/criar config de loja de metas:', err)
    return null
  }
}

/**
 * Atualizar modelo de operação vinculado à loja
 */
export async function atualizarConfigLoja(
  configId: string,
  modeloId: string,
  observacoes?: string,
  usuarioId?: string,
): Promise<MetaLojaConfig> {
  const antigo = await pb
    .collection('metas_lojas_config')
    .getOne(configId)
    .catch(() => null)
  const res = await pb.collection('metas_lojas_config').update<MetaLojaConfig>(
    configId,
    {
      modelo_id: modeloId,
      observacoes: observacoes ?? '',
    },
    {
      expand: 'modelo_id,loja_id',
    },
  )

  if (usuarioId && antigo && antigo.modelo_id !== modeloId) {
    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioId,
        entidade: 'metas_lojas_config',
        registro_id: configId,
        campo: 'modelo_id',
        valor_anterior: antigo.modelo_id,
        valor_novo: modeloId,
        justificativa: 'Alteração do modelo de operação da loja',
      })
    } catch (e) {
      console.warn('Erro ao registrar auditoria:', e)
    }
  }

  return res
}

/**
 * Listar metas mensais de uma loja em um determinado ano (ou anos)
 */
export async function listarMetasMensaisLoja(
  lojaId: string,
  ano: number,
): Promise<{ atual: MetaMensal[]; anterior: MetaMensal[] }> {
  try {
    const atual = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${ano}`,
      sort: 'mes',
    })

    const anterior = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${ano - 1}`,
      sort: 'mes',
    })

    return { atual, anterior }
  } catch (err) {
    console.warn('Erro ao carregar metas mensais da loja:', err)
    return { atual: [], anterior: [] }
  }
}

/**
 * Buscar resumo sugerido dos fechamentos diários para uma loja e competência
 */
export async function buscarRealizadoSugeridoFechamentos(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
): Promise<{
  faturamentoTotal: number
  totalTickets: number
  ticketMedio: number
  diasComFechamento: number
  diasAuditados?: number
  origem?: string
}> {
  try {
    const inicio = `${competencia}-01`
    const fim = `${competencia}-31`

    const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
      filter: `loja_id = '${lojaId}' && data >= '${inicio}' && data <= '${fim}'`,
    })

    let faturamentoTotal = 0
    let totalTickets = 0
    let diasComFechamento = 0
    let diasAuditados = 0

    for (const f of fechamentos) {
      const valorDia =
        f.auditado && (f.valor_final_auditado || 0) > 0 ? f.valor_final_auditado! : f.total_dia || 0
      faturamentoTotal += valorDia
      totalTickets += f.quantidade_tickets || 0
      if (valorDia > 0 || (f.quantidade_tickets || 0) > 0) {
        diasComFechamento++
      }
      if (f.auditado && (f.valor_final_auditado || 0) > 0) {
        diasAuditados++
      }
    }

    const ticketMedio = totalTickets > 0 ? faturamentoTotal / totalTickets : 0

    return {
      faturamentoTotal,
      totalTickets,
      ticketMedio: Math.round(ticketMedio * 100) / 100,
      diasComFechamento,
      diasAuditados,
      origem:
        diasAuditados > 0 && diasAuditados === diasComFechamento
          ? 'auditado'
          : diasAuditados > 0
            ? 'parcialmente auditado'
            : 'bruto',
    }
  } catch (err) {
    console.warn('Erro ao buscar fechamentos para sugestão:', err)
    return {
      faturamentoTotal: 0,
      totalTickets: 0,
      ticketMedio: 0,
      diasComFechamento: 0,
      diasAuditados: 0,
      origem: 'bruto',
    }
  }
}

/**
 * Salvar (criar ou atualizar) registro de meta mensal com auditoria
 */
export async function salvarMetaMensal(
  dados: Partial<MetaMensal> & { loja_id: string; ano: number; mes: number },
  usuarioId?: string,
): Promise<MetaMensal> {
  const competencia = `${dados.ano}-${String(dados.mes).padStart(2, '0')}`

  // Arredondar valores numéricos na gravação individual
  const dadosNormalizados = { ...dados }
  const camposArredondar = [
    'meta_1',
    'meta_2',
    'meta_3',
    'meta_mec',
    'meta_cacau',
    'meta_tm',
    'meta_pm',
    'meta_pa',
    'realizado_faturamento',
    'realizado_tm',
    'realizado_desconto_valor',
    'realizado_desconto_percentual',
    'realizado_pm',
    'realizado_pa',
  ] as const

  for (const campo of camposArredondar) {
    if (dadosNormalizados[campo] !== undefined) {
      ;(dadosNormalizados as any)[campo] = arredondarParaGravacao(dadosNormalizados[campo], 2)
    }
  }

  const camposInteiros = [
    'meta_tickets',
    'meta_volume',
    'realizado_tickets',
    'realizado_volume',
  ] as const
  for (const campo of camposInteiros) {
    if (dadosNormalizados[campo] !== undefined) {
      ;(dadosNormalizados as any)[campo] = arredondarParaGravacao(dadosNormalizados[campo], 0)
    }
  }

  const payload = {
    ...dadosNormalizados,
    competencia,
  }

  // Verificar se já existe registro para a competência
  let existente: MetaMensal | null = null
  try {
    existente = await pb
      .collection('metas_mensais')
      .getFirstListItem<MetaMensal>(
        `loja_id = '${dados.loja_id}' && competencia = '${competencia}'`,
      )
  } catch (_) {
    existente = null
  }

  let res: MetaMensal
  if (existente?.id) {
    res = await pb.collection('metas_mensais').update<MetaMensal>(existente.id, payload)
    if (usuarioId) {
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId,
          entidade: 'metas_mensais',
          registro_id: existente.id,
          campo: 'geral',
          valor_anterior: JSON.stringify(existente),
          valor_novo: JSON.stringify(res),
          justificativa: `Atualização de meta/realizado para ${competencia}`,
        })
      } catch (e) {
        console.warn('Erro ao registrar auditoria:', e)
      }
    }
  } else {
    res = await pb.collection('metas_mensais').create<MetaMensal>(payload)
    if (usuarioId) {
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId,
          entidade: 'metas_mensais',
          registro_id: res.id,
          campo: 'criacao',
          valor_anterior: '',
          valor_novo: JSON.stringify(res),
          justificativa: `Criação inicial de meta para ${competencia}`,
        })
      } catch (e) {
        console.warn('Erro ao registrar auditoria:', e)
      }
    }
  }

  return res
}

export interface RelatorioImportacaoLoja {
  lojaId: string
  lojaCodigo: string
  lojaNome: string
  abaNome: string
  totalMesesProcessados: number
  mesesInseridosOuAtualizados: number
  mesesIgnorados: { competencia: string; motivo: string }[]
}

export interface ResultadoImportacaoLote {
  sucesso: boolean
  totalGeralMeses: number
  lojasProcessadas: RelatorioImportacaoLoja[]
  errosGerais: string[]
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Função utilitária para executar operações com retry inteligente e backoff exponencial
 * para absorver erros 429 (Rate Limit / Too Many Requests) de forma transparente
 */
async function executarComRetry<T>(
  fn: () => Promise<T>,
  tentativasMax = 4,
  delayInicial = 1000,
): Promise<T> {
  let tentativa = 0
  let delay = delayInicial

  while (tentativa < tentativasMax) {
    try {
      return await fn()
    } catch (err: any) {
      tentativa++
      const status = err?.status || err?.response?.status || err?.statusCode
      const isRateLimit =
        status === 429 ||
        String(err?.message || '').includes('429') ||
        String(err?.message || '')
          .toLowerCase()
          .includes('too many requests')

      if (isRateLimit && tentativa < tentativasMax) {
        // Verificar header Retry-After se fornecido pela resposta HTTP
        let tempoEspera = delay
        const retryAfterHeader =
          err?.response?.headers?.get?.('retry-after') ||
          err?.headers?.['retry-after'] ||
          err?.response?.headers?.['retry-after']

        if (retryAfterHeader) {
          const parsedSec = parseInt(String(retryAfterHeader), 10)
          if (!isNaN(parsedSec) && parsedSec > 0) {
            tempoEspera = parsedSec * 1000
          }
        } else {
          // Backoff exponencial real (1s -> 2s -> 4s) com jitter aleatório
          const jitter = Math.floor(Math.random() * 300)
          tempoEspera = delay + jitter
          delay *= 2
        }

        console.warn(
          `[Metas Import] 429 Rate Limit detectado. Tentativa ${tentativa}/${tentativasMax}. Aguardando ${tempoEspera}ms antes de retentar...`,
        )
        await sleep(tempoEspera)
      } else {
        throw err
      }
    }
  }

  throw new Error('Número máximo de tentativas excedido')
}

/**
 * Arredonda números para eliminar imprecisões decimais de ponto flutuante antes da gravação
 * Ex.: 184999.99997 -> 185000, 26.250421145374453 -> 26.25
 */
export function arredondarParaGravacao(val: any, casas: number = 2): number {
  if (val === undefined || val === null || val === '') return 0
  const n = Number(val)
  if (isNaN(n)) return 0

  // Se muito próximo de um inteiro (< 0.0005)
  const arredInt = Math.round(n)
  if (Math.abs(n - arredInt) < 0.0005) {
    return arredInt
  }

  const fator = Math.pow(10, casas)
  return Math.round((n + Number.EPSILON) * fator) / fator
}

/**
 * Salvar registros de metas em lote de forma idempotente e consolidada.
 * PREFERENCIAL: Dispara endpoint server-side pb_hooks (/backend/v1/metas/importar-lote),
 * imune ao rate limit HTTP do cliente (429) e executando upsert internamente no SQLite.
 * FALLBACK: Se o endpoint falhar por rede/indisponibilidade, recorre à fila sequencial
 * com backoff exponencial real (1s -> 2s -> 4s) e respeito a Retry-After.
 */
export async function salvarMetasEmLote(
  itensPorLoja: {
    loja: { id: string; codigo: string; nome: string }
    abaNome: string
    linhas: Array<
      Partial<MetaMensal> & {
        ano: number
        mes: number
        competencia: string
        statusValido: boolean
        erros?: string[]
      }
    >
  }[],
  origemArquivo: string,
  usuarioId?: string,
  onProgresso?: (progresso: { lojaAtual: string; concluidos: number; total: number }) => void,
): Promise<ResultadoImportacaoLote> {
  // 1. TENTATIVA VIA ENDPOINT BACKEND (pb_hooks)
  try {
    if (onProgresso) {
      onProgresso({
        lojaAtual: 'Enviando pacote consolidado ao servidor...',
        concluidos: 0,
        total: itensPorLoja.reduce(
          (acc, g) => acc + g.linhas.filter((l) => l.statusValido).length,
          0,
        ),
      })
    }

    const payloadBackend = {
      itensPorLoja: itensPorLoja.map((grupo) => ({
        loja: grupo.loja,
        abaNome: grupo.abaNome,
        linhas: grupo.linhas.map((l) => ({
          ano: l.ano,
          mes: l.mes,
          competencia: l.competencia,
          statusValido: l.statusValido,
          erros: l.erros,
          meta_1: l.meta_1,
          meta_2: l.meta_2,
          meta_3: l.meta_3,
          meta_mec: l.meta_mec,
          meta_cacau: l.meta_cacau,
          meta_tickets: l.meta_tickets,
          meta_tm: l.meta_tm,
          meta_volume: l.meta_volume,
          meta_pm: l.meta_pm,
          meta_pa: l.meta_pa,
          realizado_faturamento: l.realizado_faturamento,
          realizado_tickets: l.realizado_tickets,
          realizado_tm: l.realizado_tm,
          realizado_desconto_valor: l.realizado_desconto_valor,
          realizado_desconto_percentual: l.realizado_desconto_percentual,
          realizado_volume: l.realizado_volume,
          realizado_pm: l.realizado_pm,
          realizado_pa: l.realizado_pa,
        })),
      })),
      origemArquivo,
      usuarioId,
    }

    const res = await pb.send<ResultadoImportacaoLote>('/backend/v1/metas/importar-lote', {
      method: 'POST',
      body: payloadBackend,
    })

    if (res && typeof res.totalGeralMeses === 'number') {
      if (onProgresso) {
        onProgresso({
          lojaAtual: 'Importação concluída pelo servidor',
          concluidos: res.totalGeralMeses,
          total: res.totalGeralMeses,
        })
      }
      return res
    }
  } catch (errBackend: any) {
    console.warn(
      '[Metas Import] Falha ao gravar via endpoint backend, iniciando fallback cliente sequencial:',
      errBackend,
    )
  }

  // 2. FALLBACK SEGURO DO CLIENTE (Fila estritamente sequencial com backoff real 1s -> 2s -> 4s)
  const relatorio: RelatorioImportacaoLoja[] = []
  let totalGeral = 0
  const errosGerais: string[] = []

  const totalLinhasGeral = itensPorLoja.reduce(
    (acc, g) => acc + g.linhas.filter((l) => l.statusValido).length,
    0,
  )
  let processadasCount = 0

  for (const grupo of itensPorLoja) {
    const { loja, abaNome, linhas } = grupo
    const itemRelatorio: RelatorioImportacaoLoja = {
      lojaId: loja.id,
      lojaCodigo: loja.codigo,
      lojaNome: loja.nome,
      abaNome,
      totalMesesProcessados: linhas.length,
      mesesInseridosOuAtualizados: 0,
      mesesIgnorados: [],
    }

    try {
      // 1. Carregar registros existentes com retry e throttle
      const registrosExistentes = await executarComRetry(
        async () => {
          return await pb.collection('metas_mensais').getFullList<MetaMensal>({
            filter: `loja_id = '${loja.id}'`,
          })
        },
        4,
        1000,
      )

      const mapExistentes = new Map<string, MetaMensal>()
      for (const reg of registrosExistentes) {
        mapExistentes.set(reg.competencia, reg)
      }

      await sleep(200)

      // Identificar os anos presentes no lote e competências que têm dados reais
      const anosNoLote = new Set<number>()
      const competenciasComDadosNaPlanilha = new Set<string>()

      const linhaPossuiDados = (lin: any) => {
        if (!lin || !lin.statusValido) return false
        const camposNumericos = [
          'meta_1',
          'meta_2',
          'meta_3',
          'meta_mec',
          'meta_cacau',
          'meta_tickets',
          'meta_tm',
          'meta_volume',
          'meta_pm',
          'meta_pa',
          'realizado_faturamento',
          'realizado_tickets',
          'realizado_tm',
          'realizado_desconto_valor',
          'realizado_desconto_percentual',
          'realizado_volume',
          'realizado_pm',
          'realizado_pa',
        ]
        for (const k of camposNumericos) {
          const v = arredondarParaGravacao(lin[k], 2)
          if (v !== 0) return true
        }
        return false
      }

      for (const lin of linhas) {
        if (lin.ano && lin.ano >= 2000 && lin.ano <= 2035) {
          anosNoLote.add(lin.ano)
          if (linhaPossuiDados(lin)) {
            const c = lin.competencia || `${lin.ano}-${String(lin.mes).padStart(2, '0')}`
            competenciasComDadosNaPlanilha.add(c)
          }
        }
      }

      // 2. Processar cada linha com dados sequencialmente
      for (const linha of linhas) {
        if (!linha.statusValido) {
          itemRelatorio.mesesIgnorados.push({
            competencia: linha.competencia || `Mês ${linha.mes}/${linha.ano}`,
            motivo:
              linha.erros && linha.erros.length > 0
                ? linha.erros.join(', ')
                : 'Linha com validação inválida',
          })
          continue
        }

        const comp = linha.competencia || `${linha.ano}-${String(linha.mes).padStart(2, '0')}`
        const temDados = linhaPossuiDados(linha)

        // Meses sem dados não são gravados aqui, serão limpos na etapa de expurgo abaixo
        if (!temDados) {
          continue
        }

        const payload: Record<string, any> = {
          loja_id: loja.id,
          ano: linha.ano,
          mes: linha.mes,
          competencia: comp,
          origem_dados: `importacao_${origemArquivo}`,
        }

        // Metas com arredondamento preciso
        payload.meta_1 = arredondarParaGravacao(linha.meta_1, 2)
        payload.meta_2 = arredondarParaGravacao(linha.meta_2, 2)
        payload.meta_3 = arredondarParaGravacao(linha.meta_3, 2)
        payload.meta_cacau = arredondarParaGravacao(linha.meta_cacau, 2)
        payload.meta_tickets = arredondarParaGravacao(linha.meta_tickets, 0)
        payload.meta_tm = arredondarParaGravacao(linha.meta_tm, 2)
        payload.meta_volume = arredondarParaGravacao(linha.meta_volume, 0)
        payload.meta_pm = arredondarParaGravacao(linha.meta_pm, 2)
        payload.meta_pa = arredondarParaGravacao(linha.meta_pa, 2)

        // Regra PE = 95% da Meta 1 em Under Down (L03) e Havaianas (L04, L09, L10)
        const codLojaUpper = (loja.codigo || '').toUpperCase()
        const ehLojaPE95 = ['L03', 'L3', 'L04', 'L4', 'L09', 'L9', 'L10'].some((c) =>
          codLojaUpper.includes(c),
        )
        if (ehLojaPE95) {
          payload.meta_mec =
            payload.meta_1 > 0 ? arredondarParaGravacao(payload.meta_1 * 0.95, 2) : 0
        } else {
          payload.meta_mec = arredondarParaGravacao(linha.meta_mec, 2)
        }

        // Realizados com arredondamento preciso
        payload.realizado_faturamento = arredondarParaGravacao(linha.realizado_faturamento, 2)
        payload.realizado_tickets = arredondarParaGravacao(linha.realizado_tickets, 0)
        payload.realizado_desconto_valor = arredondarParaGravacao(linha.realizado_desconto_valor, 2)
        payload.realizado_desconto_percentual = arredondarParaGravacao(
          linha.realizado_desconto_percentual,
          2,
        )
        payload.realizado_volume = arredondarParaGravacao(linha.realizado_volume, 0)

        // Parâmetros derivados automáticos em Havaianas e Under Down
        if (ehLojaPE95) {
          payload.realizado_tm =
            payload.realizado_tickets > 0 && payload.realizado_faturamento > 0
              ? arredondarParaGravacao(payload.realizado_faturamento / payload.realizado_tickets, 2)
              : 0
          payload.realizado_pm =
            payload.realizado_volume > 0 && payload.realizado_faturamento > 0
              ? arredondarParaGravacao(payload.realizado_faturamento / payload.realizado_volume, 2)
              : 0
          payload.realizado_pa =
            payload.realizado_tickets > 0 && payload.realizado_volume > 0
              ? arredondarParaGravacao(payload.realizado_volume / payload.realizado_tickets, 2)
              : 0
        } else {
          payload.realizado_tm = arredondarParaGravacao(linha.realizado_tm, 2)
          payload.realizado_pm = arredondarParaGravacao(linha.realizado_pm, 2)
          payload.realizado_pa = arredondarParaGravacao(linha.realizado_pa, 2)
        }

        const existente = mapExistentes.get(comp)

        // Gravação idempotente com backoff real
        await executarComRetry(
          async () => {
            if (existente?.id) {
              const atualizado = await pb
                .collection('metas_mensais')
                .update<MetaMensal>(existente.id, payload)
              mapExistentes.set(comp, atualizado)
            } else {
              const novo = await pb.collection('metas_mensais').create<MetaMensal>(payload)
              mapExistentes.set(comp, novo)
            }
          },
          4,
          1000,
        )

        itemRelatorio.mesesInseridosOuAtualizados++
        totalGeral++
        processadasCount++

        if (onProgresso) {
          onProgresso({
            lojaAtual: `${loja.codigo} (${abaNome})`,
            concluidos: processadasCount,
            total: totalLinhasGeral,
          })
        }

        // Espaçamento seguro
        await sleep(150)
      }

      // 3. LIMPEZA / ZERAMENTO DOS MESES SEM DADOS DO BLOCO IMPORTADO
      // Para cada ano no lote importado, verifica os 12 meses
      for (const ano of Array.from(anosNoLote)) {
        for (let m = 1; m <= 12; m++) {
          const comp = `${ano}-${String(m).padStart(2, '0')}`
          if (competenciasComDadosNaPlanilha.has(comp)) {
            continue
          }

          const recExistente = mapExistentes.get(comp)
          if (!recExistente) {
            continue
          }

          // Verificar se é edição manual legítima
          const isOrigemManual = recExistente.origem_dados === 'manual'
          let ehEdicaoManualLegitima = false
          if (isOrigemManual) {
            const compAnoAnt = `${ano - 1}-${String(m).padStart(2, '0')}`
            const recAnoAnt = mapExistentes.get(compAnoAnt)
            if (recAnoAnt) {
              const m1Ant = recAnoAnt.meta_1 || 0
              const m2Ant = recAnoAnt.meta_2 || 0
              const m1Cur = recExistente.meta_1 || 0
              const m2Cur = recExistente.meta_2 || 0
              const ehCloneFantasma = m1Cur > 0 && m1Cur === m1Ant && m2Cur === m2Ant
              if (!ehCloneFantasma) {
                ehEdicaoManualLegitima = true
              }
            } else {
              ehEdicaoManualLegitima = true
            }
          }

          if (ehEdicaoManualLegitima) {
            continue
          }

          // Deletar ou zerar registro sem dados
          await executarComRetry(
            async () => {
              try {
                await pb.collection('metas_mensais').delete(recExistente.id)
                mapExistentes.delete(comp)
              } catch (_) {
                await pb.collection('metas_mensais').update(recExistente.id, {
                  meta_1: 0,
                  meta_2: 0,
                  meta_3: 0,
                  meta_mec: 0,
                  meta_cacau: 0,
                  meta_tickets: 0,
                  meta_tm: 0,
                  meta_volume: 0,
                  meta_pm: 0,
                  meta_pa: 0,
                  realizado_faturamento: 0,
                  realizado_tickets: 0,
                  realizado_tm: 0,
                  realizado_desconto_valor: 0,
                  realizado_desconto_percentual: 0,
                  realizado_volume: 0,
                  realizado_pm: 0,
                  realizado_pa: 0,
                  origem_dados: `importacao_${origemArquivo}_limpo`,
                })
              }
            },
            4,
            1000,
          )

          await sleep(150)
        }
      }
      // Registrar auditoria consolidada para a loja
      if (usuarioId && itemRelatorio.mesesInseridosOuAtualizados > 0) {
        try {
          await executarComRetry(
            async () => {
              return await pb.collection('auditoria').create({
                usuario_id: usuarioId,
                entidade: 'metas_mensais',
                registro_id: loja.id,
                campo: 'importacao_lote',
                valor_anterior: '',
                valor_novo: `${itemRelatorio.mesesInseridosOuAtualizados} meses importados via planilha ${origemArquivo} (Aba: ${abaNome})`,
                justificativa: `Importação em lote de metas para loja ${loja.codigo}`,
              })
            },
            3,
            1000,
          )
        } catch (e) {
          console.warn('Erro ao gravar auditoria:', e)
        }
      }
    } catch (err: any) {
      errosGerais.push(
        `Erro na loja ${loja.codigo} (${abaNome}): ${err.message || 'Erro desconhecido'}`,
      )
    }

    relatorio.push(itemRelatorio)
  }

  return {
    sucesso: errosGerais.length === 0,
    totalGeralMeses: totalGeral,
    lojasProcessadas: relatorio,
    errosGerais,
  }
}

/**
 * Listar distribuição diária de uma competência
 */
export async function listarDistribuicaoDiaria(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
): Promise<MetaDistribuicaoDiaria[]> {
  try {
    const lista = await pb
      .collection('metas_distribuicao_diaria')
      .getFullList<MetaDistribuicaoDiaria>({
        filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
        sort: 'data',
      })

    // Complementar com os dados mais recentes de fechamento (auditado vs bruto)
    try {
      const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
        filter: `loja_id = '${lojaId}' && data >= '${competencia}-01 00:00:00.000Z' && data <= '${competencia}-31 23:59:59.999Z'`,
      })
      const fechamentosMap = new Map<string, Fechamento>()
      for (const f of fechamentos) {
        if (f.data) {
          fechamentosMap.set(f.data.substring(0, 10), f)
        }
      }

      return lista.map((item) => {
        const dataStr = item.data ? item.data.substring(0, 10) : ''
        const f = fechamentosMap.get(dataStr)
        if (f) {
          const ehAuditado = !!(f.auditado && (f.valor_final_auditado || 0) > 0)
          const valorDia = ehAuditado ? f.valor_final_auditado! : f.total_dia || 0
          return {
            ...item,
            realizado_faturamento_dia: valorDia,
            origem_realizado: ehAuditado ? 'auditado' : 'bruto',
            auditado: ehAuditado,
          }
        }
        return item
      })
    } catch {
      return lista
    }
  } catch (err) {
    console.warn('Erro ao listar distribuição diária:', err)
    return []
  }
}

export const PESOS_DIAS_SEMANA_DEFAULT_UNIFORME: Record<number, number> = {
  0: 1, // Domingo
  1: 1, // Segunda
  2: 1, // Terça
  3: 1, // Quarta
  4: 1, // Quinta
  5: 1, // Sexta
  6: 1, // Sábado
}

export const CHAVE_CONFIG_PESOS_DIAS_SEMANA = 'pesos_dias_semana'

/**
 * Obter a configuração customizada de pesos por dia da semana da loja.
 * Caso não haja configuração persistida em configuracoes_loja, retorna o padrão uniforme (peso 1 para cada dia).
 */
export async function obterPesosDiasSemanaLoja(lojaId: string): Promise<Record<number, number>> {
  try {
    const list = await pb.collection('configuracoes_loja').getFullList({
      filter: `loja_id = '${lojaId}' && chave = '${CHAVE_CONFIG_PESOS_DIAS_SEMANA}'`,
    })
    if (list.length > 0 && list[0].valor) {
      const parsed = JSON.parse(list[0].valor)
      const res: Record<number, number> = {}
      for (let d = 0; d <= 6; d++) {
        const val = typeof parsed[d] === 'number' ? parsed[d] : Number(parsed[d])
        res[d] = isNaN(val) || val < 0 ? PESOS_DIAS_SEMANA_DEFAULT_UNIFORME[d] : val
      }
      return res
    }
  } catch (err) {
    console.warn('Aviso ao consultar pesos dos dias da semana em configuracoes_loja:', err)
  }
  return { ...PESOS_DIAS_SEMANA_DEFAULT_UNIFORME }
}

/**
 * Salvar a configuração de pesos por dia da semana para uma loja específica.
 */
export async function salvarPesosDiasSemanaLoja(
  lojaId: string,
  pesos: Record<number, number>,
): Promise<void> {
  const jsonStr = JSON.stringify(pesos)
  const list = await pb.collection('configuracoes_loja').getFullList({
    filter: `loja_id = '${lojaId}' && chave = '${CHAVE_CONFIG_PESOS_DIAS_SEMANA}'`,
  })

  if (list.length > 0) {
    await pb.collection('configuracoes_loja').update(list[0].id, {
      valor: jsonStr,
      descricao:
        'Pesos relativos por dia da semana para rateio diário de metas (0: Dom, ..., 6: Sáb)',
    })
  } else {
    await pb.collection('configuracoes_loja').create({
      loja_id: lojaId,
      chave: CHAVE_CONFIG_PESOS_DIAS_SEMANA,
      valor: jsonStr,
      descricao:
        'Pesos relativos por dia da semana para rateio diário de metas (0: Dom, ..., 6: Sáb)',
    })
  }
}

/**
 * Calcular pesos dos dias da semana da loja:
 * 1. Prioridade máxima: pesos definidos na configuração da loja (configuracoes_loja).
 *    Valores padrão: distribuição uniforme (1.0 para cada dia operante).
 * 2. Normaliza os pesos relativos informados pelo usuário para que a soma dos dias operantes gere a proporção exata.
 */
export async function calcularPesosDiasSemana(
  lojaId: string,
  competenciaAlvo?: string,
): Promise<Record<number, number>> {
  // L11 (sem referência 2025, inaugurada jun/26): SEM fallback de outra loja —
  // pesos pela MÉDIA do realizado PRÓPRIO dos últimos 3 meses com realizado.
  if (competenciaAlvo && ehLojaSemReferencia2025(lojaId)) {
    const mediaPropria = await calcularPesosDiasSemanaMediaPropriaL11(competenciaAlvo)
    if (mediaPropria.temBase) return mediaPropria.pesos
    console.warn(
      'L11 sem realizado próprio nos 3 meses anteriores; usando pesos configurados/padrão.',
    )
  }
  const pesosConfig = await obterPesosDiasSemanaLoja(lojaId)
  return pesosConfig
}

const NOMES_DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

/**
 * Gerar ou recalcular a distribuição diária de um mês
 */
export async function gerarDistribuicaoDiaria(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
  metaFaturamentoMensal: number,
  metaMecMensal?: number,
  metaCacauMensal?: number,
  metaTmMensal?: number,
  metaTicketsMensal?: number,
  opcoesPerfil?: {
    metaPeMensal?: number
    meta1Mensal?: number
    meta2Mensal?: number
    meta3Mensal?: number
  },
): Promise<MetaDistribuicaoDiaria[]> {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const totalDiasMes = new Date(ano, mes, 0).getDate()

  const pesosSemana = await calcularPesosDiasSemana(lojaId, competencia)

  // Pesos diários específicos propostos com base no realizado de 2025 (alinhamento
  // posicional). Só valem para a competência gravada; caso contrário, comportamento atual.
  //
  // FALHA EXPLÍCITA (regra permanente): a geração dos pesos com base 2025 é
  // OBRIGATÓRIA quando a loja tem base 2025 diária própria. Se falhar (rede,
  // gravação, leitura), NÃO cair no fallback chapado por dia da semana em
  // silêncio — abortar com erro claro, que vira toast nas telas de geração.
  // Exceção legítima: L11 (média do realizado próprio dos últimos 3 meses,
  // migração 0242) e lojas sem base 2025 → aí sim o fallback de dia da semana
  // continua sendo o comportamento correto.
  let pesosDiariosEspecificos: Record<string, number> | null = null
  try {
    // Geração AUTOMÁTICA: loja sem o registro 'pesos_diarios_2025' mas com base
    // 2025 diária própria (L05/L07/L08 e demais) recebe os pesos calculados e
    // GRAVADOS na hora (mesmo resultado da proposta manual / migração 0256).
    // Lojas que já têm o registro (L11 e demais) não mudam.
    const pesosAuto = await garantirPesosDiarios2025(lojaId, competencia)
    if (pesosAuto && pesosAuto.motivo === 'gerado') {
      console.log(
        `Pesos diários 2025 gerados automaticamente para a loja ${lojaId} (${competencia}).`,
      )
    }
    const pesosDiarios = await obterPesosDiarios2025(lojaId, competencia)
    if (pesosDiarios && pesosDiarios.competencia === competencia) {
      pesosDiariosEspecificos = pesosDiarios.pesos
    }
    if (
      pesosDiarios &&
      pesosDiarios.competencia !== competencia &&
      pesosDiariosEspecificos === null
    ) {
      // Registro existe, mas aponta para OUTRA competência: não usar pesos de
      // outro mês como se fossem desta — seguir sem pesos específicos.
      console.warn(
        `pesos_diarios_2025 da loja ${lojaId} é da competência ${pesosDiarios.competencia}, não ${competencia}.`,
      )
    }
  } catch (err) {
    console.error('Falha ao obter/gerar pesos diários 2025:', err)
    throw new Error(
      `Não foi possível gerar os pesos com base 2025 — motivo: ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
  }

  // Carregar dados da loja para identificar se é Rua ou Shopping
  let tipoLocal: 'rua' | 'shopping' = 'shopping'
  let lojaObj: any = null
  try {
    lojaObj = await pb.collection('lojas').getOne<Loja>(lojaId)
    if (lojaObj.local_tipo === 'Loja de Rua') tipoLocal = 'rua'
    else if (lojaObj.local_tipo === 'Loja de Shopping') tipoLocal = 'shopping'
    else {
      const cod = (lojaObj.codigo || '').toUpperCase()
      const nome = (lojaObj.nome || '').toUpperCase()
      const ehShopping =
        ['L01', 'L1', 'L03', 'L3', 'L04', 'L4', 'L05', 'L5', 'L06', 'L6', 'L10'].some(
          (c) =>
            cod === c ||
            cod.startsWith(`${c} `) ||
            cod.startsWith(`${c}-`) ||
            cod.includes(` ${c} `),
        ) ||
        nome.includes('SHOPPING') ||
        nome.includes('PATIO') ||
        nome.includes('PÁTIO')
      if (ehShopping) {
        tipoLocal = 'shopping'
      } else {
        const ehRua =
          ['L02', 'L2', 'L07', 'L7', 'L08', 'L8', 'L09', 'L9', 'L11'].some(
            (c) => cod.startsWith(c) || cod.includes(c),
          ) ||
          nome.includes('RUA') ||
          nome.includes('CENTRO')
        if (ehRua) {
          tipoLocal = 'rua'
        }
      }
    }
  } catch (err) {
    console.warn('Não foi possível carregar detalhes da loja para distribuição:', err)
  }

  // Buscar campanhas cadastradas para a loja nesta competência/ano.
  // Cada registro carrega o tipo: 'abertura' (loja abre excepcionalmente,
  // comportamento antigo) ou 'fechamento' (loja NÃO abre neste dia — dia
  // fechado para QUALQUER loja, Rua ou Shopping).
  let campanhasLoja: { data: string; nome: string; tipo: 'abertura' | 'fechamento' }[] = []
  try {
    const camps = await pb.collection('ponto_campanhas').getFullList({
      filter: `loja_id = '${lojaId}' && ano = ${ano}`,
    })
    campanhasLoja = camps.map((c: any) => ({
      data: (c.data || '').substring(0, 10),
      nome: c.nome_campanha || 'Campanha',
      tipo: c.tipo === 'fechamento' ? 'fechamento' : 'abertura',
    }))
  } catch (err) {
    console.warn('Erro ao consultar ponto_campanhas para distribuição:', err)
  }

  // Buscar horários cadastrados da loja em ponto_loja_horarios
  let horariosLojaPonto: any = null
  try {
    const listH = await pb.collection('ponto_loja_horarios').getFullList({
      filter: `loja_id = '${lojaId}'`,
    })
    if (listH.length > 0) horariosLojaPonto = listH[0]
  } catch (err) {
    console.warn('Erro ao consultar ponto_loja_horarios em gerarDistribuicaoDiaria:', err)
  }

  // Carregar dados diários de 2025 quando houver pesosDiariosEspecificos para obter realizado_tickets_dia de 2025
  let tickets2025PorDataEquiv = new Map<string, number>()
  let fatorCrescimento2025 = 1
  if (pesosDiariosEspecificos) {
    try {
      const competencia2025 = `2025-${String(mes).padStart(2, '0')}`
      const dias2025Raw = await pb.collection('metas_distribuicao_diaria').getFullList<{
        data: string
        realizado_tickets_dia?: number
      }>({
        filter: `loja_id = '${lojaId}' && competencia = '${competencia2025}'`,
        sort: 'data',
      })
      for (const r of dias2025Raw) {
        const dStr = (r.data || '').substring(0, 10)
        const tks = Number(r.realizado_tickets_dia) || 0
        const atual = tickets2025PorDataEquiv.get(dStr)
        if (atual === undefined || tks > atual) {
          tickets2025PorDataEquiv.set(dStr, tks)
        }
      }

      // Equivalente 2025 pela REGRA DEFINITIVA (módulo compartilhado):
      // mesmo DIA DA SEMANA → ancoragem em feriado fixo (15/12-10/01) →
      // deslize de 1-2 dias. NUNCA posicional por ocorrência: 06/12/2026
      // (domingo) herda 07/12/2025, não 06/12/2025 (sábado).

      // Soma dos pesos específicos para calcular o fator
      const somaPesos2025 = Object.values(pesosDiariosEspecificos).reduce(
        (s, v) => s + (Number(v) || 0),
        0,
      )
      if (somaPesos2025 > 0 && metaFaturamentoMensal > 0) {
        fatorCrescimento2025 = metaFaturamentoMensal / somaPesos2025
      }

      // Preencher mapa dataAtual -> tickets2025 via equivalente da regra definitiva
      const mapEquiv = new Map<string, number>()
      for (let dia = 1; dia <= totalDiasMes; dia++) {
        const dtAtual = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
        const par = encontrarDataEquivalente2025(ano, mes, dia)
        if (par) {
          const dtEquiv2025 = `2025-${String(par.mes25).padStart(2, '0')}-${String(par.dia25).padStart(2, '0')}`
          mapEquiv.set(dtAtual, tickets2025PorDataEquiv.get(dtEquiv2025) || 0)
        }
      }
      tickets2025PorDataEquiv = mapEquiv
    } catch (err) {
      console.warn('Erro ao mapear tickets de 2025 para distribuição diária:', err)
    }
  }

  // 1. Montar os dias do mês e somar o peso total do mês respeitando regras de abertura
  interface DiaInfo {
    dia: number
    dataStr: string
    diaSemanaNum: number
    diaSemanaNome: string
    pesoBruto: number
    aberto: boolean
    motivoFechado?: string
    tickets2025Equiv?: number
  }

  const dias: DiaInfo[] = []
  let somaPesosMes = 0

  for (let dia = 1; dia <= totalDiasMes; dia++) {
    const dt = new Date(ano, mes - 1, dia, 12)
    const diaSemanaNum = dt.getDay()
    const diaSemanaNome = NOMES_DIAS_SEMANA[diaSemanaNum]
    const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

    const feriado = obterFeriado(dataStr)
    const campanhaDoDia = campanhasLoja.find((c) => c.data === dataStr)
    const temCampanha = Boolean(campanhaDoDia)

    let aberto = true
    let motivoFechado: string | undefined

    const ehDomingo = diaSemanaNum === 0
    const ehFeriado = Boolean(feriado)
    const ehDomOuFer = ehDomingo || ehFeriado

    // EXCEÇÃO POR DATA — tipo 'fechamento': a loja NÃO abre neste dia,
    // independentemente de ser Rua ou Shopping. Pesa 0 e zera todas as metas do dia.
    if (campanhaDoDia?.tipo === 'fechamento') {
      aberto = false
      motivoFechado = `Fechamento excepcional: ${campanhaDoDia.nome}`
    } else if (tipoLocal === 'rua') {
      // LOJAS DE RUA — REGRA DEFINITIVA: o dia equivalente de 2025 MANDA na
      // abertura. A proposta de pesos 2025 (metasPesos2025) já reabriu o dia
      // quando o equivalente de 2025 teve realizado>0 ou meta>0 (peso>0 no
      // mapa); nesses casos a loja de Rua ABRE mesmo em domingo/feriado.
      // Quando a proposta cobre o dia mas zera o peso (equivalente de 2025
      // sem movimento), o dia fica fechado como 'Dia sem movimento/fechado'
      // — mesmo texto da migração 0339, gerador e migração não divergem.
      const pesoPropostoAbre = Number(pesosDiariosEspecificos?.[dataStr] ?? 0) > 0
      if (ehDomOuFer && !temCampanha && !pesoPropostoAbre) {
        aberto = false
        const propostaCobreDia =
          pesosDiariosEspecificos !== undefined && dataStr in pesosDiariosEspecificos
        motivoFechado = propostaCobreDia
          ? 'Dia sem movimento/fechado'
          : ehDomingo
            ? 'Domingo (Loja de Rua fechada)'
            : `Feriado: ${feriado || 'Feriado'}`
      }
    } else {
      // LOJAS DE SHOPPING: REGRA DEFINITIVA — abrem em TODO feriado e domingo.
      // Só fecham em 25/12 (Natal) e 01/01 (Ano Novo); em qualquer outro feriado
      // mantêm peso e metas normalmente. Fechamento em outra data só com campanha
      // tipo 'fechamento' cadastrada explicitamente para a loja (tratado acima).
      if (ehDomOuFer) {
        const ehFechamentoFixo = feriado === 'Natal' || feriado === 'Ano Novo'
        if (ehFechamentoFixo) {
          aberto = false
          motivoFechado = `Feriado: ${feriado} (shopping fechado)`
        }
      }
    }

    // Aplicação do peso no rateio:
    // 1. Prioridade: peso diário específico proposto com base em 2025 (pesos_diarios_2025).
    // 2. Sem peso específico: peso configurado do dia da semana (comportamento atual).
    // Dias fechados continuam tendo peso zero (regra existente mantida).
    let pesoBruto = 0
    if (aberto) {
      const pesoEspecifico = pesosDiariosEspecificos?.[dataStr]
      if (pesoEspecifico !== undefined && pesoEspecifico !== null) {
        pesoBruto = Math.max(0, Number(pesoEspecifico) || 0)
      } else {
        const pesoBaseConfig =
          typeof pesosSemana[diaSemanaNum] === 'number' ? pesosSemana[diaSemanaNum] : 1
        pesoBruto = Math.max(0, pesoBaseConfig)
      }
    }
    somaPesosMes += pesoBruto

    dias.push({
      dia,
      dataStr,
      diaSemanaNum,
      diaSemanaNome,
      pesoBruto,
      aberto,
      motivoFechado,
      tickets2025Equiv: tickets2025PorDataEquiv.get(dataStr) || 0,
    })
  }

  // 2. Buscar fechamentos reais já existentes no mês para preencher realizado diário
  const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
    filter: `loja_id = '${lojaId}' && data >= '${competencia}-01' && data <= '${competencia}-${String(totalDiasMes).padStart(2, '0')}'`,
  })

  const fechamentosPorData = new Map<string, Fechamento>()
  for (const f of fechamentos) {
    if (f.data) {
      fechamentosPorData.set(f.data.substring(0, 10), f)
    }
  }

  // 3. Buscar distribuição já existente para preservar ajustes manuais caso existam
  const existentes = await listarDistribuicaoDiaria(lojaId, competencia)
  const existentesMap = new Map<string, MetaDistribuicaoDiaria>()
  for (const e of existentes) {
    if (e.data) {
      existentesMap.set(e.data.substring(0, 10), e)
    }
  }

  // 4. Ajuste de arredondamento: a meta do ÚLTIMO DIA COM VENDA fecha o somatório
  //    exatamente na meta mensal (diferença de centavos dos arredondamentos).
  const ultimoDiaComVenda = [...dias].reverse().find((d) => d.aberto && d.pesoBruto > 0)

  const resultados: MetaDistribuicaoDiaria[] = []

  for (const d of dias) {
    const proporcao = somaPesosMes > 0 && d.aberto ? d.pesoBruto / somaPesosMes : 0
    const metaFatDia = d.aberto ? Math.round(metaFaturamentoMensal * proporcao * 100) / 100 : 0
    const metaMecDia = metaMecMensal ? Math.round(metaMecMensal * proporcao * 100) / 100 : 0
    // Regra permanente: Metas MeC e Cacau são INDEPENDENTES e individuais por loja.
    // meta_cacau_dia = rateio da meta CACAU mensal pelo peso_dia, nunca cópia da MeC.
    const metaCacauDia =
      metaCacauMensal && somaPesosMes > 0
        ? Math.round((metaCacauMensal / somaPesosMes) * d.pesoBruto * 100) / 100
        : 0
    const metaPeDia = opcoesPerfil?.metaPeMensal
      ? Math.round(opcoesPerfil.metaPeMensal * proporcao * 100) / 100
      : 0
    const meta1Dia = opcoesPerfil?.meta1Mensal
      ? Math.round(opcoesPerfil.meta1Mensal * proporcao * 100) / 100
      : metaFatDia || 0
    const meta2Dia = opcoesPerfil?.meta2Mensal
      ? Math.round(opcoesPerfil.meta2Mensal * proporcao * 100) / 100
      : 0
    const meta3Dia = opcoesPerfil?.meta3Mensal
      ? Math.round(opcoesPerfil.meta3Mensal * proporcao * 100) / 100
      : 0
    // Cálculo de Tickets e TM diários:
    // Se existir peso específico do dia (proposto por 2025):
    // - meta_tickets_dia = realizado_tickets_dia 2025 do dia equivalente × FATOR (arredondado para inteiro)
    // - Se não tiver realizado_tickets_dia preenchido em 2025: ratear meta_ticketsMensal pelo MESMO peso
    // - meta_tm_dia = meta_faturamento_dia ÷ meta_tickets_dia (tickets zero -> TM zero)
    // Cálculo de Tickets e TM diários:
    // NUNCA usar meta_tm da competência futura como fallback/divisor.
    // TM diário é derivado do histórico do ano anterior enriquecido pelo índice,
    // ou se houver proposta específica de tickets de 2025.
    let metaTicketsDia = 0
    let metaTmDia = 0

    if (pesosDiariosEspecificos) {
      if (!d.aberto || d.pesoBruto <= 0) {
        metaTicketsDia = 0
        metaTmDia = 0
      } else {
        const tks2025 = d.tickets2025Equiv || 0
        if (tks2025 > 0) {
          metaTicketsDia = Math.round(tks2025 * fatorCrescimento2025)
        } else if (metaTicketsMensal && metaTicketsMensal > 0) {
          metaTicketsDia = Math.round(metaTicketsMensal * proporcao)
        }
        metaTmDia = metaTicketsDia > 0 ? Math.round((metaFatDia / metaTicketsDia) * 100) / 100 : 0
      }
    } else {
      // Sem peso específico: se metaTicketsMensal estiver definida, ratear por proporção.
      // NUNCA usar metaTmMensal da competência futura para dividir metaFatDia.
      if (metaTicketsMensal && metaTicketsMensal > 0) {
        metaTicketsDia = Math.round(metaTicketsMensal * proporcao)
        metaTmDia = metaTicketsDia > 0 ? Math.round((metaFatDia / metaTicketsDia) * 100) / 100 : 0
      } else {
        metaTicketsDia = 0
        metaTmDia = 0
      }
    }

    // Ajuste de arredondamento no último dia com venda: o somatório de cada meta
    // fecha exatamente na meta mensal (diferença de centavos dos arredondamentos).
    // SALVAGUARDA ANTI-NEGATIVO: o resíduo é um ajuste de CENTAVOS (meta mensal −
    // soma dos demais dias). Se der negativo (soma dos dias maior que a mensal)
    // ou descolado do rateio do próprio dia, a base está com erro — o erro NÃO é
    // propagado: descarta o ajuste e mantém o rateio pelo peso do dia.
    // Inclui meta_pe_dia (coluna PE das lojas Havaianas/Under Down): sem a
    // salvaguarda, o resíduo de PE pode sair negativo como ocorreu na L09.
    const residuoValido = (residuo: number, mensal: number) =>
      residuo >= -0.05 && residuo <= Math.max(2, (Number(mensal) || 0) * 0.02)
    const residuoValidoPe = (residuo: number, mensal: number) =>
      mensal > 0 ? residuoValido(residuo, mensal) : false
    let ajusteArredondamento = 0
    let ajusteTickets = 0
    let ajusteMec = 0
    let ajusteCacau = 0
    let ajustePe = 0
    let ajuste1 = 0
    let ajuste2 = 0
    let ajuste3 = 0
    if (ultimoDiaComVenda && d.dia === ultimoDiaComVenda.dia) {
      const jaDistribuidoFat = resultados.reduce(
        (s, r) => s + (Number(r.meta_faturamento_dia) || 0),
        0,
      )
      const ajusteFatCand =
        Math.round(((metaFaturamentoMensal || 0) - (jaDistribuidoFat + metaFatDia)) * 100) / 100
      if (residuoValido(ajusteFatCand, metaFaturamentoMensal || 0)) {
        ajusteArredondamento = ajusteFatCand
      }

      if (metaMecMensal && metaMecMensal > 0) {
        const jaDistribuidoMec = resultados.reduce((s, r) => s + (Number(r.meta_mec_dia) || 0), 0)
        const cand = Math.round((metaMecMensal - (jaDistribuidoMec + metaMecDia)) * 100) / 100
        if (residuoValido(cand, metaMecMensal)) ajusteMec = cand
      }
      if (metaCacauMensal && metaCacauMensal > 0) {
        const jaDistribuidoCacau = resultados.reduce(
          (s, r) => s + (Number(r.meta_cacau_dia) || 0),
          0,
        )
        const cand = Math.round((metaCacauMensal - (jaDistribuidoCacau + metaCacauDia)) * 100) / 100
        if (residuoValido(cand, metaCacauMensal)) ajusteCacau = cand
      }

      if (metaTicketsMensal && metaTicketsMensal > 0) {
        const jaDistribuidoTickets = resultados.reduce(
          (s, r) => s + (Number(r.meta_tickets_dia) || 0),
          0,
        )
        const cand = metaTicketsMensal - (jaDistribuidoTickets + metaTicketsDia)
        if (residuoValido(cand, metaTicketsMensal)) ajusteTickets = cand
      }

      if (opcoesPerfil?.metaPeMensal && opcoesPerfil.metaPeMensal > 0) {
        const jaDistribuidoPe = resultados.reduce((s, r) => s + (Number(r.meta_pe_dia) || 0), 0)
        const cand =
          Math.round((opcoesPerfil.metaPeMensal - (jaDistribuidoPe + metaPeDia)) * 100) / 100
        if (residuoValidoPe(cand, opcoesPerfil.metaPeMensal)) ajustePe = cand
      }
      if (opcoesPerfil?.meta1Mensal && opcoesPerfil.meta1Mensal > 0) {
        const jaDistribuido1 = resultados.reduce((s, r) => s + (Number(r.meta_1_dia) || 0), 0)
        const cand =
          Math.round((opcoesPerfil.meta1Mensal - (jaDistribuido1 + meta1Dia)) * 100) / 100
        if (residuoValido(cand, opcoesPerfil.meta1Mensal)) ajuste1 = cand
      }
      if (opcoesPerfil?.meta2Mensal && opcoesPerfil.meta2Mensal > 0) {
        const jaDistribuido2 = resultados.reduce((s, r) => s + (Number(r.meta_2_dia) || 0), 0)
        const cand =
          Math.round((opcoesPerfil.meta2Mensal - (jaDistribuido2 + meta2Dia)) * 100) / 100
        if (residuoValido(cand, opcoesPerfil.meta2Mensal)) ajuste2 = cand
      }
      if (opcoesPerfil?.meta3Mensal && opcoesPerfil.meta3Mensal > 0) {
        const jaDistribuido3 = resultados.reduce((s, r) => s + (Number(r.meta_3_dia) || 0), 0)
        const cand =
          Math.round((opcoesPerfil.meta3Mensal - (jaDistribuido3 + meta3Dia)) * 100) / 100
        if (residuoValido(cand, opcoesPerfil.meta3Mensal)) ajuste3 = cand
      }
    }

    // FECHAMENTO EXCEPCIONAL: dia fechado por exceção grava TODAS as metas do dia
    // em zero (peso 0, sem rateio) com a observação da campanha.
    if (!d.aberto && d.motivoFechado?.startsWith('Fechamento excepcional:')) {
      const jaExisteZerado = existentesMap.get(d.dataStr)
      const payloadZerado: Partial<MetaDistribuicaoDiaria> = {
        loja_id: lojaId,
        data: `${d.dataStr} 00:00:00.000Z`,
        competencia,
        dia_mes: d.dia,
        dia_semana: d.diaSemanaNome,
        peso_dia: 0,
        meta_faturamento_dia: 0,
        meta_mec_dia: 0,
        meta_cacau_dia: 0,
        meta_pe_dia: 0,
        meta_1_dia: 0,
        meta_2_dia: 0,
        meta_3_dia: 0,
        meta_tm_dia: 0,
        meta_tickets_dia: 0,
        observacao: d.motivoFechado,
      }
      if (jaExisteZerado?.origem_realizado === 'manual') {
        payloadZerado.realizado_faturamento_dia = jaExisteZerado.realizado_faturamento_dia
        payloadZerado.realizado_tickets_dia = jaExisteZerado.realizado_tickets_dia
        payloadZerado.realizado_tm_dia = jaExisteZerado.realizado_tm_dia
        payloadZerado.origem_realizado = 'manual'
      }
      if (jaExisteZerado?.id) {
        const atualizado = await pb
          .collection('metas_distribuicao_diaria')
          .update<MetaDistribuicaoDiaria>(jaExisteZerado.id, payloadZerado)
        resultados.push(atualizado)
      } else {
        const criado = await pb
          .collection('metas_distribuicao_diaria')
          .create<MetaDistribuicaoDiaria>(payloadZerado)
        resultados.push(criado)
      }
      continue
    }

    const fReal = fechamentosPorData.get(d.dataStr)
    const jaExiste = existentesMap.get(d.dataStr)

    const payload: Partial<MetaDistribuicaoDiaria> = {
      loja_id: lojaId,
      data: `${d.dataStr} 00:00:00.000Z`,
      competencia,
      dia_mes: d.dia,
      dia_semana: d.diaSemanaNome,
      peso_dia: Math.round(proporcao * 10000) / 100, // em %
      meta_faturamento_dia: metaFatDia,
      meta_mec_dia: metaMecDia,
      meta_cacau_dia: metaCacauDia,
      meta_pe_dia: metaPeDia,
      meta_1_dia: meta1Dia,
      meta_2_dia: meta2Dia,
      meta_3_dia: meta3Dia,
      meta_tm_dia: metaTmDia,
      meta_tickets_dia: metaTicketsDia,
      observacao: d.motivoFechado || jaExiste?.observacao,
    }

    if (d.dia === ultimoDiaComVenda?.dia) {
      if (ajusteArredondamento !== 0) {
        // Ajuste concentrado no faturamento do último dia com venda (centavos de arredondamento)
        payload.meta_faturamento_dia = Math.max(
          0,
          Math.round(((payload.meta_faturamento_dia || 0) + ajusteArredondamento) * 100) / 100,
        )
      }
      if (ajusteTickets !== 0) {
        payload.meta_tickets_dia = Math.max(0, (payload.meta_tickets_dia || 0) + ajusteTickets)
      }
      // Fecha o somatório de cada meta INDEPENDENTE exatamente no valor mensal
      // NUNCA gravar meta diária negativa: se o ajuste estourasse o dia para
      // abaixo de zero, mantém o rateio pelo peso (base refeita).
      if (ajusteMec !== 0) {
        payload.meta_mec_dia = Math.max(
          0,
          Math.round(((payload.meta_mec_dia || 0) + ajusteMec) * 100) / 100,
        )
      }
      if (ajusteCacau !== 0) {
        payload.meta_cacau_dia = Math.max(
          0,
          Math.round(((payload.meta_cacau_dia || 0) + ajusteCacau) * 100) / 100,
        )
      }
      if (ajustePe !== 0) {
        payload.meta_pe_dia = Math.max(
          0,
          Math.round(((payload.meta_pe_dia || 0) + ajustePe) * 100) / 100,
        )
      }
      if (ajuste1 !== 0) {
        payload.meta_1_dia = Math.max(
          0,
          Math.round(((payload.meta_1_dia || 0) + ajuste1) * 100) / 100,
        )
      }
      if (ajuste2 !== 0) {
        payload.meta_2_dia = Math.max(
          0,
          Math.round(((payload.meta_2_dia || 0) + ajuste2) * 100) / 100,
        )
      }
      if (ajuste3 !== 0) {
        payload.meta_3_dia = Math.max(
          0,
          Math.round(((payload.meta_3_dia || 0) + ajuste3) * 100) / 100,
        )
      }
      if (pesosDiariosEspecificos && (payload.meta_tickets_dia || 0) > 0) {
        payload.meta_tm_dia =
          Math.round(
            ((payload.meta_faturamento_dia || 0) / (payload.meta_tickets_dia || 1)) * 100,
          ) / 100
      }
    }

    // Se houver realizado no fechamento e não houver realizado manual prevalecendo
    const ehManual = jaExiste?.origem_realizado === 'manual'
    if (ehManual && jaExiste) {
      // Preservar valores editados/limpos manualmente
      payload.realizado_faturamento_dia = jaExiste.realizado_faturamento_dia
      payload.realizado_tickets_dia = jaExiste.realizado_tickets_dia
      payload.realizado_tm_dia = jaExiste.realizado_tm_dia
      payload.origem_realizado = 'manual'
      payload.auditado = jaExiste.auditado
    } else if (fReal) {
      // Prioridade absoluta para o valor auditado
      const valorDia =
        fReal.auditado && (fReal.valor_final_auditado || 0) > 0
          ? fReal.valor_final_auditado!
          : fReal.total_dia || 0
      payload.realizado_faturamento_dia = valorDia
      payload.realizado_tickets_dia = fReal.quantidade_tickets || 0
      payload.realizado_tm_dia = fReal.ticket_medio || 0
    } else if (jaExiste?.realizado_faturamento_dia !== undefined) {
      payload.realizado_faturamento_dia = jaExiste.realizado_faturamento_dia
      payload.realizado_tickets_dia = jaExiste.realizado_tickets_dia
      payload.realizado_tm_dia = jaExiste.realizado_tm_dia
    }

    if (jaExiste?.id) {
      const atualizado = await pb
        .collection('metas_distribuicao_diaria')
        .update<MetaDistribuicaoDiaria>(jaExiste.id, payload)
      resultados.push(atualizado)
    } else {
      const criado = await pb
        .collection('metas_distribuicao_diaria')
        .create<MetaDistribuicaoDiaria>(payload)
      resultados.push(criado)
    }
  }

  return resultados
}

/**
 * Opções para atualização de dia na distribuição diária com auditoria obrigatória
 */
export interface AtualizarDiaDistribuicaoOpcoes {
  usuarioId?: string
  justificativa?: string
  limpeza?: boolean
}

/**
 * Atualizar um dia específico da distribuição diária manualmente com trilha de auditoria
 */
export async function atualizarDiaDistribuicao(
  id: string,
  dados: Partial<MetaDistribuicaoDiaria>,
  opcoes?: AtualizarDiaDistribuicaoOpcoes,
): Promise<MetaDistribuicaoDiaria> {
  let anterior: MetaDistribuicaoDiaria | null = null
  try {
    anterior = await pb.collection('metas_distribuicao_diaria').getOne<MetaDistribuicaoDiaria>(id)
  } catch (errAnt) {
    console.warn('Aviso ao consultar valor anterior de metas_distribuicao_diaria:', errAnt)
  }

  const atualizado = await pb
    .collection('metas_distribuicao_diaria')
    .update<MetaDistribuicaoDiaria>(id, dados)

  if (opcoes?.usuarioId) {
    try {
      const justificativaPadrao = opcoes.limpeza
        ? `Limpeza manual do realizado do dia ${atualizado.dia_mes || ''} (${atualizado.data ? atualizado.data.substring(0, 10) : ''})`
        : `Edição manual do dia ${atualizado.dia_mes || ''} (${atualizado.data ? atualizado.data.substring(0, 10) : ''})`

      await pb.collection('auditoria').create({
        usuario_id: opcoes.usuarioId,
        entidade: 'metas_distribuicao_diaria',
        registro_id: id,
        campo: opcoes.limpeza ? 'limpeza_realizado_dia' : 'edicao_manual_dia',
        valor_anterior: anterior ? JSON.stringify(anterior) : '',
        valor_novo: JSON.stringify(atualizado),
        justificativa: opcoes.justificativa || justificativaPadrao,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria de atualização do dia:', eAudit)
    }
  }

  return atualizado
}

/**
 * Reprocessar o realizado de uma competência para uma loja somando os realizados diários
 * da distribuição diária (metas_distribuicao_diaria -> metas_mensais).
 */
export async function reprocessarRealizadoCompetenciaLoja(
  lojaId: string,
  competencia: string, // YYYY-MM
  usuarioId: string,
): Promise<{
  sucesso: boolean
  competencia: string
  totalDiasProcessados: number
  somaRealizadoFaturamento: number
  somaRealizadoTickets: number
  realizadoTmCalculado: number
  metaMensalId?: string
}> {
  if (!lojaId || !competencia) {
    throw new Error('lojaId e competencia são obrigatórios para reprocessar realizado.')
  }
  if (!usuarioId) {
    throw new Error('usuario_id é obrigatório para registrar a auditoria do reprocesso.')
  }

  // 1. Obter todos os dias da distribuição diária da loja e competência
  const dias = await pb
    .collection('metas_distribuicao_diaria')
    .getFullList<MetaDistribuicaoDiaria>({
      filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
      sort: 'data',
    })

  let somaFat = 0
  let somaTickets = 0

  for (const d of dias) {
    somaFat += Number(d.realizado_faturamento_dia) || 0
    somaTickets += Number(d.realizado_tickets_dia) || 0
  }

  somaFat = Math.round(somaFat * 100) / 100
  somaTickets = Math.round(somaTickets)
  const tmCalculado = somaTickets > 0 ? Math.round((somaFat / somaTickets) * 100) / 100 : 0

  // 2. Localizar registro correspondente em metas_mensais
  const metasMensais = await pb.collection('metas_mensais').getFullList<MetaMensal>({
    filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
    limit: 1,
  })

  let metaMensalAtualizada: MetaMensal | null = null
  let anteriorJson = ''

  if (metasMensais.length > 0) {
    const metaExistente = metasMensais[0]
    anteriorJson = JSON.stringify(metaExistente)

    metaMensalAtualizada = await pb
      .collection('metas_mensais')
      .update<MetaMensal>(metaExistente.id, {
        realizado_faturamento: somaFat,
        realizado_tickets: somaTickets,
        realizado_tm: tmCalculado,
      })
  } else {
    // Se não existir, cria o registro mensal com os realizados calculados
    metaMensalAtualizada = await pb.collection('metas_mensais').create<MetaMensal>({
      loja_id: lojaId,
      competencia,
      realizado_faturamento: somaFat,
      realizado_tickets: somaTickets,
      realizado_tm: tmCalculado,
    })
  }

  // 3. Registrar auditoria com usuario_id obrigatório
  try {
    await pb.collection('auditoria').create({
      usuario_id: usuarioId,
      entidade: 'metas_mensais',
      registro_id: metaMensalAtualizada.id,
      campo: 'reprocessar_realizado_competencia',
      valor_anterior: anteriorJson,
      valor_novo: JSON.stringify({
        competencia,
        loja_id: lojaId,
        totalDias: dias.length,
        realizado_faturamento: somaFat,
        realizado_tickets: somaTickets,
        realizado_tm: tmCalculado,
      }),
      justificativa: `Reprocesso manual do realizado de ${competencia} somando ${dias.length} dias da distribuição diária (Fat: R$ ${somaFat.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}, Tickets: ${somaTickets}, TM: R$ ${tmCalculado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`,
    })
  } catch (eAudit) {
    console.warn('Aviso ao registrar auditoria do reprocesso de realizado:', eAudit)
  }

  return {
    sucesso: true,
    competencia,
    totalDiasProcessados: dias.length,
    somaRealizadoFaturamento: somaFat,
    somaRealizadoTickets: somaTickets,
    realizadoTmCalculado: tmCalculado,
    metaMensalId: metaMensalAtualizada?.id,
  }
}
