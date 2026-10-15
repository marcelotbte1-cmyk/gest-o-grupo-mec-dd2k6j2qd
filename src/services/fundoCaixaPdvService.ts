import pb from '@/lib/pocketbase/client'
import type { PDV, Loja } from '@/types'

export interface FundoPdvItemCalculado {
  pdvId: string
  codigo: string
  valorAnterior: number
  valorNovo: number
  alterado: boolean
  motivoRateio: string
}

export interface PlanejamentoRateioFundo {
  necessitaAtualizacao: boolean
  valorAnteriorTotal: number
  valorNovoTotal: number
  diferenca: number
  detalhePorPdv: FundoPdvItemCalculado[]
  tipoRateio: 'direto_unico' | 'distribuicao_igual' | 'detalhado_relatorio' | 'sem_pdvs'
  mensagemAviso: string
}

export interface ResultadoGravacaoFundo {
  sucesso: boolean
  totalAtualizado: number
  pdvsAtualizados: PDV[]
  auditoriasCriadas: number
  erros: string[]
}

/**
 * Normaliza código de PDV para extrair identificador numérico/alfanumérico (ex: "PDV 01" -> "1", "PDV02" -> "2")
 */
export function normalizarCodigoPdv(codigo: string): string {
  if (!codigo) return ''
  const apenasDigitos = codigo.replace(/\D/g, '')
  if (apenasDigitos) {
    const num = parseInt(apenasDigitos, 10)
    if (!isNaN(num)) return String(num)
  }
  return codigo
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim()
}

/**
 * Calcula o planejamento de rateio do fundo fixo entre os PDVs da loja
 * de forma pura (sem efeitos colaterais no banco).
 */
export function calcularPlanejamentoRateioFundo(
  fundoTotalRelatorio: number,
  pdvsLoja: PDV[],
  fundosPorPdvRelatorio?: Array<{ pdv: string; valor: number }>,
): PlanejamentoRateioFundo {
  const fundoNovoTotal = Math.round((Number(fundoTotalRelatorio) || 0) * 100) / 100

  // Considera preferencialmente PDVs ativos
  const pdvsAtivos = pdvsLoja.filter((p) => p.ativo !== false)
  const pdvsParaRateio = pdvsAtivos.length > 0 ? pdvsAtivos : pdvsLoja

  const fundoAnteriorTotal =
    Math.round(pdvsParaRateio.reduce((acc, p) => acc + (Number(p.fundo_fixo) || 0), 0) * 100) / 100

  const diferenca = Math.round((fundoNovoTotal - fundoAnteriorTotal) * 100) / 100
  const necessitaAtualizacao = Math.abs(diferenca) > 0.01 && fundoNovoTotal > 0

  if (pdvsParaRateio.length === 0) {
    return {
      necessitaAtualizacao: false,
      valorAnteriorTotal: 0,
      valorNovoTotal: fundoNovoTotal,
      diferenca,
      detalhePorPdv: [],
      tipoRateio: 'sem_pdvs',
      mensagemAviso:
        'Nenhum PDV ativo cadastrado para esta loja. Cadastre os caixas em Cadastros > PDVs para vincular o fundo fixo.',
    }
  }

  // CASO 1: O relatório trouxe detalhamento explícito por PDV
  if (fundosPorPdvRelatorio && fundosPorPdvRelatorio.length > 0) {
    const mapaNovosValores = new Map<string, number>()
    fundosPorPdvRelatorio.forEach((item) => {
      const chaveNorm = normalizarCodigoPdv(item.pdv)
      mapaNovosValores.set(chaveNorm, item.valor)
    })

    let todosCasaram = true
    const detalhe: FundoPdvItemCalculado[] = pdvsParaRateio.map((pdv) => {
      const chavePdv = normalizarCodigoPdv(pdv.codigo)
      let valNovo = mapaNovosValores.get(chavePdv)

      // Fallback: busca por inclusão parcial de nome
      if (valNovo === undefined) {
        for (const [k, v] of mapaNovosValores.entries()) {
          if (chavePdv.includes(k) || k.includes(chavePdv)) {
            valNovo = v
            break
          }
        }
      }

      if (valNovo === undefined) {
        todosCasaram = false
        valNovo = pdv.fundo_fixo || 0
      }

      const valAnterior = Number(pdv.fundo_fixo) || 0
      const alterado = Math.abs(valNovo - valAnterior) > 0.01

      return {
        pdvId: pdv.id,
        codigo: pdv.codigo,
        valorAnterior: valAnterior,
        valorNovo: valNovo,
        alterado,
        motivoRateio: 'Valor extraído especificamente para este PDV no relatório',
      }
    })

    if (todosCasaram) {
      return {
        necessitaAtualizacao: detalhe.some((d) => d.alterado),
        valorAnteriorTotal: fundoAnteriorTotal,
        valorNovoTotal: fundoNovoTotal,
        diferenca,
        detalhePorPdv: detalhe,
        tipoRateio: 'detalhado_relatorio',
        mensagemAviso:
          'Fundo de caixa distribuído conforme os valores detalhados por PDV no relatório.',
      }
    }
  }

  // CASO 2: Apenas 1 PDV cadastrado na loja -> Atribuição direta
  if (pdvsParaRateio.length === 1) {
    const pdv = pdvsParaRateio[0]
    const valAnterior = Number(pdv.fundo_fixo) || 0
    const alterado = Math.abs(fundoNovoTotal - valAnterior) > 0.01

    return {
      necessitaAtualizacao: alterado,
      valorAnteriorTotal: fundoAnteriorTotal,
      valorNovoTotal: fundoNovoTotal,
      diferenca,
      detalhePorPdv: [
        {
          pdvId: pdv.id,
          codigo: pdv.codigo,
          valorAnterior: valAnterior,
          valorNovo: fundoNovoTotal,
          alterado,
          motivoRateio: 'Atualização direta no único PDV cadastrado na loja',
        },
      ],
      tipoRateio: 'direto_unico',
      mensagemAviso: `Fundo de caixa do ${pdv.codigo} atualizado diretamente com o valor do relatório.`,
    }
  }

  // CASO 3: Múltiplos PDVs e o relatório trouxe o total consolidado da loja
  // -> Distribuir igualmente entre os PDVs, ajustando eventuais centavos no primeiro PDV
  const qtdPdvs = pdvsParaRateio.length
  const parcelaBase = Math.floor((fundoNovoTotal / qtdPdvs) * 100) / 100
  let somaDistribuida = parcelaBase * qtdPdvs
  const diferencaCentavos = Math.round((fundoNovoTotal - somaDistribuida) * 100) / 100

  const detalhe: FundoPdvItemCalculado[] = pdvsParaRateio.map((pdv, index) => {
    const valAnterior = Number(pdv.fundo_fixo) || 0
    // O primeiro PDV absorve eventual arredondamento de centavos
    const valNovo =
      index === 0 ? Math.round((parcelaBase + diferencaCentavos) * 100) / 100 : parcelaBase
    const alterado = Math.abs(valNovo - valAnterior) > 0.01

    return {
      pdvId: pdv.id,
      codigo: pdv.codigo,
      valorAnterior: valAnterior,
      valorNovo: valNovo,
      alterado,
      motivoRateio: `Distribuído igualmente entre os ${qtdPdvs} PDVs ativos da loja`,
    }
  })

  return {
    necessitaAtualizacao: detalhe.some((d) => d.alterado),
    valorAnteriorTotal: fundoAnteriorTotal,
    valorNovoTotal: fundoNovoTotal,
    diferenca,
    detalhePorPdv: detalhe,
    tipoRateio: 'distribuicao_igual',
    mensagemAviso: `Relatório trouxe total consolidado da loja. O valor foi distribuído igualmente entre os ${qtdPdvs} PDVs ativos (${detalhe
      .map((d) => `${d.codigo}: R$ ${d.valorNovo.toFixed(2)}`)
      .join(
        ', ',
      )}). Caso a divisão real entre os caixas seja diferente, ajuste manualmente em Cadastros > PDVs.`,
  }
}

/**
 * Persiste a atualização do fundo fixo dos PDVs no PocketBase e registra na trilha de auditoria
 */
export async function aplicarAtualizacaoFundoPdvs(
  planejamento: PlanejamentoRateioFundo,
  loja: Loja,
  dataRelatorio?: string,
  usuarioId?: string,
): Promise<ResultadoGravacaoFundo> {
  const resultado: ResultadoGravacaoFundo = {
    sucesso: true,
    totalAtualizado: 0,
    pdvsAtualizados: [],
    auditoriasCriadas: 0,
    erros: [],
  }

  const userEfetivoId = usuarioId || pb.authStore.model?.id || ''

  for (const item of planejamento.detalhePorPdv) {
    if (!item.alterado) continue

    try {
      // 1. Atualiza registro na collection 'pdvs'
      const pdvAtualizado = await pb.collection('pdvs').update<PDV>(item.pdvId, {
        fundo_fixo: item.valorNovo,
      })
      resultado.pdvsAtualizados.push(pdvAtualizado)
      resultado.totalAtualizado++

      // 2. Registra trilha de auditoria em 'auditoria'
      try {
        if (userEfetivoId) {
          const formatBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
          const justificativa = [
            `Alteração de fundo fixo via importação do relatório do PDV.`,
            `Origem: importação do relatório.`,
            `Loja: ${loja.codigo} - ${loja.nome}.`,
            `PDV: ${item.codigo}.`,
            dataRelatorio ? `Data do relatório: ${dataRelatorio}.` : '',
            `Motivo: ${item.motivoRateio}.`,
            `Fundo total da loja: ${formatBRL(planejamento.valorAnteriorTotal)} → ${formatBRL(planejamento.valorNovoTotal)}.`,
          ]
            .filter(Boolean)
            .join(' ')

          await pb.collection('auditoria').create({
            usuario_id: userEfetivoId,
            entidade: 'pdvs',
            registro_id: item.pdvId,
            campo: 'fundo_fixo',
            valor_anterior: formatBRL(item.valorAnterior),
            valor_novo: formatBRL(item.valorNovo),
            justificativa,
          })
          resultado.auditoriasCriadas++
        }
      } catch (auditErr: any) {
        console.warn('Aviso ao registrar auditoria de fundo fixo:', auditErr)
      }
    } catch (err: any) {
      resultado.sucesso = false
      resultado.erros.push(
        `Erro ao atualizar PDV ${item.codigo}: ${err?.message || 'Falha na gravação'}`,
      )
    }
  }

  return resultado
}
