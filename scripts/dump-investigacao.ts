import https from 'https'
import fs from 'fs'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
const dest = '/tmp/planilha.xlsx'

function download() {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest)
    https
      .get(url, (res) => {
        res.pipe(file)
        file.on('finish', () => {
          file.close(resolve)
        })
      })
      .on('error', (err) => {
        fs.unlink(dest, () => {})
        reject(err)
      })
  })
}

async function run() {
  console.log('Downloading...')
  await download()
  console.log('Downloaded. Parsing...')
  const wb = XLSX.readFile(dest, { cellStyles: true })
  console.log('Sheets:', wb.SheetNames)

  for (const sheetName of ['DESPESAS - L3', 'DESPESAS - L6', 'DESPESAS - L11']) {
    console.log(`\n=================== ${sheetName} ===================`)
    const sheet = wb.Sheets[sheetName]
    if (!sheet) {
      console.log('Sheet not found!')
      continue
    }

    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:Z100')
    console.log('Range:', sheet['!ref'])

    // Read rows
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as any[][]

    // Find header
    let headerRowIdx = -1
    for (let r = 0; r < Math.min(rows.length, 20); r++) {
      const row = rows[r]
      if (!row) continue
      const txt = row.map((c) => String(c || '').toLowerCase()).join(' ')
      if (txt.includes('grupo') || txt.includes('despesa') || txt.includes('jan')) {
        headerRowIdx = r
        console.log(`Header at row ${r}:`, row.slice(0, 15))
        break
      }
    }

    // Dump lines
    for (let r = headerRowIdx; r < rows.length; r++) {
      const row = rows[r]
      if (!row) continue
      const cell0 = row[0]
      const cell1 = row[1]
      const cell2 = row[2]

      const cObj0 = sheet[XLSX.utils.encode_cell({ r, c: 0 })]
      const cObj1 = sheet[XLSX.utils.encode_cell({ r, c: 1 })]
      const s0 = cObj0?.s?.fill?.fgColor?.rgb || cObj0?.s?.fill?.bgColor?.rgb || ''
      const s1 = cObj1?.s?.fill?.fgColor?.rgb || cObj1?.s?.fill?.bgColor?.rgb || ''

      const text = `${cell0 || ''} | ${cell1 || ''} | ${cell2 || ''}`
      const norm = text.toLowerCase()

      // Filtra para investigar ou linhas azuis ou grupos citados
      const relevante =
        norm.includes('diver') ||
        norm.includes('consum') ||
        norm.includes('taxa') ||
        norm.includes('50000') ||
        norm.includes('70000') ||
        norm.includes('10000') ||
        s0 ||
        s1 ||
        r <= headerRowIdx + 5

      // Também mostra valores
      const vals = row
        .slice(3, 15)
        .map((v) => (v !== null && v !== undefined && v !== '' ? v : '-'))
      const hasAnyVal = vals.some((v) => v !== '-')

      if (relevante || s0 || s1 || (r > 30 && r < 60)) {
        console.log(
          `[R${r}] S0:${s0 || '-'} S1:${s1 || '-'} | A:${cell0} | B:${cell1} | C:${cell2} | Vals[3..10]: ${vals.slice(0, 8).join(', ')}`,
        )
      }
    }
  }
}

run().catch(console.error)
