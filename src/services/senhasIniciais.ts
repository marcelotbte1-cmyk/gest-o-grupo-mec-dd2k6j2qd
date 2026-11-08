/**
 * Registro LOCAL (no navegador do Administrador) das senhas iniciais criadas.
 * O PocketBase nunca devolve a senha, então guardamos aqui apenas enquanto
 * trocar_senha_proximo_login=true — depois o valor sai do mapa e o PDF mostra traço.
 */
const CHAVE_STORAGE = 'grupomec_senhas_iniciais_v1'

type MapaSenhas = Record<string, { senha: string; trocarObrigatoria: boolean }>

function lerMapa(): MapaSenhas {
  try {
    const raw = localStorage.getItem(CHAVE_STORAGE)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function gravarMapa(mapa: MapaSenhas): void {
  try {
    localStorage.setItem(CHAVE_STORAGE, JSON.stringify(mapa))
  } catch {
    // armazenamento indisponível — segue sem persistir
  }
}

/** Grava a senha inicial de um usuário recém-criado/redefinido. */
export function registrarSenhaInicial(usuarioId: string, senha: string): void {
  const mapa = lerMapa()
  mapa[usuarioId] = { senha, trocarObrigatoria: true }
  gravarMapa(mapa)
}

/** Marca que o usuário trocou a senha — remove do mapa (PDF passa a exibir traço). */
export function marcarSenhaTrocada(usuarioId: string): void {
  const mapa = lerMapa()
  delete mapa[usuarioId]
  gravarMapa(mapa)
}

/** Retorna a senha inicial visível: só existe enquanto a troca não foi feita. */
export function obterSenhaInicialVisivel(
  usuarioId: string,
  trocarSenhaProximoLogin: boolean,
): string | undefined {
  if (!trocarSenhaProximoLogin) return undefined
  const mapa = lerMapa()
  return mapa[usuarioId]?.senha
}

/** Limpa registros cujo usuário já não está mais com troca obrigatória pendente. */
export function podarSenhasTrocadas(usuariosComFlag: { id: string; trocar: boolean }[]): void {
  const mapa = lerMapa()
  const idsComFlag = new Set(usuariosComFlag.filter((u) => u.trocar).map((u) => u.id))
  let mudou = false
  for (const id of Object.keys(mapa)) {
    if (!idsComFlag.has(id)) {
      delete mapa[id]
      mudou = true
    }
  }
  if (mudou) gravarMapa(mapa)
}
