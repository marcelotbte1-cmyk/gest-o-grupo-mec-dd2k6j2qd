import * as XLSX from 'xlsx'

export const URLS = {
  ifood:
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-948e3.xlsx',
  cielo:
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-3d467.xlsx',
  alelo:
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-226fe.xlsx',
}

export async function inspecionarConciliacao(nome: keyof typeof URLS) {
  const url = URLS[nome]
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Falha download ${nome}: status ${res.status}`)
  }
  const ab = await res.arrayBuffer()
  const wb = XLSX.read(ab, { type: 'array' })
  const sheets: Record<string, any[]> = {}
  for (const s of wb.SheetNames) {
    const ws = wb.Sheets[s]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    sheets[s] = rows.slice(0, 30)
  }
  return { sheetNames: wb.SheetNames, sheets }
}

export async function chamarInspectBackend(key = 'ifood') {
  const { default: pb } = await import('@/lib/pocketbase/client')
  return await pb.send('/backend/v1/custom-inspect?key=' + key, { method: 'GET' })
}
