import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

const pkgPath = path.resolve(rootDir, 'package.json')
const pkgRaw = fs.readFileSync(pkgPath, 'utf-8')
const pkg = JSON.parse(pkgRaw)

const publicDir = path.resolve(rootDir, 'public')
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true })
}

// Se version.json fixo contiver versão mais recente definida manualmente (ex: 0.0.331), prioriza
let fixedVersion = '0.0.336'
try {
  const vJsonPath = path.resolve(publicDir, 'version.json')
  if (fs.existsSync(vJsonPath)) {
    const vJson = JSON.parse(fs.readFileSync(vJsonPath, 'utf-8'))
    if (vJson?.version) fixedVersion = vJson.version
  }
} catch {}

const versionStr = fixedVersion || '0.0.336'
const nowIso = new Date().toISOString()

const versionData = {
  version: versionStr,
  buildTime: nowIso,
}

fs.writeFileSync(
  path.resolve(publicDir, 'version.json'),
  JSON.stringify(versionData, null, 2) + '\n',
  'utf-8',
)

// Também gera src/lib/buildTime.generated.ts para ter BUILD_TIME real gravado no momento do build
// mesmo que vite.config.ts seja arquivo do sistema protegido contra escrita pelo pod
const buildTimeModuleContent = `// Arquivo gerado automaticamente no prebuild (scripts/generate-version.mjs)
export const GENERATED_BUILD_TIME = '${nowIso}'
export const GENERATED_APP_VERSION = '${versionStr}'
`

fs.writeFileSync(
  path.resolve(rootDir, 'src', 'lib', 'buildTime.generated.ts'),
  buildTimeModuleContent,
  'utf-8',
)

console.log(`[generate-version] public/version.json gerado com versão ${versionStr}`)
// Force build commit trigger 0.0.388 — metas proposta pesos base 2025 dias fechados (force build commit)
