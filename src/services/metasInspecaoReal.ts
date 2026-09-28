import * as XLSX from 'xlsx'

export async function inspecionarTudo() {
  const url =
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/12.metas-5-41744.xlsx'
  const res = await fetch(url)
  const arrayBuffer = await res.arrayBuffer()
  const wb = XLSX.read(arrayBuffer, { type: 'array' })

  const relatorio: any = {}
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    relatorio[name] = rows.slice(0, 60)
  }
  return { relatorio, wb }
}
