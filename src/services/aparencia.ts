import pb from '@/lib/pocketbase/client'

export interface AparenciaConfig {
  id?: string
  chave: string
  cor_fundo: string
  cor_primaria: string
  cor_sidebar_fundo: string
  cor_sidebar_texto: string
  cor_erro: string
  atualizado_por_id?: string
  atualizado_por_nome?: string
  updated?: string
}

export const CORES_PADRAO: Omit<AparenciaConfig, 'id' | 'updated'> = {
  chave: 'tema_padrao',
  cor_fundo: '#f8fafc', // slate-50
  cor_primaria: '#0f172a', // slate-900
  cor_sidebar_fundo: '#0f172a', // slate-900
  cor_sidebar_texto: '#e2e8f0', // slate-200
  cor_erro: '#ef4444', // red-500
  atualizado_por_nome: 'Padrão do Sistema',
}

/**
 * Converte cor hex (#RRGGBB) para HSL no formato aceito pelo Tailwind/shadcn:
 * "H S% L%" (ex: "222.2 84% 4.9%")
 */
export function hexToHslString(hex: string): string {
  let clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('')
  }
  if (clean.length !== 6) {
    return '0 0% 0%'
  }

  const r = parseInt(clean.substring(0, 2), 16) / 255
  const g = parseInt(clean.substring(2, 4), 16) / 255
  const b = parseInt(clean.substring(4, 6), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0)
        break
      case g:
        h = (b - r) / d + 2
        break
      case b:
        h = (r - g) / d + 4
        break
    }
    h = h * 60
  }

  const hRounded = Math.round(h * 10) / 10
  const sRounded = Math.round(s * 100 * 10) / 10
  const lRounded = Math.round(l * 100 * 10) / 10

  return `${hRounded} ${sRounded}% ${lRounded}%`
}

/**
 * Calcula se a cor de primeiro plano deve ser clara ou escura para garantir contraste.
 * Retorna string HSL ("0 0% 100%" ou "222.2 84% 4.9%")
 */
export function getContrastingForegroundHsl(hex: string): string {
  let clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('')
  }
  if (clean.length !== 6) return '0 0% 100%'

  const r = parseInt(clean.substring(0, 2), 16)
  const g = parseInt(clean.substring(2, 4), 16)
  const b = parseInt(clean.substring(4, 6), 16)

  // Luminância percebida (ITU-R BT.709)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance > 0.55 ? '222.2 84% 4.9%' : '210 40% 98%'
}

/**
 * Aplica as variáveis CSS no document.documentElement em runtime.
 * Afeta imediatamente todo o app e os componentes que usam:
 * - --background / --foreground
 * - --primary / --primary-foreground
 * - --sidebar-background / --sidebar-foreground
 * - --destructive / --destructive-foreground
 * - e variáveis de compatibilidade direta: --theme-page-bg, --theme-sidebar-bg, etc.
 */
export function aplicarTemaNoDocumento(config: Partial<AparenciaConfig>) {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  if (config.cor_fundo) {
    const bgHsl = hexToHslString(config.cor_fundo)
    const fgHsl = getContrastingForegroundHsl(config.cor_fundo)
    root.style.setProperty('--background', bgHsl)
    root.style.setProperty('--foreground', fgHsl)
    root.style.setProperty('--theme-page-bg', config.cor_fundo)
  }

  if (config.cor_primaria) {
    const primaryHsl = hexToHslString(config.cor_primaria)
    const primaryFgHsl = getContrastingForegroundHsl(config.cor_primaria)
    root.style.setProperty('--primary', primaryHsl)
    root.style.setProperty('--primary-foreground', primaryFgHsl)
    root.style.setProperty('--theme-primary', config.cor_primaria)
  }

  if (config.cor_sidebar_fundo) {
    const sidebarBgHsl = hexToHslString(config.cor_sidebar_fundo)
    root.style.setProperty('--sidebar-background', sidebarBgHsl)
    root.style.setProperty('--theme-sidebar-bg', config.cor_sidebar_fundo)
  }

  if (config.cor_sidebar_texto) {
    const sidebarFgHsl = hexToHslString(config.cor_sidebar_texto)
    root.style.setProperty('--sidebar-foreground', sidebarFgHsl)
    root.style.setProperty('--theme-sidebar-text', config.cor_sidebar_texto)
  }

  if (config.cor_erro) {
    const errHsl = hexToHslString(config.cor_erro)
    const errFgHsl = getContrastingForegroundHsl(config.cor_erro)
    root.style.setProperty('--destructive', errHsl)
    root.style.setProperty('--destructive-foreground', errFgHsl)
    root.style.setProperty('--theme-error', config.cor_erro)
  }
}

const STORAGE_KEY = 'grupomec_tema_aparencia'

/**
 * Salva no localStorage como cache rápido para renderização inicial sem flash
 */
export function cacheTemaLocal(config: AparenciaConfig) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    /* intentionally ignored */
  }
}

/**
 * Lê cache local do tema
 */
export function obterTemaLocal(): AparenciaConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch (_) {
    return null
  }
}

/**
 * Busca a configuração de aparência no PocketBase (ou cria o default se não existir)
 */
export async function obterConfiguracaoAparencia(): Promise<AparenciaConfig> {
  try {
    const record = await pb
      .collection('configuracoes_aparencia')
      .getFirstListItem<AparenciaConfig>('chave = "tema_padrao"')

    cacheTemaLocal(record)
    return {
      id: record.id,
      chave: record.chave || 'tema_padrao',
      cor_fundo: record.cor_fundo || CORES_PADRAO.cor_fundo,
      cor_primaria: record.cor_primaria || CORES_PADRAO.cor_primaria,
      cor_sidebar_fundo: record.cor_sidebar_fundo || CORES_PADRAO.cor_sidebar_fundo,
      cor_sidebar_texto: record.cor_sidebar_texto || CORES_PADRAO.cor_sidebar_texto,
      cor_erro: record.cor_erro || CORES_PADRAO.cor_erro,
      atualizado_por_id: record.atualizado_por_id,
      atualizado_por_nome: record.atualizado_por_nome,
      updated: record.updated,
    }
  } catch (err: any) {
    // Se não encontrou o registro, tentar criar
    if (err?.status === 404) {
      try {
        const created = await pb.collection('configuracoes_aparencia').create<AparenciaConfig>({
          chave: 'tema_padrao',
          cor_fundo: CORES_PADRAO.cor_fundo,
          cor_primaria: CORES_PADRAO.cor_primaria,
          cor_sidebar_fundo: CORES_PADRAO.cor_sidebar_fundo,
          cor_sidebar_texto: CORES_PADRAO.cor_sidebar_texto,
          cor_erro: CORES_PADRAO.cor_erro,
          atualizado_por_nome: 'Sistema',
        })
        cacheTemaLocal(created)
        return created
      } catch {
        /* intentionally ignored */
      }
    }
    // Retorna fallback do cache local ou padrão
    return obterTemaLocal() || { ...CORES_PADRAO }
  }
}

/**
 * Salva a nova configuração de tema no PocketBase
 */
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

/**
 * Sanitiza as cores antes de enviar ao PocketBase: só aceita hex #rrggbb.
 * Campo vazio/inválido volta como valor padrão — nunca quebra o create/update.
 */
function sanitizarCores(dados: {
  cor_fundo: string
  cor_primaria: string
  cor_sidebar_fundo: string
  cor_sidebar_texto: string
  cor_erro: string
}) {
  return {
    cor_fundo: HEX_COLOR_RE.test(dados.cor_fundo || '') ? dados.cor_fundo : CORES_PADRAO.cor_fundo,
    cor_primaria: HEX_COLOR_RE.test(dados.cor_primaria || '')
      ? dados.cor_primaria
      : CORES_PADRAO.cor_primaria,
    cor_sidebar_fundo: HEX_COLOR_RE.test(dados.cor_sidebar_fundo || '')
      ? dados.cor_sidebar_fundo
      : CORES_PADRAO.cor_sidebar_fundo,
    cor_sidebar_texto: HEX_COLOR_RE.test(dados.cor_sidebar_texto || '')
      ? dados.cor_sidebar_texto
      : CORES_PADRAO.cor_sidebar_texto,
    cor_erro: HEX_COLOR_RE.test(dados.cor_erro || '') ? dados.cor_erro : CORES_PADRAO.cor_erro,
  }
}

export async function salvarConfiguracaoAparencia(
  dados: {
    cor_fundo: string
    cor_primaria: string
    cor_sidebar_fundo: string
    cor_sidebar_texto: string
    cor_erro: string
  },
  usuario?: { id?: string; name?: string; email?: string },
): Promise<AparenciaConfig> {
  const payload: Record<string, string> = {
    chave: 'tema_padrao',
    ...sanitizarCores(dados),
    atualizado_por_nome: usuario?.name || usuario?.email || 'Administrador',
  }
  // atualizado_por_id é relation: só envia quando há id autenticado de verdade
  if (usuario?.id) {
    payload.atualizado_por_id = usuario.id
  }

  let finalRecord: AparenciaConfig
  try {
    const existing = await pb
      .collection('configuracoes_aparencia')
      .getFirstListItem<AparenciaConfig>('chave = "tema_padrao"')
    finalRecord = await pb
      .collection('configuracoes_aparencia')
      .update<AparenciaConfig>(existing.id!, payload)
  } catch (err: any) {
    try {
      finalRecord = await pb.collection('configuracoes_aparencia').create<AparenciaConfig>(payload)
    } catch (createErr: any) {
      // 400 no create (ex.: corrida entre abas no índice único da chave):
      // busca o registro que a outra aba criou e atualiza ele.
      try {
        const existing = await pb
          .collection('configuracoes_aparencia')
          .getFirstListItem<AparenciaConfig>('chave = "tema_padrao"')
        finalRecord = await pb
          .collection('configuracoes_aparencia')
          .update<AparenciaConfig>(existing.id!, payload)
      } catch (_) {
        throw createErr
      }
    }
  }

  cacheTemaLocal(finalRecord)
  aplicarTemaNoDocumento(finalRecord)
  return finalRecord
}

/**
 * Restaura o tema padrão
 */
export async function restaurarTemaPadrao(usuario?: {
  id?: string
  name?: string
  email?: string
}): Promise<AparenciaConfig> {
  return salvarConfiguracaoAparencia(
    {
      cor_fundo: CORES_PADRAO.cor_fundo,
      cor_primaria: CORES_PADRAO.cor_primaria,
      cor_sidebar_fundo: CORES_PADRAO.cor_sidebar_fundo,
      cor_sidebar_texto: CORES_PADRAO.cor_sidebar_texto,
      cor_erro: CORES_PADRAO.cor_erro,
    },
    usuario,
  )
}
