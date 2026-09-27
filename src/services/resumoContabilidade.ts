import pb from '@/lib/pocketbase/client'
import {
  RhResumoContabilidade,
  ItemResumoContabilidade,
  StatusResumoContabilidade,
  PontoFolha,
  PontoLancamentoDiario,
  Colaborador,
  Loja,
} from '@/types'
import { listColaboradores } from '@/services/rh'
import {
  listPoliticasLojaPerfil,
  listBeneficiosPadraoPorPolitica,
} from '@/services/politicaSalarial'
import { obterFeriadosMoveisAno, FERIADOS_NACIONAIS_FIXOS } from '@/lib/pontoCalculos'

// ==========================================
// SERVIÇOS DO RESUMO PARA CONTABILIDADE
// ==========================================

export interface ObterOuCriarResumoParams {
  lojaId: string
  competenciaAno: number
  competenciaMes: number
}

/**
 * Conta os feriados nacionais ocorridos em um mês/ano específico
 */
export function contarFeriadosNoMes(ano: number, mes: number): number {
  const mesFormatado = String(mes).padStart(2, '0')
  const moveis = obterFeriadosMoveisAno(ano)

  let contagem = 0
  // Fixos: chaves no formato 'MM-DD'
  for (const mmdd of Object.keys(FERIADOS_NACIONAIS_FIXOS)) {
    if (mmdd.startsWith(`${mesFormatado}-`)) {
      contagem++
    }
  }
  // Móveis: chaves no formato 'YYYY-MM-DD'
  for (const dataIso of Object.keys(moveis)) {
    const partes = dataIso.split('-') // [yyyy, mm, dd]
    if (partes[1] === mesFormatado) {
      contagem++
    }
  }
  return contagem
}

/**
 * Busca o resumo contábil para uma loja e competência específica
 */
export async function buscarResumoContabilidade(
  lojaId: string,
  competenciaAno: number,
  competenciaMes: number,
): Promise<RhResumoContabilidade | null> {
  try {
    const res = await pb
      .collection('rh_resumo_contabilidade')
      .getFirstListItem<RhResumoContabilidade>(
        `loja_id = "${lojaId}" && competencia_ano = ${competenciaAno} && competencia_mes = ${competenciaMes}`,
        {
          expand: 'loja_id,fechado_por_id',
        },
      )
    return res
  } catch (err: any) {
    if (err?.status === 404) return null
    console.warn('Erro ao buscar resumo de contabilidade:', err)
    return null
  }
}

/**
 * Lista todos os resumos de contabilidade existentes para histórico/re-download
 */
export async function listarHistoricoResumos(lojaId?: string): Promise<RhResumoContabilidade[]> {
  try {
    const filter = lojaId && lojaId !== 'all' ? `loja_id = "${lojaId}"` : undefined
    return await pb.collection('rh_resumo_contabilidade').getFullList<RhResumoContabilidade>({
      filter,
      sort: '-competencia_ano,-competencia_mes,-created',
      expand: 'loja_id,fechado_por_id',
    })
  } catch (err) {
    console.warn('Erro ao listar histórico de resumos contábeis:', err)
    return []
  }
}

/**
 * Gera os itens pré-preenchidos a partir das bases ativas:
 * - Colaboradores com vínculo na loja (loja de registro ou atuante)
 * - Folhas de ponto fechadas/conferidas da competência para apuração de faltas, atestados e horas extras
 * - Políticas salariais da loja/perfil para VR, Auxílio Combustível, VT e Salário Base
 * - Feriados nacionais do calendário
 */
export async function gerarItensSugeridos(
  lojaId: string,
  ano: number,
  mes: number,
): Promise<ItemResumoContabilidade[]> {
  // 1. Obter colaboradores ativos da loja
  const colaboradores = await listColaboradores({
    lojaId,
    situacao: 'Ativo',
  })

  // 2. Obter folhas de ponto da competência para esta loja
  const folhas = await pb
    .collection('ponto_folhas')
    .getFullList<PontoFolha>({
      filter: `loja_atuante_id = "${lojaId}" && competencia_ano = ${ano} && competencia_mes = ${mes}`,
    })
    .catch(() => [] as PontoFolha[])

  // Mapear folha por colaborador
  const folhaPorColab = new Map<string, PontoFolha>()
  for (const f of folhas) {
    folhaPorColab.set(f.colaborador_id, f)
  }

  // Obter lançamentos diários das folhas encontradas para contagem apurada
  const lancamentosPorFolha = new Map<string, PontoLancamentoDiario[]>()
  if (folhas.length > 0) {
    const folhaIds = folhas.map((f) => f.id)
    // Busca em lote ou por folha
    await Promise.all(
      folhaIds.map(async (fId) => {
        try {
          const l = await pb
            .collection('ponto_lancamentos_diarios')
            .getFullList<PontoLancamentoDiario>({
              filter: `folha_id = "${fId}"`,
            })
          lancamentosPorFolha.set(fId, l)
        } catch (_) {
          lancamentosPorFolha.set(fId, [])
        }
      }),
    )
  }

  // 3. Obter políticas da loja
  const politicasLoja = await listPoliticasLojaPerfil(lojaId).catch(() => [])

  // 4. Feriados no mês
  const qtdFeriados = contarFeriadosNoMes(ano, mes)

  // 5. Montar itens
  const itens: ItemResumoContabilidade[] = []

  for (const colab of colaboradores) {
    const folha = folhaPorColab.get(colab.id)
    const lancs = folha ? lancamentosPorFolha.get(folha.id) || [] : []

    let diasAtestado = 0
    let diasFalta = 0
    let horasExtras60Minutos = 0
    let horasExtras100Minutos = 0

    if (lancs.length > 0) {
      for (const dia of lancs) {
        if (dia.tipo_dia === 'falta_justificada') {
          diasAtestado += dia.atestado_dias || 1
        } else if (dia.tipo_dia === 'falta_injustificada') {
          diasFalta += 1
        }

        // Horas extras apuradas
        const credito = dia.credito_minutos || 0
        if (credito > 0) {
          if (dia.banco_tipo === 'feriado') {
            horasExtras100Minutos += credito
          } else {
            horasExtras60Minutos += credito
          }
        }
      }
    } else if (folha) {
      // Se não temos lançamentos detalhados mas temos o saldo positivo na folha
      if ((folha.saldo_normal_minutos || 0) > 0) {
        horasExtras60Minutos = folha.saldo_normal_minutos
      }
      if ((folha.saldo_feriado_minutos || 0) > 0) {
        horasExtras100Minutos = folha.saldo_feriado_minutos
      }
    }

    // Tentar localizar política correspondente
    const cargoNome = colab.expand?.cargo_id?.nome || ''
    const politica = politicasLoja.find(
      (p) =>
        p.perfil_nome?.toLowerCase() === cargoNome.toLowerCase() ||
        p.perfil_chave?.toLowerCase() === cargoNome.toLowerCase(),
    )

    const colabAny = colab as any
    const salarioBase =
      colabAny.salario_base || politica?.piso_salarial_8h || politica?.piso_salarial_6h || 0

    // Benefícios padrão da política
    let vrValor = 0
    let auxCombustivel = 0
    let vtValor = 0
    let vtPerc = 6 // CLT 6% padrão

    if (politica) {
      const benPadrao = await listBeneficiosPadraoPorPolitica(politica.id).catch(() => [])
      for (const b of benPadrao) {
        const cod = b.expand?.beneficio_tipo_id?.codigo?.toUpperCase() || ''
        const val = b.valor || 0
        if (cod.includes('VR') || cod.includes('REFEICAO') || cod.includes('ALIMENTACAO')) {
          vrValor = val
        } else if (cod.includes('COMBUSTIVEL') || cod.includes('TRANSPORTE_PROP')) {
          auxCombustivel = val
        } else if (cod.includes('VT') || cod.includes('VALE_TRANSPORTE')) {
          vtValor = val
        }
      }
    }

    // Calcular VT líquido inicial
    const vtLiquido = Math.round(vtValor * (vtPerc / 100) * 100) / 100

    itens.push({
      colaborador_id: colab.id,
      colaborador_nome: colab.nome_completo,
      cpf: colab.cpf || '',
      cargo_id: colab.cargo_id || '',
      cargo_nome: colab.expand?.cargo_id?.nome || 'Não informado',
      loja_registro_id: colab.loja_registro_id || '',
      loja_registro_nome: colab.expand?.loja_registro_id?.nome || '',
      loja_atuante_id: colab.loja_atuante_id || '',
      loja_atuante_nome: colab.expand?.loja_atuante_id?.nome || '',
      salario_base: salarioBase,
      dias_atestado: diasAtestado,
      dias_falta: diasFalta,
      horas_extras_60_minutos: horasExtras60Minutos,
      horas_extras_100_minutos: horasExtras100Minutos,
      ferias_inicio: '',
      ferias_fim: '',
      feriados_no_mes: qtdFeriados,
      vr_valor: vrValor,
      auxilio_combustivel_valor: auxCombustivel,
      vt_valor: vtValor,
      vt_percentual_desconto: vtPerc,
      vt_liquido: vtLiquido,
      observacoes: '',
    })
  }

  return itens
}

/**
 * Salva rascunho ou cria o registro do Resumo Contábil
 */
export async function salvarRascunhoResumo(dados: {
  id?: string
  lojaId: string
  competenciaAno: number
  competenciaMes: number
  itens: ItemResumoContabilidade[]
}): Promise<RhResumoContabilidade> {
  const payload = {
    loja_id: dados.lojaId,
    competencia_ano: dados.competenciaAno,
    competencia_mes: dados.competenciaMes,
    status: 'Aberto' as StatusResumoContabilidade,
    itens: dados.itens,
  }

  if (dados.id) {
    return await pb
      .collection('rh_resumo_contabilidade')
      .update<RhResumoContabilidade>(dados.id, payload, {
        expand: 'loja_id,fechado_por_id',
      })
  }

  // Tenta achar existente ou criar
  const existente = await buscarResumoContabilidade(
    dados.lojaId,
    dados.competenciaAno,
    dados.competenciaMes,
  )
  if (existente) {
    return await pb
      .collection('rh_resumo_contabilidade')
      .update<RhResumoContabilidade>(existente.id, payload, {
        expand: 'loja_id,fechado_por_id',
      })
  }

  return await pb.collection('rh_resumo_contabilidade').create<RhResumoContabilidade>(payload, {
    expand: 'loja_id,fechado_por_id',
  })
}

/**
 * Fecha o resumo da competência (trava edição, marca status Fechado e registra auditoria)
 */
export async function fecharResumoContabilidade(dados: {
  id: string
  usuarioId: string
  usuarioNome: string
  lojaNome: string
  competenciaAno: number
  competenciaMes: number
  itens: ItemResumoContabilidade[]
}): Promise<RhResumoContabilidade> {
  const agoraIso = new Date().toISOString()

  const res = await pb.collection('rh_resumo_contabilidade').update<RhResumoContabilidade>(
    dados.id,
    {
      status: 'Fechado' as StatusResumoContabilidade,
      fechado_por_id: dados.usuarioId,
      fechado_em: agoraIso,
      itens: dados.itens,
    },
    {
      expand: 'loja_id,fechado_por_id',
    },
  )

  // Auditoria
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'rh_resumo_contabilidade',
      registro_id: dados.id,
      campo: 'FECHAMENTO RESUMO CONTABILIDADE',
      valor_anterior: JSON.stringify({ status: 'Aberto' }),
      valor_novo: JSON.stringify({
        status: 'Fechado',
        fechado_em: agoraIso,
        total_itens: dados.itens.length,
      }),
      justificativa: `Resumo Contábil da loja ${dados.lojaNome} (${dados.competenciaMes}/${dados.competenciaAno}) FECHADO por ${dados.usuarioNome}.`,
    })
  } catch (errAuditoria) {
    console.warn('Falha ao gravar auditoria do resumo contábil:', errAuditoria)
  }

  return res
}

/**
 * Reabre o resumo contábil (apenas Administrador / Financeiro autorizado)
 */
export async function reabrirResumoContabilidade(dados: {
  id: string
  usuarioId: string
  usuarioNome: string
  justificativa: string
}): Promise<RhResumoContabilidade> {
  const res = await pb.collection('rh_resumo_contabilidade').update<RhResumoContabilidade>(
    dados.id,
    {
      status: 'Aberto' as StatusResumoContabilidade,
      fechado_por_id: null,
      fechado_em: null,
    },
    {
      expand: 'loja_id,fechado_por_id',
    },
  )

  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'rh_resumo_contabilidade',
      registro_id: dados.id,
      campo: 'REABERTURA RESUMO CONTABILIDADE',
      valor_anterior: JSON.stringify({ status: 'Fechado' }),
      valor_novo: JSON.stringify({ status: 'Aberto' }),
      justificativa: `Resumo Contábil reaberto por ${dados.usuarioNome}. Motivo: ${dados.justificativa || 'Reabertura autorizada'}`,
    })
  } catch (err) {
    console.warn('Falha na auditoria de reabertura do resumo contábil:', err)
  }

  return res
}

/**
 * Exporta os itens para CSV com formatação brasileira (ponto-e-vírgula e números com vírgula)
 */
export function exportarResumoCsv(
  resumo: RhResumoContabilidade,
  itens: ItemResumoContabilidade[],
  lojaNome: string,
): void {
  const cabecalhos = [
    'Colaborador',
    'CPF',
    'Cargo',
    'Loja Registro',
    'Loja Atuante',
    'Salário Base (R$)',
    'Dias Atestado',
    'Dias Falta',
    'HE 60% (horas)',
    'HE 100% (horas)',
    'Férias Início',
    'Férias Fim',
    'Feriados no Mês',
    'VR (R$)',
    'Aux. Combustível (R$)',
    'VT Valor (R$)',
    '% Desc. VT',
    'VT Líquido (R$)',
    'Observações',
  ]

  const formatarMoeda = (val?: number) => {
    if (val === undefined || val === null || isNaN(val)) return '0,00'
    return val.toFixed(2).replace('.', ',')
  }

  const formatarHorasMinutos = (min?: number) => {
    if (!min) return '00:00'
    const h = Math.floor(min / 60)
    const m = Math.abs(min % 60)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  }

  const linhas = itens.map((it) => [
    `"${(it.colaborador_nome || '').replace(/"/g, '""')}"`,
    `"${it.cpf || ''}"`,
    `"${(it.cargo_nome || '').replace(/"/g, '""')}"`,
    `"${(it.loja_registro_nome || '').replace(/"/g, '""')}"`,
    `"${(it.loja_atuante_nome || '').replace(/"/g, '""')}"`,
    `"${formatarMoeda(it.salario_base)}"`,
    it.dias_atestado ?? 0,
    it.dias_falta ?? 0,
    `"${formatarHorasMinutos(it.horas_extras_60_minutos)}"`,
    `"${formatarHorasMinutos(it.horas_extras_100_minutos)}"`,
    `"${it.ferias_inicio || ''}"`,
    `"${it.ferias_fim || ''}"`,
    it.feriados_no_mes ?? 0,
    `"${formatarMoeda(it.vr_valor)}"`,
    `"${formatarMoeda(it.auxilio_combustivel_valor)}"`,
    `"${formatarMoeda(it.vt_valor)}"`,
    `"${formatarMoeda(it.vt_percentual_desconto)}"`,
    `"${formatarMoeda(it.vt_liquido)}"`,
    `"${(it.observacoes || '').replace(/"/g, '""')}"`,
  ])

  const conteudo = [cabecalhos.join(';'), ...linhas.map((l) => l.join(';'))].join('\r\n')
  const blob = new Blob(['\uFEFF' + conteudo], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const nomeArquivo = `Resumo_Contabilidade_${lojaNome.replace(/[^a-zA-Z0-9]/g, '_')}_${String(resumo.competencia_mes).padStart(2, '0')}_${resumo.competencia_ano}.csv`
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
