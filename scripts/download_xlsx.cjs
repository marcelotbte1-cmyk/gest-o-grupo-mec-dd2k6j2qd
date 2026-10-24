// Script para baixar as planilhas e gerar os catálogos JSON
const fs = require('fs')
const path = require('path')
const https = require('https')

const URL_GRUPOS =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/grupo-de-despesas-d3201.xlsx'
const URL_FORNECEDORES =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/fornecedores-88336.xlsx'

function download(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return download(res.headers.location).then(resolve).catch(reject)
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode} para ${url}`))
        }
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks)))
        res.on('error', reject)
      })
      .on('error', reject)
  })
}

async function run() {
  console.log('Baixando planilhas...')
  const bufGrupos = await download(URL_GRUPOS)
  const bufFornec = await download(URL_FORNECEDORES)
  console.log(`Grupos baixados: ${bufGrupos.length} bytes`)
  console.log(`Fornecedores baixados: ${bufFornec.length} bytes`)

  const outDir = path.join(__dirname, '..', 'src', 'assets')
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true })
  }
  fs.writeFileSync(path.join(outDir, 'grupo-de-despesas-d3201.xlsx'), bufGrupos)
  fs.writeFileSync(path.join(outDir, 'fornecedores-88336.xlsx'), bufFornec)
  console.log('Arquivos salvos com sucesso em src/assets/')

  // Executa também a geração do JSON de catálogo
  try {
    require('./gerar_catalogo_json.cjs')
  } catch (e) {
    console.log('Aviso ao gerar catalogo json:', e.message)
  }
}

run().catch((err) => {
  console.error('Erro ao executar download_xlsx.cjs:', err)
  process.exit(1)
})
