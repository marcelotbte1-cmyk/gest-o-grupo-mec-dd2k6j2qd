/**
 * Diagnóstico da estrutura real da planilha 12.METAS (5).xlsx
 * Inspeciona cada aba (L1 a L12), colunas, linhas de blocos de anos (2022 a 2026) e valores literais
 */
import * as XLSX from 'xlsx'

const URL_PLANILHA =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/12.metas-5-41744.xlsx'

export interface InspecaoAbaInfo {
  nome: string
  linhasTotal: number
  blocosAnuais: {
    ano: number
    linhaInicio: number
    linhaFim: number
    linhaCabecalho?: number
    colunasCabecalho: string[]
    amostras: { mes: string; linhaExcel: number; valores: any[] }[]
  }[]
  linhasCabecalhoGeral: { linhaExcel: number; valores: any[] }[]
}

export async function carregarWorkbookReal(): Promise<XLSX.WorkBook> {
  const res = await fetch(URL_PLANILHA)
  if (!res.ok) {
    throw new Error(`Falha HTTP ao baixar planilha (${res.status} ${res.statusText})`)
  }
  const arrayBuffer = await res.arrayBuffer()
  return XLSX.read(arrayBuffer, { type: 'array' })
}
