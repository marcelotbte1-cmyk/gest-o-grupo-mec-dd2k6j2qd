// Tipos e cálculos do módulo Salários (Financeiro)

export type SalarioStatusPagamento = 'pendente' | 'agendado' | 'pago'

export type StatusPagamentoExibicao = 'Pendente' | 'Agendado' | 'Pago'

// Registro cru da coleção salarios_mensal (PocketBase) — como volta da API
export interface SalarioMensalRecord {
  id: string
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
  pagamento: number
  status_pagamento: SalarioStatusPagamento
  ratear_retaguarda: boolean
  despesa_lancada: boolean
  despesa_lancada_em?: string
  created: string
  updated: string
  collectionId?: string
  collectionName?: string
}

// Item normalizado usado pela página (status já em forma de exibição)
export interface SalarioMensalItem {
  id: string
  mes_pagto: string // 'yyyy-mm'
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
  pagamento: number
  status_pagamento: StatusPagamentoExibicao
  ratear_retaguarda: boolean
  despesa_lancada: boolean
  despesa_lancada_em?: string
  created?: string
  updated?: string
}

export function statusParaExibicao(s?: string): StatusPagamentoExibicao {
  const v = (s || 'pendente').toLowerCase()
  if (v === 'pago') return 'Pago'
  if (v === 'agendado') return 'Agendado'
  return 'Pendente'
}

export function statusParaBanco(s: StatusPagamentoExibicao): SalarioStatusPagamento {
  const v = s.toLowerCase()
  if (v === 'pago') return 'pago'
  if (v === 'agendado') return 'agendado'
  return 'pendente'
}

export const RUBRICAS_SALARIOS = [
  'Salários',
  'Vale Transporte',
  'Alimentação',
  'Aux Combustível',
  '13º Salário',
] as const

export type RubricaSalarios = (typeof RUBRICAS_SALARIOS)[number]

export interface SalarioDespesaLinha {
  loja: string // código normalizado ('L01'…, 'ESCRITÓRIO')
  rubrica: RubricaSalarios
  valor: number
}

// Divide um total em partes iguais sem perder centavos
export function dividirCentavos(total: number, partes: number): number[] {
  if (partes <= 0) return []
  const centavos = Math.round(total * 100)
  const base = Math.floor(centavos / partes)
  const resto = centavos - base * partes
  return Array.from({ length: partes }, (_, i) => (base + (i < resto ? 1 : 0)) / 100)
}

function totalDespesa(item: SalarioMensalItem): number {
  return Number(
    (
      (item.pagamento || 0) +
      (item.vale_transporte || 0) +
      (item.cred_pingo || 0) +
      (item.alimentacao || 0) +
      (item.combustivel || 0) +
      (item.decimo_terceiro || 0)
    ).toFixed(2),
  )
}

// Monta as linhas de despesa de um lançamento de salário:
// - pagamento vai para a LOJA DE REGISTRO (rubrica Salários)
// - VT / (Cred Pingo + Alimentação) / Combustível / 13º vão para a LOJA ATUANTE
// - ratear_retaguarda = true divide o TOTAL da linha igualmente entre as lojas
//   do rateio (retaguarda diluída), com a diferença de centavos na última
export function montarDespesasLinha(
  item: SalarioMensalItem,
  lojasRateio: string[] = [], // códigos das lojas que dividem o ESCRITÓRIO
): SalarioDespesaLinha[] {
  const lojaRegistro = (item.registro_loja || '').trim().toUpperCase()
  const lojaAtuante = (item.loja_atuante || item.registro_loja || '').trim().toUpperCase()
  const linhas: SalarioDespesaLinha[] = []

  const empurra = (loja: string, rubrica: RubricaSalarios, valor: number) => {
    if (!loja || !valor) return
    linhas.push({ loja, rubrica, valor: Number(valor.toFixed(2)) })
  }

  if (item.ratear_retaguarda && lojasRateio.length > 0) {
    const partes = dividirCentavos(totalDespesa(item), lojasRateio.length)
    lojasRateio.forEach((loja, idx) => {
      empurra(loja, 'Salários', partes[idx])
    })
    return linhas
  }

  empurra(lojaRegistro, 'Salários', item.pagamento || 0)
  empurra(lojaAtuante, 'Vale Transporte', item.vale_transporte || 0)
  // Cred Pingo soma na rubrica Alimentação
  empurra(lojaAtuante, 'Alimentação', (item.cred_pingo || 0) + (item.alimentacao || 0))
  empurra(lojaAtuante, 'Aux Combustível', item.combustivel || 0)
  empurra(lojaAtuante, '13º Salário', item.decimo_terceiro || 0)
  return linhas
}
