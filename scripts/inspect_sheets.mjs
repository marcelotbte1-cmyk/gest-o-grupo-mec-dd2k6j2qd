import XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

async function run() {
  console.log('Baixando arquivo...')
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  const buf = await res.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  console.log('Abas encontradas:', wb.SheetNames)

  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name]
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
    console.log(`\n=== ABA: ${name} (total linhas: ${rows.length}) ===`)
    for (let i = 0; i < Math.min(rows.length, 12); i++) {
      console.log(`Row ${i}:`, JSON.stringify(rows[i].slice(0, 10)))
    }
  }
}

run().catch(console.error)
