import pb from '@/lib/pocketbase/client'
import { Colaborador, ContratoTrabalho } from '@/types'
import { calcularStatusContrato } from '@/lib/contratos'
import { derivarStatusColaborador } from '@/services/rh'
import { limparCpf } from '@/lib/capitalizacao'

export interface IndicadoresRHData {
  qtdeAtivos: number
  qtdePrimeiraExperiencia: number
  qtdeSegundaExperiencia: number
  qtdeFeriasNaData: number
  qtdeFolgaNaData: number
  qtdeCadastrosIncompletos: number
}

/**
 * Verifica campos obrigatórios do cadastro do colaborador e retorna lista de pendências.
 * Campos: CPF (inválido se limpo ≠ 11 dígitos), Cargo (cargo_id), Loja Atuante (loja_atuante_id),
 * Loja Registro (loja_registro_id), Data de Admissão (data_admissao), Data de Nascimento (data_nascimento),
 * Contato/Celular (celular ou email).
 */
export function obterCamposIncompletos(colaborador: Colaborador): string[] {
  const faltantes: string[] = []

  const cpfLimpo = limparCpf(colaborador.cpf || '')
  if (!cpfLimpo || cpfLimpo.length !== 11) {
    faltantes.push('CPF')
  }

  if (!colaborador.cargo_id && !colaborador.expand?.cargo_id) {
    faltantes.push('Cargo')
  }

  if (!colaborador.loja_atuante_id && !colaborador.expand?.loja_atuante_id) {
    faltantes.push('Loja Atuante')
  }

  if (!colaborador.loja_registro_id && !colaborador.expand?.loja_registro_id) {
    faltantes.push('Loja Registro')
  }

  if (!colaborador.data_admissao) {
    faltantes.push('Data de Admissão')
  }

  if (!colaborador.data_nascimento) {
    faltantes.push('Data de Nascimento')
  }

  const temContato = Boolean(
    (colaborador.celular && colaborador.celular.trim().length > 0) ||
    (colaborador.email && colaborador.email.trim().length > 0),
  )
  if (!temContato) {
    faltantes.push('Contato/Celular')
  }

  return faltantes
}

/**
 * Obtém os IDs dos colaboradores ativos que estão de férias na data de referência (hoje por padrão).
 * Considera ferias_periodos com status != 'Cancelado' e períodos 1, 2 ou 3 em gozo.
 */
export async function buscarIdsColaboradoresEmFerias(dataIso?: string): Promise<Set<string>> {
  const hoje = dataIso ? dataIso.substring(0, 10) : new Date().toISOString().substring(0, 10)
  const idsFerias = new Set<string>()

  // Consulta isolada em try/catch próprio que NUNCA bloqueia outras telas ou carregamento
  try {
    const registros = await pb.collection('ferias_periodos').getFullList<{
      colaborador_id: string
      situacao?: string
      periodo1_inicio?: string
      periodo1_fim?: string
      periodo2_inicio?: string
      periodo2_fim?: string
      periodo3_inicio?: string
      periodo3_fim?: string
    }>({
      filter: "situacao != 'Cancelado'",
    })

    for (const r of registros) {
      if (!r.colaborador_id) continue
      const p1Ini = r.periodo1_inicio ? r.periodo1_inicio.substring(0, 10) : null
      const p1Fim = r.periodo1_fim ? r.periodo1_fim.substring(0, 10) : null
      const p2Ini = r.periodo2_inicio ? r.periodo2_inicio.substring(0, 10) : null
      const p2Fim = r.periodo2_fim ? r.periodo2_fim.substring(0, 10) : null
      const p3Ini = r.periodo3_inicio ? r.periodo3_inicio.substring(0, 10) : null
      const p3Fim = r.periodo3_fim ? r.periodo3_fim.substring(0, 10) : null

      const emGozo1 = Boolean(p1Ini && p1Fim && hoje >= p1Ini && hoje <= p1Fim)
      const emGozo2 = Boolean(p2Ini && p2Fim && hoje >= p2Ini && hoje <= p2Fim)
      const emGozo3 = Boolean(p3Ini && p3Fim && hoje >= p3Ini && hoje <= p3Fim)

      if (emGozo1 || emGozo2 || emGozo3) {
        idsFerias.add(r.colaborador_id)
      }
    }
  } catch (err) {
    console.warn('Consulta a ferias_periodos ignorada com segurança:', err)
  }

  return idsFerias
}

/**
 * Obtém os IDs dos colaboradores que estão de folga na data de referência (hoje por padrão).
 * Via fluxo nativo da folha de ponto — ponto_lancamentos_diarios com data == hoje e (eh_folga == true ou tipo_dia == 'folga').
 * Como ponto_lancamentos_diarios tem folha_id, cruzamos com ponto_folhas para obter colaborador_id.
 */
export async function buscarIdsColaboradoresDeFolga(dataIso?: string): Promise<Set<string>> {
  const hoje = dataIso ? dataIso.substring(0, 10) : new Date().toISOString().substring(0, 10)
  const idsFolga = new Set<string>()

  try {
    // Buscar lançamentos diários marcados como folga na data de hoje (suporta formato ISO e 'YYYY-MM-DD')
    const lancamentos = await pb.collection('ponto_lancamentos_diarios').getFullList<{
      id: string
      folha_id: string
      data: string
      eh_folga?: boolean
      tipo_dia?: string
      expand?: {
        folha_id?: {
          id: string
          colaborador_id: string
        }
      }
    }>({
      filter: `data ~ '${hoje}' && (eh_folga = true || tipo_dia = 'folga')`,
      expand: 'folha_id',
    })

    const folhaIdsPendentes = new Set<string>()

    for (const l of lancamentos) {
      // Valida que a data coincide exatamente com a data alvo YYYY-MM-DD
      const dataLancamento = (l.data || '').substring(0, 10)
      if (dataLancamento && dataLancamento !== hoje) {
        continue
      }

      if (l.expand?.folha_id?.colaborador_id) {
        idsFolga.add(l.expand.folha_id.colaborador_id)
      } else if (l.folha_id) {
        folhaIdsPendentes.add(l.folha_id)
      }
    }

    if (folhaIdsPendentes.size > 0) {
      // Buscar as folhas para obter os colaborador_id faltantes em lotes de 50
      const folhaIdsArr = Array.from(folhaIdsPendentes)
      const chunkSize = 50
      for (let i = 0; i < folhaIdsArr.length; i += chunkSize) {
        const chunk = folhaIdsArr.slice(i, i + chunkSize)
        const filterStr = chunk.map((id) => `id = '${id}'`).join(' || ')
        const folhas = await pb.collection('ponto_folhas').getFullList<{
          id: string
          colaborador_id: string
        }>({
          filter: filterStr,
        })
        for (const f of folhas) {
          if (f.colaborador_id) {
            idsFolga.add(f.colaborador_id)
          }
        }
      }
    }
  } catch (err) {
    console.error('Erro ao buscar folgas do ponto diário para indicadores RH:', err)
  }

  return idsFolga
}

/**
 * Calcula os indicadores completos de colaboradores do RH com base na lista de colaboradores,
 * mapa de contratos e conjuntos de colaboradores em férias e folga na data.
 */
export function calcularIndicadoresColaboradores(
  colaboradores: Colaborador[],
  contratosMap: Map<string, ContratoTrabalho>,
  idsFeriasNaData: Set<string>,
  idsFolgaNaData: Set<string>,
): IndicadoresRHData {
  let qtdeAtivos = 0
  let qtdePrimeiraExperiencia = 0
  let qtdeSegundaExperiencia = 0
  let qtdeFeriasNaData = 0
  let qtdeFolgaNaData = 0
  let qtdeCadastrosIncompletos = 0

  for (const c of colaboradores) {
    const contrato = contratosMap.get(c.id)
    const statusUnificado = derivarStatusColaborador(c, contrato)
    const isAtivo = statusUnificado.situacao === 'Ativo' && !statusUnificado.isInativo

    if (isAtivo) {
      qtdeAtivos++

      // Cadastro incompleto: colaboradores ativos com pendências obrigatórias
      const pendencias = obterCamposIncompletos(c)
      if (pendencias.length > 0) {
        qtdeCadastrosIncompletos++
      }

      const statusContrato = calcularStatusContrato(contrato, c)
      // Aceita tanto a chave interna ('1a_prorrogacao' / '2a_prorrogacao') quanto rótulos por extenso
      const fase = statusContrato.faseExperiencia as string | undefined
      if (fase === '1a_prorrogacao' || fase === '1ª Experiência') {
        qtdePrimeiraExperiencia++
      } else if (fase === '2a_prorrogacao' || fase === '2ª Experiência') {
        qtdeSegundaExperiencia++
      }

      if (idsFeriasNaData.has(c.id)) {
        qtdeFeriasNaData++
      }

      if (idsFolgaNaData.has(c.id)) {
        qtdeFolgaNaData++
      }
    }
  }

  return {
    qtdeAtivos,
    qtdePrimeiraExperiencia,
    qtdeSegundaExperiencia,
    qtdeFeriasNaData,
    qtdeFolgaNaData,
    qtdeCadastrosIncompletos,
  }
}
