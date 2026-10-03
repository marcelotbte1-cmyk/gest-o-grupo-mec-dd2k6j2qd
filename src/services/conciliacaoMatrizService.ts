import pb from '@/lib/pocketbase/client'

export interface FechamentoValoresMatriz {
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
  totalDia: number
}

export interface ResultadoValoresMatriz {
  dinheiro: number // Conciliação - Fechamento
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
  totalDia: number
}

export interface TaxasOperadorasRegistro {
  cielo?: {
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
  // Bloco de 3 linhas
  fechamento: FechamentoValoresMatriz
  conciliacao: ConciliacaoValoresMatriz
  resultado: ResultadoValoresMatriz
  // Taxas das operadoras (Cielo, Alelo, iFood) para futura despesa
  taxasOperadoras?: TaxasOperadorasRegistro
  // Status e ocorrências
  sobraFaltaReal: number
  statusTexto: string
  statusTipo: 'conciliado' | 'divergencia' | 'pendente'
  temOcorrenciaAberta: boolean
  responsavelNome: string
  detalhesMazza?: any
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
  { key: 'totalDia', label: 'Total Dia', tipo: 'moeda' },
] as const

export type ColunaMatrizKey = (typeof COLUNAS_MATRIZ)[number]['key']

/**
 * Normaliza valores do Fechamento a partir dos detalhes de recebimento e totais do Master Retail
 */
export function extrairFechamentoValores(fech: any): FechamentoValoresMatriz {
  if (!fech) {
    return {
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
      totalDia: 0,
    }
  }

  const recebimentos: any[] = fech.detalhes_conciliacao?.recebimentos || []
  const mazzaDinheiro = fech.total_mazza_dinheiro || 0
  const mazzaBoleto = fech.total_mazza_boleto || 0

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
  let ecommerce = 0
  let boleto = mazzaBoleto

  if (recebimentos.length > 0) {
    for (const r of recebimentos) {
      const nome = String(r.meioNome || '').toLowerCase()
      const val =
        typeof r.valor === 'number' ? r.valor : typeof r.valorBruto === 'number' ? r.valorBruto : 0

      if (nome.includes('reforco') || nome.includes('fundo')) continue

      if (nome.includes('dinheiro')) {
        dinheiro += val
      } else if (nome.includes('pix')) {
        if (nome.includes('pos')) pixPos += val
        else pixTef += val
      } else if (nome.includes('ifood')) {
        ifood = Math.max(ifood, val)
      } else if (
        nome.includes('ecommerce') ||
        nome.includes('e-commerce') ||
        nome.includes('site')
      ) {
        ecommerce += val
      } else if (nome.includes('boleto')) {
        boleto += val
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
        else if (nome.includes('parc')) posCredParc += val
        else posCred += val
      } else if (nome.includes('debito') || nome.includes('deb')) {
        cartaoDebTef += val
      } else if (nome.includes('credito') || nome.includes('cred')) {
        if (
          nome.includes('parc') ||
          nome.includes('2x') ||
          nome.includes('3x') ||
          nome.includes('parcelado')
        ) {
          cartaoCredParc += val
        } else {
          cartaoCred1x += val
        }
      } else if (nome.includes('mazza')) {
        // Mazza especificado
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
    totalDia: totalDia > 0 ? totalDia : Math.round((fech.total_dia || 0) * 100) / 100,
  }
}

/**
 * Calcula a linha RESULTADO: Conciliação − Fechamento
 * Base: relatórios de conciliação das operadoras; subtrai o fechamento Master Retail.
 * Diferença negativa (em falta) fica com sinal negativo.
 */
export function calcularResultadoMatriz(
  fech: FechamentoValoresMatriz,
  conc: ConciliacaoValoresMatriz,
): ResultadoValoresMatriz {
  const calc = (f: number, c: number) => Math.round((c - f) * 100) / 100

  return {
    dinheiro: calc(fech.dinheiro, conc.dinheiro),
    cartaoCred1x: calc(fech.cartaoCred1x, conc.cartaoCred1x),
    cartaoCredParc: calc(fech.cartaoCredParc, conc.cartaoCredParc),
    cartaoDebTef: calc(fech.cartaoDebTef, conc.cartaoDebTef),
    pixTef: calc(fech.pixTef, conc.pixTef),
    pixPos: calc(fech.pixPos, conc.pixPos),
    alimentacaoTef: calc(fech.alimentacaoTef, conc.alimentacaoTef),
    posDeb: calc(fech.posDeb, conc.posDeb),
    posCred: calc(fech.posCred, conc.posCred),
    posCredParc: calc(fech.posCredParc, conc.posCredParc),
    ifood: calc(fech.ifood, conc.ifood),
    ecommerce: calc(fech.ecommerce, conc.ecommerce),
    mazzaDinheiro: calc(fech.mazzaDinheiro, conc.mazzaDinheiro),
    boleto: calc(fech.boleto, conc.boleto),
    totalDia: calc(fech.totalDia, conc.totalDia),
  }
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
 * Exclusão em lote ou unitária com remoção em cascata dos registros dependentes
 */
export async function excluirFechamentoComFilhos(
  fechamentoId: string,
  lojaId: string,
  dataIso: string,
): Promise<{
  sucesso: boolean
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

    // 8. Remover o próprio fechamento
    await pb.collection('fechamentos').delete(fechamentoId)
    removidos.fechamento = true

    return { sucesso: true, removidos }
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
