// Serviço do módulo Salários (Financeiro)
import pb from '@/lib/pocketbase/client'
import type {
  SalarioMensalItem,
  SalarioMensalRecord,
  StatusPagamentoExibicao,
} from '@/types/salarios'
import { statusParaExibicao, statusParaBanco } from '@/types/salarios'
import { round2 } from './salariosImportParser'

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '0').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function mapRecord(r: SalarioMensalRecord): SalarioMensalItem {
  return {
    id: r.id,
    mes_pagto: r.mes_pagto,
    registro_loja: r.registro_loja || '',
    loja_atuante: r.loja_atuante || '',
    nome: r.nome || '',
    salario_liquido: num(r.salario_liquido),
    por_fora: num(r.por_fora),
    comissoes: num(r.comissoes),
    vales: num(r.vales),
    adiantamento: num(r.adiantamento),
    decimo_terceiro: num(r.decimo_terceiro),
    vale_transporte: num(r.vale_transporte),
    cred_pingo: num(r.cred_pingo),
    alimentacao: num(r.alimentacao),
    combustivel: num(r.combustivel),
    pagamento: num(r.pagamento),
    status_pagamento: statusParaExibicao(r.status_pagamento),
    ratear_retaguarda: !!r.ratear_retaguarda,
    despesa_lancada: !!r.despesa_lancada,
    despesa_lancada_em: r.despesa_lancada_em,
    created: r.created,
    updated: r.updated,
  }
}

export async function listarSalariosMensal(mesPagto: string): Promise<SalarioMensalItem[]> {
  const recs = await pb.collection('salarios_mensal').getFullList<SalarioMensalRecord>({
    filter: pb.filter('mes_pagto = {:mes}', { mes: mesPagto }),
    sort: 'registro_loja, nome',
  })
  return recs.map(mapRecord)
}

function payloadParaBanco(
  dados: Omit<SalarioMensalItem, 'id' | 'created' | 'updated'>,
): Omit<SalarioMensalRecord, 'id' | 'created' | 'updated'> {
  return {
    ...dados,
    status_pagamento: statusParaBanco(dados.status_pagamento),
  } as Omit<SalarioMensalRecord, 'id' | 'created' | 'updated'>
}

export async function criarSalarioMensal(
  dados: Omit<SalarioMensalItem, 'id' | 'created' | 'updated'>,
): Promise<SalarioMensalItem> {
  const rec = await pb.collection('salarios_mensal').create(payloadParaBanco(dados))
  return mapRecord(rec as unknown as SalarioMensalRecord)
}

export async function atualizarSalarioMensal(
  id: string,
  dados: Partial<SalarioMensalItem>,
): Promise<SalarioMensalItem> {
  const payload: Record<string, unknown> = { ...dados }
  if (dados.status_pagamento) {
    payload.status_pagamento = statusParaBanco(dados.status_pagamento)
  }
  const rec = await pb.collection('salarios_mensal').update(id, payload)
  return mapRecord(rec as unknown as SalarioMensalRecord)
}

export async function excluirSalarioMensal(id: string): Promise<void> {
  await pb.collection('salarios_mensal').delete(id)
}

export interface LinhaImportacaoSalarios {
  mes_pagto: string
  registro_loja: string
  loja_atuante: string
  nome: string
  salario_liquido: number
  por_fora: number
  comissoes: number
  vales: number
  adiantamento: number
  decimo_terceiro: number
  vale_transporte: number
  cred_pingo: number
  alimentacao: number
  combustivel: number
}

export function chaveDe(l: {
  mes_pagto: string
  registro_loja: string
  loja_atuante: string
  nome: string
}): string {
  return [l.mes_pagto, l.registro_loja, l.loja_atuante, l.nome.trim().toLowerCase()].join('|')
}

// Importa a planilha de um mês: substitui o mês (reimportar não duplica).
// Linhas com pagamento 0,00 entram normalmente.
export async function importarSalariosMensal(
  linhas: LinhaImportacaoSalarios[],
): Promise<{ criados: number; atualizados: number; removidos: number }> {
  if (!linhas.length) throw new Error('Nenhuma linha para importar.')
  const mesPagto = linhas[0].mes_pagto
  const existentes = await listarSalariosMensal(mesPagto)
  const porChave = new Map<string, SalarioMensalItem>()
  existentes.forEach((e) => porChave.set(chaveDe(e), e))

  let criados = 0
  let atualizados = 0
  const usados = new Set<string>()

  for (const l of linhas) {
    const existente = porChave.get(chaveDe(l))
    const payload: Omit<SalarioMensalItem, 'id' | 'created' | 'updated'> = {
      mes_pagto: l.mes_pagto,
      registro_loja: l.registro_loja,
      loja_atuante: l.loja_atuante,
      nome: l.nome,
      salario_liquido: round2(l.salario_liquido),
      por_fora: round2(l.por_fora),
      comissoes: round2(l.comissoes),
      vales: round2(l.vales),
      adiantamento: round2(l.adiantamento),
      decimo_terceiro: round2(l.decimo_terceiro),
      vale_transporte: round2(l.vale_transporte),
      cred_pingo: round2(l.cred_pingo),
      alimentacao: round2(l.alimentacao),
      combustivel: round2(l.combustivel),
      pagamento: round2(l.salario_liquido + l.por_fora + l.comissoes - l.vales),
      status_pagamento: existente?.status_pagamento ?? 'Pendente',
      ratear_retaguarda: existente?.ratear_retaguarda ?? false,
      despesa_lancada: existente?.despesa_lancada ?? false,
      despesa_lancada_em: existente?.despesa_lancada_em,
    }
    if (existente) {
      await atualizarSalarioMensal(existente.id, payload)
      atualizados++
      usados.add(existente.id)
    } else {
      const novo = await criarSalarioMensal({
        ...payload,
        status_pagamento: 'Pendente',
      })
      usados.add(novo.id)
      criados++
    }
  }

  // Remove linhas do mês que saíram da planilha (nunca as já Pagas)
  let removidos = 0
  for (const e of existentes) {
    if (!usados.has(e.id) && e.status_pagamento !== 'Pago') {
      try {
        await excluirSalarioMensal(e.id)
        removidos++
      } catch {
        /* segue */
      }
    }
  }

  return { criados, atualizados, removidos }
}

export type { StatusPagamentoExibicao }
