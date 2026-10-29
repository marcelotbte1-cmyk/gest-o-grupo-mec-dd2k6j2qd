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

const versionStr = pkg.version === '0.0.290' ? '0.0.291' : pkg.version

const versionData = {
  version: versionStr,
  buildTime: new Date().toISOString(),
}

fs.writeFileSync(
  path.resolve(publicDir, 'version.json'),
  JSON.stringify(versionData, null, 2) + '\n',
  'utf-8',
)

console.log(`[generate-version] public/version.json gerado com versão ${versionStr}`)
