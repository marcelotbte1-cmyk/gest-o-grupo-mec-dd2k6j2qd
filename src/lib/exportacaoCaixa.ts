import * as XLSX from 'xlsx'

/** Uma linha = um lançamento (histórico bruto, sem consolidar por fornecedor/dia). */
export interface LinhaExportacaoCaixa {
  data: string
  descricao: string
  entrada: number | null
  saida: number | null
  saldo: number | null
  pagamentoAuditoria: string
  extras: Record<string, string | number>
}

export interface TotaisExportacaoCaixa {
  entradas: number
  saidas: number
  saldo: number
  /** Linha informativa extra no rodapé (ex.: pagos vs a pagar no PIX Fornecedor). */
  linhaExtra?: string
}

export interface OpcoesExportacaoCaixa {
  tela: 'caixinha' | 'fornecedor' | 'pix-fornecedor'
  nomeLoja: string
  competencia: string
  cabecalhos: string[]
  linhas: LinhaExportacaoCaixa[]
  totais: TotaisExportacaoCaixa
}

const largurasBase: Record<string, number> = {
  Data: 12,
  'Descrição/Fornecedor': 44,
  Entrada: 14,
  Saída: 14,
  Saldo: 14,
  'Pagamento/Auditoria': 24,
}

function larguraDaColuna(rotulo: string, celulas: (string | number | null)[]): number {
  if (largurasBase[rotulo]) return largurasBase[rotulo]
  let maior = rotulo.length
  celulas.forEach((v) => {
    const t = String(v ?? '')
    if (t.length > maior) maior = t.length
  })
  return Math.min(48, Math.max(10, maior + 2))
}

/** Gera e baixa o XLSX: 1 lançamento por linha + rodapé de totais. Nome: tela-loja-mês.xlsx */
export function exportarPlanilhaCaixa(opts: OpcoesExportacaoCaixa): string {
  const { tela, nomeLoja, competencia, cabecalhos, linhas, totais } = opts

  const aoa: (string | number | null)[][] = [cabecalhos]
  linhas.forEach((l) => {
    aoa.push([
      l.data,
      l.descricao,
      l.entrada == null ? null : Number(l.entrada.toFixed(2)),
      l.saida == null ? null : Number(l.saida.toFixed(2)),
      l.saldo == null ? null : Number(l.saldo.toFixed(2)),
      l.pagamentoAuditoria,
      ...cabecalhos.slice(6).map((c) => l.extras[c] ?? ''),
    ])
  })
  aoa.push([])
  aoa.push([
    'TOTAIS',
    '',
    Number(totais.entradas.toFixed(2)),
    Number(totais.saidas.toFixed(2)),
    Number(totais.saldo.toFixed(2)),
  ])
  if (totais.linhaExtra) {
    aoa.push([totais.linhaExtra])
  }

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = cabecalhos.map((rotulo, i) => ({
    wch: larguraDaColuna(
      rotulo,
      aoa.map((linha) => linha[i]),
    ),
  }))
  XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos')

  const nomeArquivo = `${tela}-${nomeLoja}-${competencia}.xlsx`
  XLSX.writeFile(wb, nomeArquivo)
  return nomeArquivo
}

/** Normaliza a loja para o nome do arquivo (ex.: 'Loja 06' → L06). */
export function parteLojaNoArquivo(nomeLoja: string | null | undefined): string {
  return (
    (nomeLoja || '')
      .replace(/^Loja\s*/i, 'L')
      .replace(/[^\w-]+/g, '')
      .trim() || 'loja'
  )
}
