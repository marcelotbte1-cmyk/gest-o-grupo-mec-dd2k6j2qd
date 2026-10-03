import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import { parseDataBr, parseNumeroPtBr, normalizarTexto } from '@/lib/fechamentoParser'

export interface MovimentacaoMazza {
  dataHora?: string
  tipo: string
  descricao: string
  valor: number
  responsavel?: string
}

export interface SessaoMazzaParsed {
  caixa: string // ex: "790 - Caixa 1"
  sessao: string // ex: "292"
  operador: string // ex: "Bianca Pereira Baptista"
  abertura: string // ex: "03/10/2026 09:30"
  dataIso: string // YYYY-MM-DD
  // Totais por meio de pagamento
  boleto: number
  cartaoCredito: number
  cartaoDebito: number
  dinheiro: number
  pix: number
  totalMeios: number
  // Resumo em dinheiro
  fundoCaixa: number
  recebimentosDinheiro: number
  suprimentos: number
  sangrias: number
  sangriasCaixinha: number
  cancelamentosDinheiro: number
  saldoAtual: number
  // Resumo operacional
  pedidosQtd: number
  cancelamentosQtd: number
  // Detalhes
  movimentacoes: MovimentacaoMazza[]
  pedidos: any[]
  linhasNaoReconhecidas: string[]
}

export interface DiaMazzaAgrupado {
  dataIso: string // YYYY-MM-DD
  sessoes: SessaoMazzaParsed[]
  // Somatórios do dia
  totalBoleto: number
  totalCartaoCredito: number
  totalCartaoDebito: number
  totalDinheiro: number
  totalPix: number
  totalFaturamento: number // Soma dos meios de venda
  totalFundoCaixa: number
  totalRecebimentosDinheiro: number
  totalSuprimentos: number
  totalSangrias: number
  totalSangriasCaixinha: number
  totalCancelamentosDinheiro: number
  totalPedidosQtd: number
  totalCancelamentosQtd: number
}

export interface ResultadoParseMazzaDetalhado {
  sucesso: boolean
  dias: DiaMazzaAgrupado[]
  todasSessoes: SessaoMazzaParsed[]
  totalGeralFaturamento: number
  linhasNaoReconhecidas: string[]
  avisos: string[]
  erros: string[]
}

/**
 * Normaliza rótulos para comparação tolerante
 */
function limparRotulo(texto: string): string {
  return normalizarTexto(texto).replace(/[^a-z0-9]/g, '')
}

/**
 * Parser resiliente para o relatório do Mazza (Controle / Resumo de Caixa).
 * Mapeia seções por rótulos como:
 * - "Totais por meio de pagamento" (Boleto, Cartão de Crédito, Cartão de Débito, Dinheiro, PIX)
 * - "Resumo operacional" (Pedidos, Cancelamentos)
 * - "Resumo em dinheiro" (Fundo de Caixa, Recebimentos em dinheiro, Suprimentos, Sangrias, Cancelamentos em dinheiro, Saldo atual)
 * - Informações de cabeçalho: Caixa, Sessão, Operador da abertura, Abertura
 * - Abas Movimentações e Pedidos
 */
export function parseMazzaRelatorioDetalhado(
  fileBuffer: ArrayBuffer,
  nomeArquivo?: string,
): ResultadoParseMazzaDetalhado {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sessoes: SessaoMazzaParsed[] = []
  const linhasNaoReconhecidasGeral: string[] = []
  const avisos: string[] = []
  const erros: string[] = []

  // Cada aba pode representar uma sessão ou o arquivo todo ter várias abas ('Resumo', 'Movimentações', 'Pedidos')
  // Se houver uma aba principal tipo 'Resumo' ou 'Controle de Caixa'
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    if (rows.length === 0) continue

    const sessao = parseAbaOuBlocoMazza(rows, sheetName, nomeArquivo)
    if (sessao) {
      sessoes.push(sessao)
      if (sessao.linhasNaoReconhecidas.length > 0) {
        linhasNaoReconhecidasGeral.push(
          ...sessao.linhasNaoReconhecidas.map((l) => `[Aba ${sheetName}] ${l}`),
        )
      }
    }
  }

  // Se não identificou sessões estruturadas por aba, tenta analisar o workbook inteiro como uma única sessão
  if (sessoes.length === 0 && wb.SheetNames.length > 0) {
    const wsFirst = wb.Sheets[wb.SheetNames[0]]
    const rows: any[][] = XLSX.utils.sheet_to_json(wsFirst, { header: 1, defval: '' })
    const sessaoFallback = parseAbaOuBlocoMazza(rows, wb.SheetNames[0], nomeArquivo, true)
    if (sessaoFallback) {
      sessoes.push(sessaoFallback)
    }
  }

  // Se ainda estiver vazio, gera erro
  if (sessoes.length === 0) {
    erros.push(
      'Não foi possível identificar seções do relatório Mazza (Totais por meio de pagamento / Resumo em dinheiro).',
    )
    return {
      sucesso: false,
      dias: [],
      todasSessoes: [],
      totalGeralFaturamento: 0,
      linhasNaoReconhecidas: linhasNaoReconhecidasGeral,
      avisos,
      erros,
    }
  }

  // Agrupa sessões por data ISO
  const mapaPorData = new Map<string, DiaMazzaAgrupado>()
  for (const s of sessoes) {
    const dIso = s.dataIso
    let grupo = mapaPorData.get(dIso)
    if (!grupo) {
      grupo = {
        dataIso: dIso,
        sessoes: [],
        totalBoleto: 0,
        totalCartaoCredito: 0,
        totalCartaoDebito: 0,
        totalDinheiro: 0,
        totalPix: 0,
        totalFaturamento: 0,
        totalFundoCaixa: 0,
        totalRecebimentosDinheiro: 0,
        totalSuprimentos: 0,
        totalSangrias: 0,
        totalSangriasCaixinha: 0,
        totalCancelamentosDinheiro: 0,
        totalPedidosQtd: 0,
        totalCancelamentosQtd: 0,
      }
      mapaPorData.set(dIso, grupo)
    }

    grupo.sessoes.push(s)
    grupo.totalBoleto = Math.round((grupo.totalBoleto + s.boleto) * 100) / 100
    grupo.totalCartaoCredito = Math.round((grupo.totalCartaoCredito + s.cartaoCredito) * 100) / 100
    grupo.totalCartaoDebito = Math.round((grupo.totalCartaoDebito + s.cartaoDebito) * 100) / 100
    grupo.totalDinheiro = Math.round((grupo.totalDinheiro + s.dinheiro) * 100) / 100
    grupo.totalPix = Math.round((grupo.totalPix + s.pix) * 100) / 100
    grupo.totalFaturamento = Math.round((grupo.totalFaturamento + s.totalMeios) * 100) / 100
    grupo.totalFundoCaixa = Math.round((grupo.totalFundoCaixa + s.fundoCaixa) * 100) / 100
    grupo.totalRecebimentosDinheiro =
      Math.round((grupo.totalRecebimentosDinheiro + s.recebimentosDinheiro) * 100) / 100
    grupo.totalSuprimentos = Math.round((grupo.totalSuprimentos + s.suprimentos) * 100) / 100
    grupo.totalSangrias = Math.round((grupo.totalSangrias + s.sangrias) * 100) / 100
    grupo.totalSangriasCaixinha =
      Math.round((grupo.totalSangriasCaixinha + s.sangriasCaixinha) * 100) / 100
    grupo.totalCancelamentosDinheiro =
      Math.round((grupo.totalCancelamentosDinheiro + s.cancelamentosDinheiro) * 100) / 100
    grupo.totalPedidosQtd += s.pedidosQtd
    grupo.totalCancelamentosQtd += s.cancelamentosQtd
  }

  const dias = Array.from(mapaPorData.values()).sort((a, b) => a.dataIso.localeCompare(b.dataIso))
  const totalGeralFaturamento = dias.reduce((acc, d) => acc + d.totalFaturamento, 0)

  return {
    sucesso: true,
    dias,
    todasSessoes: sessoes,
    totalGeralFaturamento: Math.round(totalGeralFaturamento * 100) / 100,
    linhasNaoReconhecidas: linhasNaoReconhecidasGeral,
    avisos,
    erros,
  }
}

/**
 * Analisa as linhas de uma planilha buscando as seções do Mazza
 */
function parseAbaOuBlocoMazza(
  rows: any[][],
  nomeAba?: string,
  nomeArquivo?: string,
  forceFallback = false,
): SessaoMazzaParsed | null {
  let caixa = ''
  let sessao = ''
  let operador = ''
  let abertura = ''
  let dataIso = ''

  let boleto = 0
  let cartaoCredito = 0
  let cartaoDebito = 0
  let dinheiro = 0
  let pix = 0

  let pedidosQtd = 0
  let cancelamentosQtd = 0

  let fundoCaixa = 0
  let recebimentosDinheiro = 0
  let suprimentos = 0
  let sangrias = 0
  let sangriasCaixinha = 0
  let cancelamentosDinheiro = 0
  let saldoAtual = 0

  const movimentacoes: MovimentacaoMazza[] = []
  const linhasNaoReconhecidas: string[] = []

  let encontrouAlgumaSecao = false
  let secaoAtual = ''

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue

    const rowText = row
      .map((c) => String(c || '').trim())
      .filter(Boolean)
      .join(' ')
    const rowTextNorm = normalizarTexto(rowText)
    const rowClean = limparRotulo(rowText)

    // Detectar Cabeçalho: Caixa, Sessão, Operador, Abertura
    if (rowTextNorm.includes('sessao') || rowTextNorm.includes('sessão')) {
      for (let c = 0; c < row.length; c++) {
        const val = String(row[c] || '').trim()
        const norm = normalizarTexto(val)
        if (norm.includes('caixa') && !caixa) {
          caixa = val
        } else if (norm.includes('sessao') || norm.includes('sessão')) {
          sessao = String(row[c + 1] || val.replace(/\D/g, '')).trim()
        } else if (norm.includes('operador') && !operador) {
          operador = String(row[c + 1] || '').trim()
        } else if (norm.includes('abertura') && !abertura) {
          abertura = String(row[c + 1] || '').trim()
          const dt = parseDataBr(abertura)
          if (dt) dataIso = dt
        }
      }
      encontrouAlgumaSecao = true
      continue
    }

    // Se houver linha com apenas 'Controle de Caixa'
    if (rowTextNorm.includes('controle de caixa')) {
      encontrouAlgumaSecao = true
      continue
    }

    // Identificar Seções
    if (
      rowTextNorm.includes('totais por meio de pagamento') ||
      rowTextNorm.includes('meio de pagamento') ||
      rowTextNorm.includes('meios de pagamento')
    ) {
      secaoAtual = 'meios_pagamento'
      encontrouAlgumaSecao = true
      continue
    } else if (rowTextNorm.includes('resumo operacional')) {
      secaoAtual = 'resumo_operacional'
      encontrouAlgumaSecao = true
      continue
    } else if (
      rowTextNorm.includes('resumo em dinheiro') ||
      rowTextNorm.includes('resumo dinheiro')
    ) {
      secaoAtual = 'resumo_dinheiro'
      encontrouAlgumaSecao = true
      continue
    } else if (
      rowTextNorm.includes('movimentacoes') ||
      rowTextNorm.includes('movimentações') ||
      rowTextNorm.includes('tipo descricao valor responsavel')
    ) {
      secaoAtual = 'movimentacoes'
      encontrouAlgumaSecao = true
      continue
    }

    // Leitura por células da linha
    const c0 = String(row[0] || '').trim()
    const c1 = String(row[1] || '').trim()
    const c0Norm = normalizarTexto(c0)
    const c0Clean = limparRotulo(c0)

    // Tenta encontrar valores numéricos na linha
    let valorEncontrado: number | null = null
    for (let colIdx = 1; colIdx < row.length; colIdx++) {
      const v = parseNumeroPtBr(row[colIdx])
      if (v !== null) {
        valorEncontrado = v
        break
      }
    }

    // Casos inline (ex: rótulo e valor na mesma linha ou colunas)
    if (c0Clean.includes('boleto')) {
      boleto = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (
      c0Clean.includes('cartaodecredito') ||
      (c0Norm.includes('credito') && !c0Norm.includes('debito'))
    ) {
      cartaoCredito = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('cartaodedebito') || c0Norm.includes('debito')) {
      cartaoDebito = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (
      c0Clean === 'dinheiro' ||
      (c0Clean.includes('dinheiro') && secaoAtual === 'meios_pagamento')
    ) {
      dinheiro = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('pix')) {
      pix = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('pedidos') && secaoAtual === 'resumo_operacional') {
      pedidosQtd = valorEncontrado ? Math.round(valorEncontrado) : 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('cancelamentos') && secaoAtual === 'resumo_operacional') {
      cancelamentosQtd = valorEncontrado ? Math.round(valorEncontrado) : 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('fundodecaixa') || c0Clean.includes('fundocaixa')) {
      fundoCaixa = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('recebimentosemdinheiro') || c0Clean.includes('recebimentos')) {
      recebimentosDinheiro = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('suprimentos') || c0Clean.includes('suprimento')) {
      suprimentos = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean === 'sangrias' || c0Clean === 'sangria') {
      sangrias = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('cancelamentosemdinheiro')) {
      cancelamentosDinheiro = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    } else if (c0Clean.includes('saldoatual')) {
      saldoAtual = valorEncontrado ?? 0
      encontrouAlgumaSecao = true
      continue
    }

    // Se estiver na seção de movimentações (ex: "Data/Hora, Tipo, Descrição, Valor, Responsável")
    if (secaoAtual === 'movimentacoes') {
      if (
        c0Norm.includes('data') ||
        c0Norm.includes('tipo') ||
        c0Norm.includes('responsavel') ||
        c0Norm.includes('atualizar') ||
        c0Norm.includes('exportar')
      ) {
        continue
      }

      if (row.length >= 3) {
        const valMov = parseNumeroPtBr(row[3]) ?? parseNumeroPtBr(row[2]) ?? 0
        const tipoMov = String(row[1] || row[0] || '').trim()
        const descMov = String(row[2] || row[1] || '').trim()
        const respMov = String(row[4] || row[3] || '').trim()
        const dataHoraMov = String(row[0] || '').trim()

        if (descMov || valMov > 0) {
          movimentacoes.push({
            dataHora: dataHoraMov,
            tipo: tipoMov,
            descricao: descMov,
            valor: valMov,
            responsavel: respMov,
          })

          // Se a movimentação indicar sangria para caixinha
          const descLower = descMov.toLowerCase()
          if (descLower.includes('caixinha') || descLower.includes('sangria para caixinha')) {
            sangriasCaixinha += valMov
          }
        }
        continue
      }
    }

    // Caso a linha tenha texto relevante mas não foi reconhecida por nenhuma regra
    if (
      rowText.length > 3 &&
      !rowTextNorm.includes('exportar') &&
      !rowTextNorm.includes('atualizar')
    ) {
      linhasNaoReconhecidas.push(rowText)
    }
  }

  // Tenta extrair data da aba ou do nome do arquivo se não estiver no cabeçalho
  if (!dataIso && abertura) {
    dataIso = parseDataBr(abertura) || ''
  }
  if (!dataIso && nomeAba) {
    dataIso = parseDataBr(nomeAba) || ''
  }
  if (!dataIso && nomeArquivo) {
    dataIso = parseDataBr(nomeArquivo) || ''
  }
  if (!dataIso) {
    dataIso = new Date().toISOString().split('T')[0]
  }

  const totalMeios =
    Math.round((boleto + cartaoCredito + cartaoDebito + dinheiro + pix) * 100) / 100

  // Se não encontrou nenhuma seção e não está forçando, ignora aba
  if (!encontrouAlgumaSecao && !forceFallback && totalMeios === 0 && fundoCaixa === 0) {
    return null
  }

  return {
    caixa: caixa || 'Caixa 1',
    sessao: sessao || 'Sessão 1',
    operador: operador || 'Operador Mazza',
    abertura: abertura || dataIso,
    dataIso,
    boleto,
    cartaoCredito,
    cartaoDebito,
    dinheiro,
    pix,
    totalMeios,
    fundoCaixa,
    recebimentosDinheiro,
    suprimentos,
    sangrias,
    sangriasCaixinha,
    cancelamentosDinheiro,
    saldoAtual: saldoAtual || fundoCaixa + recebimentosDinheiro + suprimentos - sangrias,
    pedidosQtd,
    cancelamentosQtd,
    movimentacoes,
    pedidos: [],
    linhasNaoReconhecidas,
  }
}

/**
 * Salva sessões do Mazza detalhadas e atualiza fechamento + vendas_pdv do dia
 */
export async function salvarFechamentoMazzaDetalhadoLote(
  lojaId: string,
  dias: DiaMazzaAgrupado[],
  origemArquivo: string,
  usuarioId: string,
): Promise<{ gravadosSessoes: number; diasAtualizados: number; erros: string[] }> {
  let gravadosSessoes = 0
  let diasAtualizados = 0
  const erros: string[] = []

  for (const dia of dias) {
    try {
      const dataIso = dia.dataIso
      const dataPb = `${dataIso} 00:00:00.000Z`

      // 1. Gravar cada sessão em 'mazza_sessoes' com deduplicação
      for (const sessao of dia.sessoes) {
        const hash = `mazza_${lojaId}_${dataIso}_sess_${sessao.sessao || sessao.caixa}_${sessao.totalMeios}`

        const sessPayload = {
          loja_id: lojaId,
          data: dataPb,
          sessao: sessao.sessao,
          caixa: sessao.caixa,
          operador: sessao.operador,
          abertura: sessao.abertura,
          boleto: sessao.boleto,
          cartao_credito: sessao.cartaoCredito,
          cartao_debito: sessao.cartaoDebito,
          dinheiro: sessao.dinheiro,
          pix: sessao.pix,
          total_meios: sessao.totalMeios,
          fundo_caixa: sessao.fundoCaixa,
          recebimentos_dinheiro: sessao.recebimentosDinheiro,
          suprimentos: sessao.suprimentos,
          sangrias: sessao.sangrias,
          sangrias_caixinha: sessao.sangriasCaixinha,
          cancelamentos_dinheiro: sessao.cancelamentosDinheiro,
          saldo_atual: sessao.saldoAtual,
          pedidos_qtd: sessao.pedidosQtd,
          cancelamentos_qtd: sessao.cancelamentosQtd,
          movimentacoes: sessao.movimentacoes,
          pedidos: sessao.pedidos,
          origem_arquivo: origemArquivo,
          hash_dedup: hash,
        }

        try {
          const existentesSess = await pb.collection('mazza_sessoes').getFullList({
            filter: `hash_dedup = '${hash}'`,
            limit: 1,
          })

          if (existentesSess.length > 0) {
            await pb.collection('mazza_sessoes').update(existentesSess[0].id, sessPayload)
          } else {
            await pb.collection('mazza_sessoes').create(sessPayload)
          }
          gravadosSessoes++
        } catch (errSess) {
          console.warn('Aviso ao salvar mazza_sessao:', errSess)
        }

        // Se houver sangria identificada como "sangria para caixinha", dá entrada automática no Caixinha
        if (sessao.sangriasCaixinha > 0) {
          try {
            const descCaixinha = `Entrada automática Mazza: Sangria Caixinha Sessão ${sessao.sessao} (${dataIso})`
            const existCx = await pb.collection('caixinha_movimentos').getFullList({
              filter: `loja_id = '${lojaId}' && descricao = '${descCaixinha}'`,
              limit: 1,
            })
            if (existCx.length === 0) {
              await pb.collection('caixinha_movimentos').create({
                loja_id: lojaId,
                tipo: 'Entrada',
                descricao: descCaixinha,
                valor: sessao.sangriasCaixinha,
                usuario_id: usuarioId,
              })
            }
          } catch (errCx) {
            console.warn('Aviso ao lançar sangria caixinha do Mazza:', errCx)
          }
        }
      }

      // 2. Atualizar ou criar fechamento do dia com os valores detalhados do Mazza
      const fechExistentes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
        limit: 1,
      })

      const somaMazzaDia = dia.totalFaturamento
      const detalhesSessoesResumo = dia.sessoes.map((s) => ({
        sessao: s.sessao,
        caixa: s.caixa,
        operador: s.operador,
        total: s.totalMeios,
        dinheiro: s.dinheiro,
        pix: s.pix,
        cartaoCredito: s.cartaoCredito,
        cartaoDebito: s.cartaoDebito,
        boleto: s.boleto,
      }))

      if (fechExistentes.length > 0) {
        const f = fechExistentes[0]
        const mazzaAnterior = f.total_mazza || 0
        const totalLojaAtual = f.total_loja || f.total_dia - mazzaAnterior
        const novoTotalDia = totalLojaAtual + somaMazzaDia

        const metaEsp = f.meta_dia_esperada || 0
        const novoAtingimento =
          metaEsp > 0 ? Math.round((novoTotalDia / metaEsp) * 1000) / 10 : f.meta_atingimento_pct

        await pb.collection('fechamentos').update(f.id, {
          total_mazza: somaMazzaDia,
          total_mazza_dinheiro: dia.totalDinheiro,
          total_mazza_cartao_cred: dia.totalCartaoCredito,
          total_mazza_cartao_deb: dia.totalCartaoDebito,
          total_mazza_pix: dia.totalPix,
          total_mazza_boleto: dia.totalBoleto,
          total_dia: novoTotalDia,
          meta_atingimento_pct: novoAtingimento,
          detalhes_mazza_sessoes: detalhesSessoesResumo,
          observacoes:
            `${f.observacoes || ''} | Mazza Detalhado R$ ${somaMazzaDia.toFixed(2)} (${dia.sessoes.length} sessões) via ${origemArquivo}`.trim(),
        })
      } else {
        await pb.collection('fechamentos').create({
          loja_id: lojaId,
          data: dataPb,
          usuario_id: usuarioId,
          status: 'Em conferência',
          total_dia: somaMazzaDia,
          total_pdv: 0,
          total_loja: 0,
          total_mazza: somaMazzaDia,
          total_mazza_dinheiro: dia.totalDinheiro,
          total_mazza_cartao_cred: dia.totalCartaoCredito,
          total_mazza_cartao_deb: dia.totalCartaoDebito,
          total_mazza_pix: dia.totalPix,
          total_mazza_boleto: dia.totalBoleto,
          total_dinheiro: 0,
          total_cartao: 0,
          total_pix: 0,
          total_ifood: 0,
          total_moedas: 0,
          total_sangria: dia.totalSangrias,
          total_sangria_caixinha: dia.totalSangriasCaixinha,
          total_reforco: 0,
          total_envelope: 0,
          detalhes_mazza_sessoes: detalhesSessoesResumo,
          observacoes: `Mazza Detalhado importado: R$ ${somaMazzaDia.toFixed(2)} (${dia.sessoes.length} sessões) via ${origemArquivo}`,
          status_conciliacao_texto: 'Vendas Mazza detalhadas importadas (aguardando Master Retail)',
        })
      }

      diasAtualizados++
    } catch (e: any) {
      console.error(`Erro ao salvar Mazza detalhado no dia ${dia.dataIso}:`, e)
      erros.push(`Data ${dia.dataIso}: ${e.message || String(e)}`)
    }
  }

  return { gravadosSessoes, diasAtualizados, erros }
}
