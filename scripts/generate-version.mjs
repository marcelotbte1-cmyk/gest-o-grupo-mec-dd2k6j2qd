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

// Fonte única de verdade: a versão do package.json.
// A plataforma bumpeia a versão a cada commit, então ela nunca fica defasada.
// Nunca usar valor fixo manual (ex: version.json antigo) — era a causa do banner
// "Nova versão disponível" não aparecer (rótulo defasado em relação ao build servido).
const versionStr =
  pkg && typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0'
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

console.log(
  `[generate-version] public/version.json e src/lib/buildTime.generated.ts gerados a partir do package.json — versão ${versionStr}`,
)
