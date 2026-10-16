import pb from '@/lib/pocketbase/client'
import {
  LinhaRecebimentoForm,
  TotaisRecebimentosMasterRetail,
} from '@/types/fechamentoRecebimentos'

export interface SalvarFechamentoManualParams {
  total_cancelamentos?: number
  fechamentoId?: string
  lojaId: string
  dataIso: string // YYYY-MM-DD
  usuarioId?: string
  responsavelNome: string
  temperaturaLoja: number
  temperaturaEstoque: number
  quantidadeTickets: number
  ticketMedio: number
  observacoes: string
  linhas: LinhaRecebimentoForm[]
  totais: TotaisRecebimentosMasterRetail
  pdvId?: string
  fundoFixoLoja: number
}

export async function persistirFechamentoManual(params: SalvarFechamentoManualParams) {
  const {
    fechamentoId,
    lojaId,
    dataIso,
    usuarioId,
    responsavelNome,
    temperaturaLoja,
    temperaturaEstoque,
    quantidadeTickets,
    ticketMedio,
    observacoes,
    linhas,
    totais,
    pdvId,
    fundoFixoLoja,
  } = params

  const dataPb = `${dataIso} 00:00:00.000Z`
  const [ano, mes] = dataIso.split('-')
  const mesRef = `${mes}/${ano.substring(2)}`

  // Agrupamentos por modalidades para compatibilidade com fechamentos e auditoria
  let totalDinheiro = 0
  let totalCartao = 0
  let totalPix = 0
  let totalIfood = 0
  let totalMoedas = totais.moedasCaixinha || 0
  // Sangria estritamente em DINHEIRO (alimenta caixinha e não reduz faturamento)
  let totalSangriaDinheiro = totais.sangriaDinheiro || totais.sangriaCaixinha || 0
  // Campo único de cancelamento do dia prevalece sobre a soma de sangrias de outras formas (fallback)
  let totalCancelamentos =
    params.total_cancelamentos !== undefined && params.total_cancelamentos !== null
      ? Number(params.total_cancelamentos) || 0
      : totais.cancelamentoManual !== undefined && totais.cancelamentoManual !== null
        ? Number(totais.cancelamentoManual) || 0
        : totais.sangriaCancelamentos || 0

  linhas.forEach((l) => {
    const valLiq = l.valorLiquido || 0
    const nome = l.id
    if (l.ehAdicional) {
      if (l.tipoAdicional === 'dinheiro') {
        totalDinheiro += valLiq
      } else if (l.tipoAdicional === 'cartao') {
        totalCartao += valLiq
      } else if (l.tipoAdicional === 'eletronico') {
        totalPix += valLiq
      }
    } else if (nome === 'dinheiro' || nome === 'cheque') {
      totalDinheiro += valLiq
    } else if (nome.startsWith('tef_') || nome.startsWith('pos_')) {
      totalCartao += valLiq
    } else if (nome.startsWith('pix')) {
      totalPix += valLiq
    } else if (nome === 'ifood') {
      totalIfood += valLiq
    } else if (nome === 'ecommerce') {
      // compõe faturamento geral
    }
  })

  // Transforma as linhas no formato de recebimentos esperado por detalhes_conciliacao
  const recebimentosDetalhes = linhas.map((l) => ({
    meioNome: l.tipoRecebimento,
    categoria:
      l.categoria ||
      (l.id === 'dinheiro'
        ? 'Dinheiro'
        : l.id.includes('pix')
          ? 'PIX'
          : l.id.includes('ifood')
            ? 'iFood'
            : l.tipoAdicional === 'cartao'
              ? 'Cartões'
              : l.tipoAdicional === 'dinheiro'
                ? 'Dinheiro'
                : 'Cartões'),
    valor: l.valor,
    deposito: l.deposito,
    sangria: l.sangria,
    valorBruto: l.valorBruto,
    taxa: l.taxa,
    valorLiquido: l.valorLiquido,
    real: l.real,
    diferenca: l.diferenca,
    moedas: l.moedas || 0,
    bandeiras: l.subLinhas?.map((sb) => ({
      bandeira: sb.descricao,
      valorLiquido: sb.valorLiquido,
    })),
  }))

  const sobraFalta = totais.diferenca
  const statusCalculado = Math.abs(sobraFalta) > 1.0 ? 'Divergência' : 'Em conferência'
  const statusConciliacaoTexto =
    Math.abs(sobraFalta) > 1.0
      ? `Divergência de R$ ${sobraFalta.toFixed(2)} digitada no fechamento`
      : 'Digitado manualmente pelo operador no padrão Master Retail'

  const payload: Record<string, any> = {
    loja_id: lojaId,
    data: dataPb,
    usuario_id: usuarioId,
    responsavel_nome: responsavelNome.trim(),
    status: statusCalculado,
    status_conciliacao_texto: statusConciliacaoTexto,
    temperatura_loja: temperaturaLoja || 0,
    temperatura_estoque: temperaturaEstoque || 0,
    quantidade_tickets: quantidadeTickets || 0,
    ticket_medio: ticketMedio || 0,
    total_dia: totais.vendaLiquidaDia,
    total_pdv: totais.vendaLiquidaDia,
    total_loja: totais.vendaLiquidaDia,
    total_dinheiro: Math.round(totalDinheiro * 100) / 100,
    total_cartao: Math.round(totalCartao * 100) / 100,
    total_pix: Math.round(totalPix * 100) / 100,
    total_ifood: Math.round(totalIfood * 100) / 100,
    total_moedas: Math.round(totalMoedas * 100) / 100,
    total_sangria: Math.round(totais.sangria * 100) / 100,
    total_sangria_caixinha: Math.round(totalSangriaDinheiro * 100) / 100,
    total_cancelamentos: Math.round(totalCancelamentos * 100) / 100,
    total_envelope: Math.round(totais.envelopeDinheiro * 100) / 100,
    fundo_esperado: fundoFixoLoja > 0 ? fundoFixoLoja : totais.deposito,
    fundo_contado: totais.deposito,
    sobra_falta: sobraFalta,
    observacoes: observacoes.trim(),
    detalhes_conciliacao: {
      origem_digitacao: 'manual_master_retail',
      totais_planilha: {
        valor: totais.valor,
        deposito: totais.deposito,
        sangria: totais.sangria,
        valorBruto: totais.valorBruto,
        taxa: totais.taxa,
        valorLiquido: totais.valorLiquido,
        real: totais.real,
        diferenca: totais.diferenca,
      },
      recebimentos: recebimentosDetalhes,
      total_sangria_caixinha: Math.round(totalSangriaDinheiro * 100) / 100,
      total_cancelamentos: Math.round(totalCancelamentos * 100) / 100,
      cancelamentos_por_forma: totais.cancelamentosPorForma || [],
      venda_liquida_dia: totais.vendaLiquidaDia,
      envelope_dinheiro: totais.envelopeDinheiro,
    },
  }

  if (pdvId) {
    payload.pdv_id = pdvId
  }

  let idSalvo = fechamentoId

  if (fechamentoId) {
    await pb.collection('fechamentos').update(fechamentoId, payload)
  } else {
    // Verifica se já existia registro para a loja e data
    const existentes = await pb.collection('fechamentos').getFullList({
      filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
      limit: 1,
    })
    if (existentes.length > 0) {
      idSalvo = existentes[0].id
      await pb.collection('fechamentos').update(idSalvo, payload)
    } else {
      const created = await pb.collection('fechamentos').create(payload)
      idSalvo = created.id
    }
  }

  // Regra de Negócio: Entrada Automática no Caixinha
  // 1. Sangria para caixinha (ESTRITAMENTE sangria em DINHEIRO, se > 0)
  if (totalSangriaDinheiro > 0 && idSalvo) {
    try {
      const chaveSangria = `caixinha_sangria_${lojaId}_${dataIso}`
      const cxSangria = await pb.collection('caixinha_movimentos').getFullList({
        filter: `chave_dedup = '${chaveSangria}'`,
        limit: 1,
      })

      const cxPayload = {
        loja_id: lojaId,
        tipo: 'Entrada',
        mes_ref: mesRef,
        data: dataPb,
        descricao: `Sangria do Caixa para Caixinha (${dataIso})`,
        credito: totalSangriaDinheiro,
        debito: 0,
        valor: totalSangriaDinheiro,
        fechamento_id: idSalvo,
        usuario_id: usuarioId,
        chave_dedup: chaveSangria,
      }

      if (cxSangria.length > 0) {
        await pb.collection('caixinha_movimentos').update(cxSangria[0].id, cxPayload)
      } else {
        await pb.collection('caixinha_movimentos').create(cxPayload)
      }
    } catch (errSangria) {
      console.warn('Aviso ao sincronizar sangria no caixinha:', errSangria)
    }
  }

  // 2. Entrada de Moedas no Caixinha (se moedas > 0)
  if (totalMoedas > 0 && idSalvo) {
    try {
      const chaveMoedas = `caixinha_moedas_${lojaId}_${dataIso}`
      const cxMoedas = await pb.collection('caixinha_movimentos').getFullList({
        filter: `chave_dedup = '${chaveMoedas}'`,
        limit: 1,
      })

      const moedasPayload = {
        loja_id: lojaId,
        tipo: 'Entrada',
        mes_ref: mesRef,
        data: dataPb,
        descricao: `Entrada de Moedas — Fechamento (${dataIso})`,
        credito: totalMoedas,
        debito: 0,
        valor: totalMoedas,
        fechamento_id: idSalvo,
        usuario_id: usuarioId,
        chave_dedup: chaveMoedas,
      }

      if (cxMoedas.length > 0) {
        await pb.collection('caixinha_movimentos').update(cxMoedas[0].id, moedasPayload)
      } else {
        await pb.collection('caixinha_movimentos').create(moedasPayload)
      }
    } catch (errMoedas) {
      console.warn('Aviso ao sincronizar moedas no caixinha:', errMoedas)
    }
  }

  // 3. Sincronização em vendas_pdv (para relatórios do PDV)
  try {
    const hashDedup = `manual_mr_${lojaId}_${dataIso}`
    const vPdvExistente = await pb.collection('vendas_pdv').getFullList({
      filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
      limit: 1,
    })

    const vPdvPayload = {
      loja_id: lojaId,
      pdv_id: pdvId || null,
      data: dataPb,
      total: totais.vendaLiquidaDia,
      tickets: quantidadeTickets || 1,
      origem_arquivo: 'digitacao_manual_master_retail',
      arquivo_hash: hashDedup,
    }

    if (vPdvExistente.length > 0) {
      await pb.collection('vendas_pdv').update(vPdvExistente[0].id, vPdvPayload)
    } else if (pdvId) {
      await pb.collection('vendas_pdv').create(vPdvPayload)
    }
  } catch (errPdv) {
    console.warn('Aviso ao sincronizar vendas_pdv manual:', errPdv)
  }

  // 4. Ocorrência se sobra/falta relevante
  if (Math.abs(sobraFalta) > 1.0 && idSalvo) {
    try {
      const ocExistente = await pb.collection('ocorrencias').getFullList({
        filter: `fechamento_id = '${idSalvo}'`,
        limit: 1,
      })

      const ocPayload = {
        loja_id: lojaId,
        tipo: sobraFalta < 0 ? 'Falta de caixa' : 'Sobra de caixa',
        categoria: 'Caixa',
        prioridade: Math.abs(sobraFalta) > 50 ? 'Alta' : 'Média',
        origem: 'Manual',
        valor: Math.abs(sobraFalta),
        descricao: `Diferença de ${sobraFalta < 0 ? 'falta' : 'sobra'} de R$ ${Math.abs(sobraFalta).toFixed(2)} apurada na digitação manual do fechamento de ${dataIso}.`,
        status: 'Aberta',
        fechamento_id: idSalvo,
        responsavel_id: usuarioId,
      }

      if (ocExistente.length > 0) {
        await pb.collection('ocorrencias').update(ocExistente[0].id, ocPayload)
      } else {
        await pb.collection('ocorrencias').create(ocPayload)
      }
    } catch (errOc) {
      console.warn('Aviso ao registrar ocorrência de divergência:', errOc)
    }
  }

  return { id: idSalvo, status: statusCalculado }
}
