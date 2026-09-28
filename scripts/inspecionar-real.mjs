// Script para inspeção estrutural da planilha real
// Lê o buffer via HTTP direto do endpoint do backend ou Supabase
import * as XLSX from 'xlsx'

async function inspecionar() {
  const url =
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/12.metas-5-41744.xlsx'
  const res = await fetch(url)
  const arrayBuffer = await res.arrayBuffer()
  const wb = XLSX.read(arrayBuffer, { type: 'array' })

  console.log('--- ABAS DO WORKBOOK ---')
  console.log(wb.SheetNames)

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    console.log(`\n=================== ABA: ${name} (${rows.length} linhas) ===================`)
    // Mostra as primeiras 120 linhas e linhas onde aparece ano ou texto relevante
    for (let i = 0; i < Math.min(rows.length, 120); i++) {
      const r = rows[i]
      const rStr = JSON.stringify(r)
      // Se linha tem dados
      if (r.some((c) => c !== '')) {
        console.log(`[L${i + 1} / idx ${i}]`, rStr)
      }
    }
  }
}

inspecionar().catch(console.error)
