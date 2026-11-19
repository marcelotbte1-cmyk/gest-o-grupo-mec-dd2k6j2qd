import pb from '@/lib/pocketbase/client'
import type { PerfilInfo } from '@/lib/permissoes'

/**
 * Perfil personalizado com lojas de vinculação (coleção perfis_personalizados,
 * campo lojas_vinculados — relation múltipla para lojas).
 */
export interface PerfilPersonalizadoRegistro {
  id: string
  perfil_key: string
  perfil_nome: string
  lojas_vinculados: string[]
}

/** Lista todos os registros de perfis personalizados com as lojas vinculadas. */
export async function listarPerfisPersonalizados(): Promise<PerfilPersonalizadoRegistro[]> {
  try {
    return await pb.collection('perfis_personalizados').getFullList<PerfilPersonalizadoRegistro>({
      sort: 'perfil_key',
    })
  } catch (err) {
    console.warn('Não foi possível listar perfis_personalizados:', err)
    return []
  }
}

/**
 * Garante o registro do perfil em perfis_personalizados com as lojas informadas.
 * Cria quando não existe, atualiza lojas_vinculados quando existe. Idempotente.
 */
export async function salvarLojasVinculadasPerfil(
  perfilKey: string,
  perfilNome: string,
  lojaIds: string[],
): Promise<void> {
  const key = perfilKey.trim()
  if (!key) return

  const lista = lojaIds.filter(Boolean)

  const existente = await pb
    .collection('perfis_personalizados')
    .getFirstListItem<PerfilPersonalizadoRegistro>(`perfil_key = '${key.replace(/'/g, "\\'")}'`)
    .catch(() => null)

  if (existente?.id) {
    await pb.collection('perfis_personalizados').update(existente.id, {
      perfil_nome: perfilNome,
      lojas_vinculados: lista,
    })
  } else {
    await pb.collection('perfis_personalizados').create({
      perfil_key: key,
      perfil_nome: perfilNome,
      lojas_vinculados: lista,
    })
  }
}

/**
 * Renomeia a chave do registro do perfil (quando o perfil é renomeado),
 * preservando as lojas vinculadas. Melhor esforço: sem registro antigo, cria.
 */
export async function renomearPerfilPersonalizado(
  oldKey: string,
  newKey: string,
  perfilNome: string,
): Promise<void> {
  if (!oldKey || !newKey || oldKey === newKey) return
  const esc = (s: string) => s.replace(/'/g, "\\'")
  const antigo = await pb
    .collection('perfis_personalizados')
    .getFirstListItem<PerfilPersonalizadoRegistro>(`perfil_key = '${esc(oldKey)}'`)
    .catch(() => null)

  if (!antigo?.id) return

  const colisao = await pb
    .collection('perfis_personalizados')
    .getFirstListItem<PerfilPersonalizadoRegistro>(`perfil_key = '${esc(newKey)}'`)
    .catch(() => null)

  if (colisao?.id && colisao.id !== antigo.id) {
    await pb.collection('perfis_personalizados').delete(colisao.id)
  }
  await pb.collection('perfis_personalizados').update(antigo.id, {
    perfil_key: newKey,
    perfil_nome: perfilNome,
  })
}

/** Remove o registro do perfil (usado quando o perfil é excluído). Melhor esforço. */
export async function removerRegistroPerfilPersonalizado(perfilKey: string): Promise<void> {
  try {
    const existente = await pb
      .collection('perfis_personalizados')
      .getFirstListItem<PerfilPersonalizadoRegistro>(
        `perfil_key = '${perfilKey.replace(/'/g, "\\'")}'`,
      )
      .catch(() => null)
    if (existente?.id) {
      await pb.collection('perfis_personalizados').delete(existente.id)
    }
  } catch (err) {
    console.warn('Não foi possível remover registro do perfil personalizado:', err)
  }
}

/**
 * Sincroniza os vínculos usuarios_lojas de TODOS os usuários cujo perfil
 * (users.perfil) bate com a key ou o nome do perfil, usando as lojas do perfil.
 * Mesma regra vigente: primeira loja da lista = loja principal; usuários que já
 * tinham lojas marcadas manualmente recebem as lojas do perfil ADICIONADAS
 * (marcação manual do usuário é preservada).
 */
export async function aplicarLojasPerfilAosUsuarios(
  perfil: PerfilInfo,
  lojaIds: string[],
): Promise<number> {
  const chave = perfil.key
  const usuariosVinculados = await pb.collection('users').getFullList<{ id: string }>({
    filter: `perfil = '${chave.replace(/'/g, "\\'")}'`,
  })

  let afetados = 0
  for (const u of usuariosVinculados) {
    const atuais = await listarLojasAtivasUsuario(u.id)

    // Se o usuário não tem NENHUM vínculo ativo, herda exatamente as lojas do
    // perfil (primeira = principal). Se já tem, apenas adiciona as que faltam
    // (marcação manual do usuário é preservada).
    if (atuais.length === 0) {
      await definirLojasUsuario(u.id, lojaIds, chave)
    } else {
      const faltantes = lojaIds.filter((id) => !atuais.includes(id))
      if (faltantes.length > 0) {
        await definirLojasUsuario(u.id, [...atuais, ...faltantes], chave)
      }
    }
    afetados += 1
  }
  return afetados
}

async function listarLojasAtivasUsuario(usuarioId: string): Promise<string[]> {
  const vinculos = await pb.collection('usuarios_lojas').getFullList<{
    id: string
    loja_id: string
    ativo: boolean
  }>({ filter: `usuario_id = '${usuarioId}'` })
  return vinculos.filter((v) => v.ativo !== false).map((v) => v.loja_id)
}

async function definirLojasUsuario(
  usuarioId: string,
  lojaIds: string[],
  perfil: string,
): Promise<void> {
  const desejadas = new Set(lojaIds)

  const vinculos = await pb.collection('usuarios_lojas').getFullList<{
    id: string
    loja_id: string
    loja_principal: boolean
    ativo: boolean
  }>({ filter: `usuario_id = '${usuarioId}'` })

  for (const v of vinculos) {
    if (desejadas.has(v.loja_id) && !v.ativo) {
      await pb.collection('usuarios_lojas').update(v.id, { ativo: true })
    } else if (!desejadas.has(v.loja_id) && v.ativo) {
      await pb.collection('usuarios_lojas').update(v.id, { ativo: false })
    }
  }

  const existentes = new Set(vinculos.map((v) => v.loja_id))
  const temPrincipal = vinculos.some((v) => v.loja_principal && v.ativo !== false)
  let definirPrincipal = !temPrincipal

  for (const lojaId of lojaIds) {
    if (existentes.has(lojaId)) continue
    await pb.collection('usuarios_lojas').create({
      usuario_id: usuarioId,
      loja_id: lojaId,
      perfil,
      loja_principal: definirPrincipal,
      ativo: true,
    })
    definirPrincipal = false
  }
}
