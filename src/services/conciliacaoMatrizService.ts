import pb from '@/lib/pocketbase/client'

export interface FechamentoValoresMatriz {
  cancelamentoPadrao?: number // Number(cancSalvo?.valor) || Number(f.total_cancelamentos) || 0
  dinheiro: number
  cartaoCred1x: number
  cartaoCredParc: number
  cartaoDebTef: number
  pixTef: number
  pixPos: number
  alimentacaoTef: number
  posDeb: number
  posCred: number
  posCredParc: number
  ifood: number
  ecommerce: number
  mazzaDinheiro: number
  boleto: number
  canais: number // Vendas corporativas fora do PDV (zerada por padrão no fechamento)
  totalDia: number
}

export interface ConciliacaoValoresMatriz {
  dinheiro: number // Lançamento manual do financeiro
  cartaoCred1x: number
  cartaoCredParc: number
  cartaoDebTef: number
  pixTef: number
  pixPos: number
  alimentacaoTef: number
  posDeb: number
  posCred: number
  posCredParc: number
  ifood: number // Automático de ifood_vendas ou manual
  ecommerce: number
  mazzaDinheiro: number
  boleto: number
  canais: number // Lançamento manual para vendas corporativas Loja 02
  totalDia: number
}

export interface CancelamentoValoresMatriz {
  dinheiro: number
  cartaoCred1x: number
  cartaoCredParc: number
  cartaoDebTef: number
  pixTef: number
  pixPos: number
  alimentacaoTef: number
  posDeb: number
  posCred: number
  posCredParc: number
  ifood: number
  ecommerce: number
  mazzaDinheiro: number
  boleto: number
  canais: number
  totalDia: number
  [key: string]: number
}

export interface CancelamentoRegistroMatriz {
  id?: string
  valor: number // Total da linha cancelamentos (soma das colunas)
  observacao?: string
  valorAnterior?: number
  usuarioId?: string
  usuarioNome?: string
  atualizadoEm?: string
  valores: CancelamentoValoresMatriz
  historico?: Array<{
    data: string
    usuarioId?: string
    usuarioNome?: string
    coluna?: string
    valorAnterior: number
    valorNovo: number
    observacaoAnterior?: string
    observacaoNova?: string
  }>
}

export interface ResultadoValoresMatriz {
  dinheiro: number
  cartaoCred1x: number
  cartaoCredParc: number
  cartaoDebTef: number
  pixTef: number
  pixPos: number
  alimentacaoTef: number
  posDeb: number
  posCred: number
  posCredParc: number
  ifood: number
  ecommerce: number
  mazzaDinheiro: number
  boleto: number
  canais: number
  totalDia: number
}

export interface TaxasOperadorasRegistro {
  cielo?: {
    totalTaxas: number
    taxasPorColuna?: Record<string, number>
    taxasPorBandeira?: Record<string, number>
    atualizadoEm?: string
  }
  pix_cielo?: {
    totalTaxas: number
    taxasPorColuna?: Record<string, number>
    taxasPorBandeira?: Record<string, number>
    atualizadoEm?: string
  }
  pix_rede?: {
    totalTaxas: number
    taxasPorColuna?: Record<string, number>
    taxasPorBandeira?: Record<string, number>
    atualizadoEm?: string
  }
  alelo?: {
    totalTaxas: number
    taxasPorColuna?: Record<string, number>
    taxasPorBandeira?: Record<string, number>
    atualizadoEm?: string
  }
  ifood?: {
    totalTaxas: number
    taxasPorColuna?: Record<string, number>
    taxasPorBandeira?: Record<string, number>
    atualizadoEm?: string
  }
  [key: string]: any
}

export interface DiaMatrizConciliacao {
  data: string // YYYY-MM-DD
  lojaId: string
  lojaCodigo: string
  lojaNome: string
  fechamentoId?: string
  fechamentoRaw?: any
  // Bloco da matriz de auditoria
  fechamento: FechamentoValoresMatriz
  cancelamento: CancelamentoRegistroMatriz
  conciliacao: ConciliacaoValoresMatriz
  resultado: ResultadoValoresMatriz
  // Taxas das operadoras (Cielo, Alelo, iFood) para futura despesa
  taxasOperadoras?: TaxasOperadorasRegistro
  // Status e ocorrências
  sobraFaltaReal: number
  statusTexto: string
  statusTipo: 'conciliado' | 'divergencia' | 'pendente'
  temOcorrenciaAberta: boolean
  ocorrenciasAbertas?: Array<{ id: string; tipo: string; valor?: number; descricao: string }>
  responsavelNome: string
  detalhesMazza?: any
  // Auditoria explícita pelo financeiro (Item 2 e 3)
  auditado?: boolean
  auditadoEm?: string
  auditadoPorNome?: string
  valorFinalAuditado?: number
}

export const COLUNAS_MATRIZ = [
  { key: 'dinheiro', label: 'Dinheiro', tipo: 'moeda' },
  { key: 'cartaoCred1x', label: 'Cartão Créd TEF 1x', tipo: 'moeda' },
  { key: 'cartaoCredParc', label: 'Cartão Créd TEF Parc', tipo: 'moeda' },
  { key: 'cartaoDebTef', label: 'Cartão Débito TEF', tipo: 'moeda' },
  { key: 'pixTef', label: 'PIX TEF', tipo: 'moeda' },
  { key: 'pixPos', label: 'PIX POS', tipo: 'moeda' },
  { key: 'alimentacaoTef', label: 'Alimentação TEF', tipo: 'moeda' },
  { key: 'posDeb', label: 'POS Débito', tipo: 'moeda' },
  { key: 'posCred', label: 'POS Créd', tipo: 'moeda' },
  { key: 'posCredParc', label: 'POS Créd Parc', tipo: 'moeda' },
  { key: 'ifood', label: 'iFood', tipo: 'moeda' },
  { key: 'ecommerce', label: 'E-commerce', tipo: 'moeda' },
  { key: 'mazzaDinheiro', label: 'Mazza Dinheiro', tipo: 'moeda' },
  { key: 'boleto', label: 'Boleto', tipo: 'moeda' },
  { key: 'canais', label: 'Canais', tipo: 'moeda' },
  { key: 'totalDia', label: 'Total Dia', tipo: 'moeda' },
] as const

export type ColunaMatrizKey = (typeof COLUNAS_MATRIZ)[number]['key']

/**
 * Normaliza valores do Fechamento a partir dos detalhes de recebimento e totais do Master Retail
 */
export function extrairFechamentoValores(fech: any): FechamentoValoresMatriz {
  if (!fech) {
    return {
      cancelamentoPadrao: 0,
      dinheiro: 0,
      cartaoCred1x: 0,
      cartaoCredParc: 0,
      cartaoDebTef: 0,
      pixTef: 0,
      pixPos: 0,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 0,
      ecommerce: 0,
      mazzaDinheiro: 0,
      boleto: 0,
      canais: 0,
      totalDia: 0,
    }
  }

  const recebimentos: any[] = fech.detalhes_conciliacao?.recebimentos || []
  let mazzaDinheiro = fech.total_mazza_dinheiro || 0
  let boleto = fech.total_mazza_boleto || 0

  // Valor padrão de cancelamento / sangria da linha CANC/SANGRIA
  // Número salvo ou total_cancelamentos do fechamento
  const cancelamentoSalvoVal =
    Number(fech.detalhes_conciliacao?.total_cancelamentos) || Number(fech.total_cancelamentos) || 0

  let dinheiro = 0
  let cartaoCred1x = 0
  let cartaoCredParc = 0
  let cartaoDebTef = 0
  let pixTef = 0
  let pixPos = 0
  let alimentacaoTef = 0
  let posDeb = 0
  let posCred = 0
  let posCredParc = 0
  let ifood = fech.total_ifood || 0
  let ecommerce = fech.total_ecommerce || 0

  if (recebimentos.length > 0) {
    for (const r of recebimentos) {
      const nome = String(r.meioNome || r.tipo || '').toLowerCase()
      const val =
        typeof r.valor === 'number' ? r.valor : typeof r.valorBruto === 'number' ? r.valorBruto : 0

      if (nome.includes('reforco') || nome.includes('fundo')) continue

      if (nome.includes('mazza')) {
        mazzaDinheiro += val
      } else if (nome.includes('boleto')) {
        boleto += val
      } else if (
        nome.includes('ecommerce') ||
        nome.includes('e-commerce') ||
        nome.includes('site')
      ) {
        ecommerce += val
      } else if (nome.includes('dinheiro')) {
        dinheiro += val
      } else if (nome.includes('pix')) {
        if (nome.includes('pos')) pixPos += val
        else pixTef += val
      } else if (nome.includes('ifood')) {
        ifood = Math.max(ifood, val)
      } else if (
        nome.includes('alimentacao') ||
        nome.includes('refeicao') ||
        nome.includes('voucher') ||
        nome.includes('sodexo') ||
        nome.includes('alelo')
      ) {
        alimentacaoTef += val
      } else if (nome.includes('pos')) {
        if (nome.includes('deb')) posDeb += val
        else if (
          nome.includes('parc') ||
          nome.includes('2x') ||
          nome.includes('3x') ||
          nome.includes('4x')
        )
          posCredParc += val
        else posCred += val
      } else if (nome.includes('debito') || nome.includes('deb')) {
        cartaoDebTef += val
      } else if (nome.includes('credito') || nome.includes('cred')) {
        if (
          nome.includes('parc') ||
          nome.includes('2x') ||
          nome.includes('3x') ||
          nome.includes('4x') ||
          nome.includes('rotativo') ||
          nome.includes('parcelado')
        ) {
          cartaoCredParc += val
        } else {
          cartaoCred1x += val
        }
      } else {
        // Se for outro cartão sem discriminação
        cartaoCred1x += val
      }
    }
  } else {
    // Fallback: se não tiver detalhamento por item em recebimentos, distribui pelos totais acumulados
    dinheiro = fech.total_dinheiro || 0
    pixTef = fech.total_pix || 0
    ifood = fech.total_ifood || 0

    // Se tiver total_cartao, coloca em crédito 1x e débito TEF proporcional
    const totalCartao = fech.total_cartao || 0
    if (totalCartao > 0) {
      cartaoDebTef = Math.round(totalCartao * 0.45 * 100) / 100
      cartaoCred1x = Math.round(totalCartao * 0.55 * 100) / 100
    }
  }

  // Mazza Dinheiro do dia (das sessões importadas do Mazza)
  const totalDia =
    Math.round(
      (dinheiro +
        cartaoCred1x +
        cartaoCredParc +
        cartaoDebTef +
        pixTef +
        pixPos +
        alimentacaoTef +
        posDeb +
        posCred +
        posCredParc +
        ifood +
        ecommerce +
        mazzaDinheiro +
        boleto) *
        100,
    ) / 100

  return {
    cancelamentoPadrao: cancelamentoSalvoVal,
    dinheiro: Math.round(dinheiro * 100) / 100,
    cartaoCred1x: Math.round(cartaoCred1x * 100) / 100,
    cartaoCredParc: Math.round(cartaoCredParc * 100) / 100,
    cartaoDebTef: Math.round(cartaoDebTef * 100) / 100,
    pixTef: Math.round(pixTef * 100) / 100,
    pixPos: Math.round(pixPos * 100) / 100,
    alimentacaoTef: Math.round(alimentacaoTef * 100) / 100,
    posDeb: Math.round(posDeb * 100) / 100,
    posCred: Math.round(posCred * 100) / 100,
    posCredParc: Math.round(posCredParc * 100) / 100,
    ifood: Math.round(ifood * 100) / 100,
    ecommerce: Math.round(ecommerce * 100) / 100,
    mazzaDinheiro: Math.round(mazzaDinheiro * 100) / 100,
    boleto: Math.round(boleto * 100) / 100,
    canais: 0, // Vendas corporativas não passam pelo PDV
    totalDia: totalDia > 0 ? totalDia : Math.round((fech.total_dia || 0) * 100) / 100,
  }
}

/**
 * Calcula a linha RESULTADO: CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO
 * Se cancelamentos não for informado ou for 0, resultado = CONCILIAÇÃO − FECHAMENTO.
 * Resultado positivo = falta, negativo = sobra.
 * A coluna totalDia obedece estritamente: (conc.totalDia + cancelamentoValor) - fech.totalDia.
 * Por coluna: conc - fech (diferença individual em relação ao esperado).
 */
export function normalizarCancelamentoValores(
  rawValores: any,
  valorTotalLegado: number = 0,
): CancelamentoValoresMatriz {
  const v = rawValores && typeof rawValores === 'object' ? rawValores : {}
  const res: CancelamentoValoresMatriz = {
    dinheiro: Number(v.dinheiro) || 0,
    cartaoCred1x: Number(v.cartaoCred1x) || 0,
    cartaoCredParc: Number(v.cartaoCredParc) || 0,
    cartaoDebTef: Number(v.cartaoDebTef) || 0,
    pixTef: Number(v.pixTef) || 0,
    pixPos: Number(v.pixPos) || 0,
    alimentacaoTef: Number(v.alimentacaoTef) || 0,
    posDeb: Number(v.posDeb) || 0,
    posCred: Number(v.posCred) || 0,
    posCredParc: Number(v.posCredParc) || 0,
    ifood: Number(v.ifood) || 0,
    ecommerce: Number(v.ecommerce) || 0,
    mazzaDinheiro: Number(v.mazzaDinheiro) || 0,
    boleto: Number(v.boleto) || 0,
    canais: Number(v.canais) || 0,
    totalDia: 0,
  }

  // Se houver outras chaves customizadas
  Object.keys(v).forEach((k) => {
    if (!(k in res)) {
      res[k] = Number(v[k]) || 0
    }
  })

  // Calcula soma das colunas
  let soma = 0
  COLUNAS_MATRIZ.forEach((col) => {
    if (col.key !== 'totalDia') {
      soma += res[col.key] || 0
    }
  })

  // Se as colunas somam 0 mas havia um valor total legado salvo anteriormente,
  // atribui esse valor legado à coluna geral/dinheiro para não perder conferência histórica visual
  if (soma === 0 && valorTotalLegado > 0) {
    res.dinheiro = valorTotalLegado
    soma = valorTotalLegado
  }

  res.totalDia = Math.round(soma * 100) / 100
  return res
}

/**
 * Calcula a linha RESULTADO: CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO
 * Aplicado POR COLUNA e no TOTAL DO DIA:
 * coluna: CONCILIAÇÃO[col] + CANCELAMENTOS[col] − FECHAMENTO[col]
 * totalDia: CONCILIAÇÃO.totalDia + CANCELAMENTOS.totalDia − FECHAMENTO.totalDia
 *
 * Resultado positivo = falta, negativo = sobra.
 * Aceita CancelamentoValoresMatriz ou número legado para compatibilidade.
 */
export function calcularResultadoMatriz(
  fech: FechamentoValoresMatriz,
  conc: ConciliacaoValoresMatriz,
  cancelamento: CancelamentoValoresMatriz | number = 0,
): ResultadoValoresMatriz {
  const cancValores: CancelamentoValoresMatriz =
    typeof cancelamento === 'number'
      ? normalizarCancelamentoValores({}, cancelamento)
      : cancelamento

  const calc = (c: number, canc: number, f: number) =>
    Math.round(((Number(c) || 0) + (Number(canc) || 0) - (Number(f) || 0)) * 100) / 100

  const totalDia =
    Math.round(((conc.totalDia || 0) + (cancValores.totalDia || 0) - (fech.totalDia || 0)) * 100) /
    100

  return {
    dinheiro: calc(conc.dinheiro, cancValores.dinheiro, fech.dinheiro),
    cartaoCred1x: calc(conc.cartaoCred1x, cancValores.cartaoCred1x, fech.cartaoCred1x),
    cartaoCredParc: calc(conc.cartaoCredParc, cancValores.cartaoCredParc, fech.cartaoCredParc),
    cartaoDebTef: calc(conc.cartaoDebTef, cancValores.cartaoDebTef, fech.cartaoDebTef),
    pixTef: calc(conc.pixTef, cancValores.pixTef, fech.pixTef),
    pixPos: calc(conc.pixPos, cancValores.pixPos, fech.pixPos),
    alimentacaoTef: calc(conc.alimentacaoTef, cancValores.alimentacaoTef, fech.alimentacaoTef),
    posDeb: calc(conc.posDeb, cancValores.posDeb, fech.posDeb),
    posCred: calc(conc.posCred, cancValores.posCred, fech.posCred),
    posCredParc: calc(conc.posCredParc, cancValores.posCredParc, fech.posCredParc),
    ifood: calc(conc.ifood, cancValores.ifood, fech.ifood),
    ecommerce: calc(conc.ecommerce, cancValores.ecommerce, fech.ecommerce),
    mazzaDinheiro: calc(conc.mazzaDinheiro, cancValores.mazzaDinheiro, fech.mazzaDinheiro),
    boleto: calc(conc.boleto, cancValores.boleto, fech.boleto),
    canais: calc(conc.canais || 0, cancValores.canais || 0, fech.canais || 0),
    totalDia,
  }
}

/**
 * Carrega cancelamentos gravados por loja + dia
 */
export async function carregarCancelamentosFechamento(
  lojaId?: string,
  dataInicioIso?: string,
  dataFimIso?: string,
): Promise<Map<string, any>> {
  const mapa = new Map<string, any>()
  try {
    const parts: string[] = []
    if (lojaId && lojaId !== 'todas') parts.push(`loja_id = '${lojaId}'`)
    if (dataInicioIso) parts.push(`data >= '${dataInicioIso} 00:00:00.000Z'`)
    if (dataFimIso) parts.push(`data <= '${dataFimIso} 23:59:59.999Z'`)

    const filter = parts.join(' && ')
    const registros = await pb.collection('fechamento_cancelamentos').getFullList({
      filter: filter || undefined,
      sort: '-created',
    })

    for (const r of registros) {
      const dataIso = r.data ? r.data.split(/[T\s]/)[0] : ''
      const key = `${r.loja_id}_${dataIso}`
      mapa.set(key, r)
    }
  } catch (err) {
    console.warn('Aviso ao carregar fechamento_cancelamentos:', err)
  }
  return mapa
}

/**
 * Salva ou atualiza uma célula de cancelamento manual por forma de pagamento (loja + dia + coluna)
 * Mantém trilha de auditoria por coluna (quem lançou, quando, valor anterior)
 */
export async function salvarCancelamentoCelula(params: {
  lojaId: string
  dataIso: string
  colunaKey: ColunaMatrizKey
  novoValor: number
  usuarioId?: string
  usuarioNome?: string
  fechamentoId?: string
}): Promise<any> {
  const { lojaId, dataIso, colunaKey, novoValor, usuarioId, usuarioNome, fechamentoId } = params
  const chaveDedup = `${lojaId}_${dataIso}`
  const dataPb = `${dataIso} 00:00:00.000Z`
  const agoraIso = new Date().toISOString()
  const valorNum = Math.round((Number(novoValor) || 0) * 100) / 100

  let idRegistro = ''
  let valoresExistentes: Record<string, number> = {}
  let historicoAuditoria: any[] = []
  let valorColunaAnterior = 0
  let valorTotalAnterior = 0

  try {
    const existentes = await pb.collection('fechamento_cancelamentos').getFullList({
      filter: `chave_dedup = '${chaveDedup}'`,
      limit: 1,
    })
    if (existentes.length > 0) {
      const ex = existentes[0]
      idRegistro = ex.id
      valorTotalAnterior = Number(ex.valor) || 0
      historicoAuditoria = Array.isArray(ex.historico_auditoria) ? [...ex.historico_auditoria] : []

      if (ex.valores && typeof ex.valores === 'object') {
        valoresExistentes = { ...ex.valores }
      } else if (valorTotalAnterior > 0) {
        // Se tinha valor gravado mas ainda não em json por forma de pgto, migra para dinheiro/geral
        valoresExistentes = { dinheiro: valorTotalAnterior }
      }
      valorColunaAnterior = Number(valoresExistentes[colunaKey]) || 0
    }
  } catch (findErr) {
    console.warn(`Aviso ao consultar fechamento_cancelamentos para ${chaveDedup}:`, findErr)
  }

  // Atualiza a coluna no objeto
  valoresExistentes[colunaKey] = valorNum

  // Recalcula o total da linha cancelamentos (soma das colunas)
  let novoTotal = 0
  COLUNAS_MATRIZ.forEach((col) => {
    if (col.key !== 'totalDia') {
      novoTotal += Number(valoresExistentes[col.key]) || 0
    }
  })
  novoTotal = Math.round(novoTotal * 100) / 100
  valoresExistentes.totalDia = novoTotal

  // Registra entrada de auditoria por coluna
  historicoAuditoria.push({
    data: agoraIso,
    coluna: colunaKey,
    usuarioId: usuarioId || '',
    usuarioNome: usuarioNome || 'Financeiro',
    valorAnterior: valorColunaAnterior,
    valorNovo: valorNum,
    totalAnterior: valorTotalAnterior,
    totalNovo: novoTotal,
  })

  const payload: any = {
    loja_id: lojaId,
    data: dataPb,
    chave_dedup: chaveDedup,
    valor: novoTotal,
    valores: valoresExistentes,
    valor_anterior: valorTotalAnterior,
    usuario_id: usuarioId || null,
    usuario_nome: usuarioNome || '',
    historico_auditoria: historicoAuditoria,
  }

  if (fechamentoId) {
    payload.fechamento_id = fechamentoId
  }

  let recordSaved: any
  if (idRegistro) {
    recordSaved = await pb.collection('fechamento_cancelamentos').update(idRegistro, payload)
  } else {
    recordSaved = await pb.collection('fechamento_cancelamentos').create(payload)
  }

  // Trilha global de auditoria
  try {
    const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''

    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'fechamento_cancelamentos',
        registro_id: recordSaved.id,
        campo: `valores.${colunaKey}`,
        valor_anterior: String(valorColunaAnterior),
        valor_novo: String(valorNum),
        justificativa: `Cancelamento forma ${colunaKey} loja ${lojaId} dia ${dataIso}. Total cancelamentos: ${novoTotal}`,
      })
    }
  } catch (auditErr) {
    console.warn('Aviso ao registrar auditoria global de cancelamento:', auditErr)
  }

  return recordSaved
}

/**
 * Salva ou atualiza um cancelamento manual de venda por loja + dia, com trilha de auditoria
 * Mantido para compatibilidade, delegando para salvarCancelamentoCelula se coluna informada
 */
export async function salvarCancelamentoFechamento(params: {
  lojaId: string
  dataIso: string
  valor: number
  colunaKey?: ColunaMatrizKey
  observacao?: string
  usuarioId?: string
  usuarioNome?: string
  fechamentoId?: string
}): Promise<any> {
  const { lojaId, dataIso, valor, colunaKey, usuarioId, usuarioNome, fechamentoId } = params

  if (colunaKey && colunaKey !== 'totalDia') {
    return salvarCancelamentoCelula({
      lojaId,
      dataIso,
      colunaKey,
      novoValor: valor,
      usuarioId,
      usuarioNome,
      fechamentoId,
    })
  }

  // Se chamado sem coluna especificada, trata como coluna dinheiro (forma padrão)
  return salvarCancelamentoCelula({
    lojaId,
    dataIso,
    colunaKey: 'dinheiro',
    novoValor: valor,
    usuarioId,
    usuarioNome,
    fechamentoId,
  })
}

/**
 * Carrega lançamentos de conciliação do PocketBase para a loja e intervalo de datas
 */
export async function carregarLancamentosConciliacao(
  lojaId?: string,
  dataInicioIso?: string,
  dataFimIso?: string,
): Promise<Map<string, any>> {
  const mapa = new Map<string, any>()
  try {
    let filter = ''
    const parts: string[] = []
    if (lojaId && lojaId !== 'todas') parts.push(`loja_id = '${lojaId}'`)
    if (dataInicioIso) parts.push(`data >= '${dataInicioIso} 00:00:00.000Z'`)
    if (dataFimIso) parts.push(`data <= '${dataFimIso} 23:59:59.999Z'`)

    filter = parts.join(' && ')

    const registros = await pb.collection('conciliacao_lancamentos').getFullList({
      filter: filter || undefined,
    })

    for (const r of registros) {
      const dataIso = r.data ? r.data.split(/[T\s]/)[0] : ''
      const key = `${r.loja_id}_${dataIso}`
      mapa.set(key, r)
    }
  } catch (err) {
    console.warn('Aviso ao carregar conciliacao_lancamentos:', err)
  }
  return mapa
}

/**
 * Salva ou atualiza um valor de conciliação inline (por loja + dia + modalidade)
 */
export async function salvarConciliacaoCelula(
  lojaId: string,
  dataIso: string,
  colunaKey: ColunaMatrizKey,
  novoValor: number,
  usuarioId?: string,
): Promise<any> {
  const chaveDedup = `${lojaId}_${dataIso}`
  const dataPb = `${dataIso} 00:00:00.000Z`

  try {
    let idRegistro = ''
    let valores: Record<string, number> = {}

    try {
      const existentes = await pb.collection('conciliacao_lancamentos').getFullList({
        filter: `chave_dedup = '${chaveDedup}'`,
        limit: 1,
      })
      if (existentes.length > 0) {
        idRegistro = existentes[0].id
        valores = existentes[0].valores ? { ...existentes[0].valores } : {}
      }
    } catch (findErr) {
      console.warn(`Aviso ao buscar registro existente para ${chaveDedup}:`, findErr)
    }

    valores[colunaKey] = Math.round(novoValor * 100) / 100

    // Recalcula o totalDia da conciliação
    let totalConc = 0
    COLUNAS_MATRIZ.forEach((col) => {
      if (col.key !== 'totalDia') {
        totalConc += valores[col.key] || 0
      }
    })
    valores['totalDia'] = Math.round(totalConc * 100) / 100

    const payload: any = {
      loja_id: lojaId,
      data: dataPb,
      chave_dedup: chaveDedup,
      valores,
    }
    if (usuarioId) payload.atualizado_por_id = usuarioId

    if (idRegistro) {
      return await pb.collection('conciliacao_lancamentos').update(idRegistro, payload)
    } else {
      return await pb.collection('conciliacao_lancamentos').create(payload)
    }
  } catch (err: any) {
    console.error(`Erro ao salvar conciliação para ${chaveDedup}:`, err)
    // Captura detalhe exato da validação 400
    const dataDetails = err.response?.data || err.data?.data || err.data
    let detalheValidacao = ''
    if (dataDetails && typeof dataDetails === 'object') {
      detalheValidacao = Object.entries(dataDetails)
        .map(([k, v]: [string, any]) => `${k}: ${v?.message || JSON.stringify(v)}`)
        .join('; ')
    }
    const finalMsg =
      detalheValidacao ||
      err.response?.message ||
      err.data?.message ||
      err.message ||
      'Falha na validação do registro'
    const customErr = new Error(finalMsg)
    ;(customErr as any).response = err.response
    ;(customErr as any).data = err.data
    throw customErr
  }
}

/**
 * Sincroniza as metas (metas_distribuicao_diaria, metas_mensais) e o FAT fiscal
 * (darf_simples_mensais) após a exclusão de um fechamento.
 *
 * Regras:
 * - metas_distribuicao_diaria.realizado_faturamento_dia daquele loja+data é zerado APENAS
 *   quando o realizado veio de fechamento/auditoria (origem_realizado 'auditado'/'bruto',
 *   ou flag auditado). Dados importados de PLANILHA de fechamento (fonte da verdade,
 *   regra permanente) NUNCA são zerados — nesse caso o dia é apenas reprocessado
 *   (recalculado pelo realizado restante dos fechamentos que sobraram na competência).
 * - metas_mensais.realizado_faturamento da competência é recalculado somando os
 *   fechamentos RESTANTES da loja no mês (valor_final_auditado > 0 ? valor_final_auditado : total_dia).
 * - darf_simples_mensais.faturamento_base da competência recebe o mesmo recálculo
 *   quando o registro existir.
 *
 * Nunca lança: qualquer falha vira aviso (string) no retorno — a exclusão principal
 * NUNCA é impedida por erro de sincronização.
 */
async function sincronizarMetasAposExclusao(
  lojaId: string,
  dataIso: string,
): Promise<string[]> {
  const avisos: string[] = []
  try {
    const [anoStr, mesStr] = dataIso.split('-')
    if (anoStr.length !== 4 || !mesStr) return avisos
    const competencia = `${anoStr}-${mesStr.padStart(2, '0')}`

    // a) metas_distribuicao_diaria do loja+data
    try {
      const registrosDistr = await pb.collection('metas_distribuicao_diaria').getFullList({
        filter: `loja_id = '${lojaId}' && data >= '${dataIso} 00:00:00.000Z' && data <= '${dataIso} 23:59:59.999Z'`,
        limit: 1,
      })
      if (registrosDistr.length > 0) {
        const reg = registrosDistr[0] as any
        const origemRealizado = String(reg.origem_realizado || '').toLowerCase()
        const origemVemDeFechamento = origemRealizado === 'auditado' || origemRealizado === 'bruto'
        // planilha/planilha_fechamento/importacao etc. = fonte da verdade importada: não zerar
        if (origemVemDeFechamento) {
          await pb.collection('metas_distribuicao_diaria').update(reg.id, {
            realizado_faturamento_dia: 0,
            realizado_tickets_dia: 0,
            realizado_tm_dia: 0,
            origem_realizado: '',
            auditado: false,
          })
        } else {
          // Origem planilha (ou não marcada): NÃO zerar o realizado importado — fonte da verdade.
          // Apenas registra aviso informativo; o recálculo mensal abaixo continua.
          if (origemRealizado) {
            avisos.push(
              `metas_distribuicao_diaria do dia ${dataIso} mantido (origem ${origemRealizado} — planilha, fonte da verdade): realizado_dia não zerado.`,
            )
          }
        }
      }
    } catch (errDistr: any) {
      console.warn('Aviso ao sincronizar metas_distribuicao_diaria na exclusão:', errDistr)
      avisos.push(`Aviso ao zerar realizado_dia de ${dataIso}: ${errDistr?.message || String(errDistr)}`)
    }

    // b) Recalcular metas_mensais.realizado_faturamento da competência
    //    (soma dos fechamentos RESTANTES da loja no mês)
    try {
      const fechamentosMes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data >= '${competencia}-01 00:00:00.000Z' && data <= '${competencia}-31 23:59:59.999Z'`,
      })
      let somaRealizadoMes = 0
      for (const fm of fechamentosMes) {
        const v =
          typeof fm.valor_final_auditado === 'number' && fm.valor_final_auditado > 0
            ? fm.valor_final_auditado
            : fm.total_dia || 0
        somaRealizadoMes += v
      }
      somaRealizadoMes = Math.round(somaRealizadoMes * 100) / 100

      const metasMensais = await pb.collection('metas_mensais').getFullList({
        filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
        limit: 1,
      })
      if (metasMensais.length > 0) {
        await pb.collection('metas_mensais').update(metasMensais[0].id, {
          realizado_faturamento: somaRealizadoMes,
        })
      }
    } catch (errMes: any) {
      console.warn('Aviso ao sincronizar metas_mensais na exclusão:', errMes)
      avisos.push(`Aviso ao recalcular realizado mensal: ${errMes?.message || String(errMes)}`)
    }

    // c) FAT fiscal no módulo Impostos (darf_simples_mensais.faturamento_base)
    try {
      const fechamentosMesLoja = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data >= '${competencia}-01 00:00:00.000Z' && data <= '${competencia}-31 23:59:59.999Z'`,
      })
      let somaFatFiscal = 0
      for (const fm of fechamentosMesLoja) {
        const v =
          typeof fm.valor_final_auditado === 'number' && fm.valor_final_auditado > 0
            ? fm.valor_final_auditado
            : fm.total_dia || 0
        somaFatFiscal += v
      }
      somaFatFiscal = Math.round(somaFatFiscal * 100) / 100

      const darfs = await pb.collection('darf_simples_mensais').getFullList({
        filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
        limit: 1,
      })
      if (darfs.length > 0) {
        await pb.collection('darf_simples_mensais').update(darfs[0].id, {
          faturamento_base: somaFatFiscal,
          origem_dados: 'fechamento_auditado',
        })
      }
    } catch (errDarf: any) {
      console.warn('Aviso ao sincronizar darf_simples_mensais na exclusão:', errDarf)
      avisos.push(`Aviso ao recalcular faturamento_base (DARF): ${errDarf?.message || String(errDarf)}`)
    }
  } catch (errFluxo: any) {
    console.error('Erro no fluxo de sincronização de metas pós-exclusão:', errFluxo)
    avisos.push(`Erro na sincronização de metas: ${errFluxo?.message || String(errFluxo)}`)
  }
  return avisos
}

    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
=======
export async function excluirFechamentoComFilhos(
  fechamentoId: string,
  lojaId: string,
  dataIso: string,
): Promise<{
  sucesso: boolean
  avisosMetas: string[]
  removidos: {
    fechamento: boolean
    itens: number
    ocorrencias: number
    caixinha: number
    ifood: number
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  let avisosMetas: string[] = []

  try {
=======
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
REPLACE
export async function excluirFechamentoComFilhos(
  fechamentoId: string,
  lojaId: string,
  dataIso: string,
): Promise<{
  sucesso: boolean
  avisosMetas: string[]
  removidos: {
    fechamento: boolean
    itens: number
    ocorrencias: number
    caixinha: number
    ifood: number
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  let avisosMetas: string[] = []

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
=======
export async function excluirFechamentoComFilhos(
  fechamentoId: string,
  lojaId: string,
  dataIso: string,
): Promise<{
  sucesso: boolean
  avisosMetas: string[]
  removidos: {
    fechamento: boolean
    itens: number
    ocorrencias: number
    caixinha: number
    ifood: number
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  let avisosMetas: string[] = []

  try {
=======
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    mazza: number
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
=======
    conc: number
  }
}> {
  const removidos = {
    fechamento: false,
    itens: 0,
=======
SEARCH
REPLACE
  const removidos = {
    fechamento: false,
    itens: 0,
    ocorrencias: 0,
    caixinha: 0,
    ifood: 0,
    mazza: 0,
    conc: 0,
  }

  try {
    // 1. Remover fechamento_itens
    try {
      const itens = await pb.collection('fechamento_itens').getFullList({
        filter: `fechamento_id = '${fechamentoId}'`,
      })
      for (const it of itens) {
        await pb.collection('fechamento_itens').delete(it.id)
        removidos.itens++
      }
    } catch {
      /* intentionally ignored */
    }

    // 2. Remover ocorrências vinculadas ao fechamento ou à data da loja
    try {
      const ocs = await pb.collection('ocorrencias').getFullList({
        filter: `fechamento_id = '${fechamentoId}' || (loja_id = '${lojaId}' && descricao ~ '${dataIso}')`,
      })
      for (const oc of ocs) {
        await pb.collection('ocorrencias').delete(oc.id)
        removidos.ocorrencias++
      }
    } catch {
      /* intentionally ignored */
    }

    // 3. Remover movimentações de caixinha vinculadas
    try {
      const cxs = await pb.collection('caixinha_movimentos').getFullList({
        filter: `fechamento_id = '${fechamentoId}' || (loja_id = '${lojaId}' && descricao ~ '${dataIso}')`,
      })
      for (const cx of cxs) {
        await pb.collection('caixinha_movimentos').delete(cx.id)
        removidos.caixinha++
      }
    } catch {
      /* intentionally ignored */
    }

    // 4. Remover vendas_pdv do dia
    try {
      const vp = await pb.collection('vendas_pdv').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
      })
      for (const v of vp) {
        await pb.collection('vendas_pdv').delete(v.id)
      }
    } catch {
      /* intentionally ignored */
    }

    // 5. Remover registros iFood do dia
    try {
      const ifoods = await pb.collection('ifood_vendas').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
      })
      for (const ifd of ifoods) {
        await pb.collection('ifood_vendas').delete(ifd.id)
        removidos.ifood++
      }
    } catch {
      /* intentionally ignored */
    }

    // 6. Remover sessões Mazza do dia
    try {
      const mzs = await pb.collection('mazza_sessoes').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
      })
      for (const mz of mzs) {
        await pb.collection('mazza_sessoes').delete(mz.id)
        removidos.mazza++
      }
    } catch {
      /* intentionally ignored */
    }

    // 7. Remover lançamentos de conciliação daquele loja+dia
    try {
      const chave = `${lojaId}_${dataIso}`
      const concs = await pb.collection('conciliacao_lancamentos').getFullList({
        filter: `chave_dedup = '${chave}' || (loja_id = '${lojaId}' && data ~ '${dataIso}')`,
      })
      for (const c of concs) {
        await pb.collection('conciliacao_lancamentos').delete(c.id)
        removidos.conc++
      }
    } catch {
      /* intentionally ignored */
    }

    // 8. Remover cancelamentos manuais daquele loja+dia
    try {
      const chave = `${lojaId}_${dataIso}`
      const cancs = await pb.collection('fechamento_cancelamentos').getFullList({
        filter: `chave_dedup = '${chave}' || (loja_id = '${lojaId}' && data ~ '${dataIso}')`,
      })
      for (const ca of cancs) {
        await pb.collection('fechamento_cancelamentos').delete(ca.id)
      }
    } catch {
      /* intentionally ignored */
    }

    // 9. Remover o próprio fechamento
    await pb.collection('fechamentos').delete(fechamentoId)
    removidos.fechamento = true

    // Sincronização de metas/impostos após a exclusão — NUNCA impede a exclusão principal
    try {
      avisosMetas = await sincronizarMetasAposExclusao(lojaId, dataIso)
    } catch (errSync: any) {
      console.warn('Aviso na sincronização de metas pós-exclusão:', errSync)
      avisosMetas.push(`Erro na sincronização de metas: ${errSync?.message || String(errSync)}`)
    }

    return { sucesso: true, avisosMetas, removidos }
  } catch (err) {
    console.error('Erro ao excluir fechamento com dependências:', err)
    throw err
  }
}

/**
 * Exclusão em lote por loja + intervalo de datas
 */
export async function excluirLoteFechamentos(
  lojaId: string,
  dataInicioIso: string,
  dataFimIso: string,
): Promise<{ totalExcluidos: number; erros: string[] }> {
  let totalExcluidos = 0
  const erros: string[] = []

  let filter = `data >= '${dataInicioIso} 00:00:00.000Z' && data <= '${dataFimIso} 23:59:59.999Z'`
  if (lojaId && lojaId !== 'todas') {
    filter += ` && loja_id = '${lojaId}'`
  }

  try {
    const fechamentos = await pb.collection('fechamentos').getFullList({ filter })
    for (const f of fechamentos) {
      try {
        const dIso = f.data ? f.data.split(/[T\s]/)[0] : ''
        await excluirFechamentoComFilhos(f.id, f.loja_id, dIso)
        totalExcluidos++
      } catch (e: any) {
        erros.push(`Erro no fechamento ${f.id} (${f.data}): ${e.message || String(e)}`)
      }
    }
  } catch (err: any) {
    erros.push(`Falha geral ao listar fechamentos para exclusão: ${err.message || String(err)}`)
  }

  return { totalExcluidos, erros }
}

/**
 * Executa a AÇÃO EXPLÍCITA DE AUDITORIA do dia pelo financeiro (Item 2 e 3 do prompt).
 * Regras:
 * 1. Valida se o dia já foi auditado.
 * 2. Valida se sobras e diferenças (linha RESULTADO ou sobra_falta) estão justificadas.
 *    Se houver diferença sem justificativa, bloqueia com mensagem clara indicando o que falta justificar.
 * 3. Persiste no registro de fechamentos: auditado=true, auditado_em, auditado_por_id, auditado_por_nome,
 *    valor_final_auditado, status='Aprovado'.
 * 4. Dispara fluxos automáticos:
 *    (a) Alimenta realizado FAT na planilha de metas (metas_distribuicao_diaria e metas_mensais) e FAT fiscal no módulo Impostos (darf_simples_mensais.faturamento_base).
 *    (b) Alimenta o menu Envelopes/Depósitos com a relação de envelopes diários por loja (excedente em dinheiro que vai ao escritório).
 */
export async function auditarDiaFechamento(params: {
  dia: DiaMatrizConciliacao
  usuarioId: string
  usuarioNome: string
  justificativaAuditoria?: string
}): Promise<{
  sucesso: boolean
  valorAuditado: number
  envelopeGerado?: boolean
  metaAtualizada?: boolean
  impostoAtualizado?: boolean
}> {
  const { dia, usuarioId, usuarioNome, justificativaAuditoria } = params

  if (!dia.fechamentoId) {
    throw new Error('Fechamento não encontrado no banco de dados para este dia.')
  }

  // 1. Verificar se há divergência na linha RESULTADO ou sobra_falta
  const difResultadoTotal = Math.abs(dia.resultado.totalDia || 0)
  const sobraFaltaTotal = Math.abs(dia.sobraFaltaReal || 0)
  const temDivergencia = difResultadoTotal > 0.05 || sobraFaltaTotal > 0.05

  // Se houver divergência, verificar se já há justificativa salva no fechamento ou fornecida no ato da auditoria
  const justificativaExistente = (
    dia.fechamentoRaw?.justificativa ||
    dia.fechamentoRaw?.observacoes ||
    ''
  ).trim()
  const justificativaInformada = (justificativaAuditoria || '').trim()
  const justificativaFinal = justificativaInformada || justificativaExistente

  if (temDivergencia && !justificativaFinal) {
    const detalhesFalta: string[] = []
    if (difResultadoTotal > 0.05) {
      detalhesFalta.push(
        `Diferença na linha RESULTADO de R$ ${difResultadoTotal.toFixed(2)} (${dia.resultado.totalDia > 0 ? 'Falta de caixa' : 'Sobra de caixa'})`,
      )
    }
    if (sobraFaltaTotal > 0.05) {
      detalhesFalta.push(
        `Sobra/Falta física de caixa de R$ ${sobraFaltaTotal.toFixed(2)} (${dia.sobraFaltaReal > 0 ? 'Falta' : 'Sobra'})`,
      )
    }
    throw new Error(
      `Não é permitido auditar com divergências sem justificativa auditável. Falta justificar: ${detalhesFalta.join('; ')}. Por favor, informe o motivo/justificativa antes de concluir.`,
    )
  }

  // O valor auditado definitivo: se houver conciliação preenchida (> 0), usa a conciliação total; senão, usa fechamento.totalDia
  const valorAuditado =
    dia.conciliacao.totalDia > 0
      ? dia.conciliacao.totalDia
      : dia.fechamento.totalDia > 0
        ? dia.fechamento.totalDia
        : dia.fechamentoRaw?.total_dia || 0

  const dataIso = dia.data // YYYY-MM-DD
  const agoraIso = new Date().toISOString()

  // 2. Persistir status auditado por loja+dia no fechamento
  const updatePayload: any = {
    auditado: true,
    auditado_em: agoraIso,
    auditado_por_id: usuarioId,
    auditado_por_nome: usuarioNome,
    valor_final_auditado: Math.round(valorAuditado * 100) / 100,
    status: 'Aprovado',
    conciliado_financeiro: true,
  }

  if (justificativaFinal) {
    updatePayload.justificativa = justificativaFinal
    updatePayload.observacoes =
      `${dia.fechamentoRaw?.observacoes || ''} | Auditado em ${new Date().toLocaleDateString('pt-BR')} por ${usuarioNome}: ${justificativaFinal}`.trim()
  }

  await pb.collection('fechamentos').update(dia.fechamentoId, updatePayload)

  // 3. FLUXO A: Metas (metas_distribuicao_diaria e metas_mensais) e Impostos (darf_simples_mensais)
  let metaAtualizada = false
  let impostoAtualizado = false

  try {
    const [anoStr, mesStr] = dataIso.split('-')
    const ano = parseInt(anoStr, 10)
    const mes = parseInt(mesStr, 10)
    const competencia = `${anoStr}-${mesStr.padStart(2, '0')}`

    // 3.a. metas_distribuicao_diaria: atualiza realizado_faturamento_dia
    try {
      const dataFiltroIso = `${dataIso} 00:00:00.000Z`
      const registrosDistr = await pb.collection('metas_distribuicao_diaria').getFullList({
        filter: `loja_id = '${dia.lojaId}' && data >= '${dataIso} 00:00:00.000Z' && data <= '${dataIso} 23:59:59.999Z'`,
        limit: 1,
      })
      if (registrosDistr.length > 0) {
        await pb.collection('metas_distribuicao_diaria').update(registrosDistr[0].id, {
          realizado_faturamento_dia: Math.round(valorAuditado * 100) / 100,
        })
        metaAtualizada = true
      }
    } catch (errDistr) {
      console.warn('Aviso ao sincronizar metas_distribuicao_diaria:', errDistr)
    }

    // 3.b. Recalcular e atualizar realizado_faturamento acumulado do mês na metas_mensais
    try {
      // Soma todos os fechamentos daquela loja naquele mês
      const fechamentosMes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${dia.lojaId}' && data >= '${competencia}-01 00:00:00.000Z' && data <= '${competencia}-31 23:59:59.999Z'`,
      })
      let somaRealizadoMes = 0
      for (const fm of fechamentosMes) {
        // Se auditado, usa valor_final_auditado ou total_dia
        const v =
          fm.id === dia.fechamentoId
            ? valorAuditado
            : typeof fm.valor_final_auditado === 'number' && fm.valor_final_auditado > 0
              ? fm.valor_final_auditado
              : fm.total_dia || 0
        somaRealizadoMes += v
      }
      somaRealizadoMes = Math.round(somaRealizadoMes * 100) / 100

      const metasMensais = await pb.collection('metas_mensais').getFullList({
        filter: `loja_id = '${dia.lojaId}' && competencia = '${competencia}'`,
        limit: 1,
      })
      if (metasMensais.length > 0) {
        await pb.collection('metas_mensais').update(metasMensais[0].id, {
          realizado_faturamento: somaRealizadoMes,
        })
        metaAtualizada = true
      }
    } catch (errMes) {
      console.warn('Aviso ao sincronizar metas_mensais:', errMes)
    }

    // 3.c. FAT fiscal no módulo Impostos (darf_simples_mensais.faturamento_base)
    try {
      // Soma todos os fechamentos aprovados/auditados ou gerais do mês para a loja
      const fechamentosMesLoja = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${dia.lojaId}' && data >= '${competencia}-01 00:00:00.000Z' && data <= '${competencia}-31 23:59:59.999Z'`,
      })
      let somaFatFiscal = 0
      for (const fm of fechamentosMesLoja) {
        const v =
          fm.id === dia.fechamentoId
            ? valorAuditado
            : typeof fm.valor_final_auditado === 'number' && fm.valor_final_auditado > 0
              ? fm.valor_final_auditado
              : fm.total_dia || 0
        somaFatFiscal += v
      }
      somaFatFiscal = Math.round(somaFatFiscal * 100) / 100

      // Busca registro em darf_simples_mensais
      const darfs = await pb.collection('darf_simples_mensais').getFullList({
        filter: `loja_id = '${dia.lojaId}' && competencia = '${competencia}'`,
        limit: 1,
      })
      if (darfs.length > 0) {
        await pb.collection('darf_simples_mensais').update(darfs[0].id, {
          faturamento_base: somaFatFiscal,
          origem_dados: 'fechamento_auditado',
        })
        impostoAtualizado = true
      }
    } catch (errDarf) {
      console.warn('Aviso ao sincronizar darf_simples_mensais:', errDarf)
    }
  } catch (errFluxoA) {
    console.error('Erro no fluxo de metas/impostos:', errFluxoA)
  }

  // 4. FLUXO B: Envelopes/Depósitos — relação de envelopes diários por loja
  // Excedente em dinheiro vai ao escritório para futura conferência dos totais de depósito contra extrato
  let envelopeGerado = false
  try {
    // Valor em dinheiro apurado do dia
    // Pode vir de total_envelope informado na loja, ou total_dinheiro do fechamento menos sobra/falta
    const valorEnvelopeCalculado =
      dia.fechamentoRaw?.total_envelope && dia.fechamentoRaw.total_envelope > 0
        ? dia.fechamentoRaw.total_envelope
        : dia.conciliacao.dinheiro > 0
          ? dia.conciliacao.dinheiro
          : dia.fechamento.dinheiro > 0
            ? dia.fechamento.dinheiro
            : dia.fechamentoRaw?.total_dinheiro || 0

    if (valorEnvelopeCalculado > 0) {
      const dataIsoFormat = `${dataIso} 00:00:00.000Z`
      // Verifica se já existe envelope cadastrado para a loja nessa data
      const envelopesExistentes = await pb.collection('envelopes').getFullList({
        filter: `loja_id = '${dia.lojaId}' && data >= '${dataIso} 00:00:00.000Z' && data <= '${dataIso} 23:59:59.999Z'`,
        limit: 1,
      })

      const obsAuto = `Gerado automaticamente via Auditoria de Fechamento em ${new Date().toLocaleDateString('pt-BR')} por ${usuarioNome}. Excedente dinheiro da loja a depositar.`

      if (envelopesExistentes.length > 0) {
        // Atualiza valor caso tenha sofrido conferência
        await pb.collection('envelopes').update(envelopesExistentes[0].id, {
          valor: Math.round(valorEnvelopeCalculado * 100) / 100,
          observacoes:
            `${envelopesExistentes[0].observacoes || ''} | Conferido na auditoria: R$ ${valorEnvelopeCalculado.toFixed(2)}`.trim(),
        })
        envelopeGerado = true
      } else {
        await pb.collection('envelopes').create({
          loja_id: dia.lojaId,
          data: dataIsoFormat,
          valor: Math.round(valorEnvelopeCalculado * 100) / 100,
          protocolo: `ENV-${dia.lojaCodigo}-${dataIso.replace(/-/g, '')}`,
          status: 'Aberto',
          observacoes: obsAuto,
        })
        envelopeGerado = true
      }
    }
  } catch (errFluxoB) {
    console.error('Erro no fluxo de envelopes:', errFluxoB)
  }

  return {
    sucesso: true,
    valorAuditado,
    envelopeGerado,
    metaAtualizada,
    impostoAtualizado,
  }
}
