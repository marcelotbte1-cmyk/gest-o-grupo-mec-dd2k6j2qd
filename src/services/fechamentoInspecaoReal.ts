export interface InspecaoFechamentoResult {
  sucesso: boolean
  descricao: string
}

export function inspecionarFechamento(): InspecaoFechamentoResult {
  return {
    sucesso: true,
    descricao: 'Inspeção de fechamento operacional Cacau Show e Master Retail',
  }
}
