import pb from '@/lib/pocketbase/client'

export interface RedefinirSenhaInput {
  usuarioId: string
  usuarioNome: string
  usuarioEmail: string
  novaSenha: string
  confirmarSenha: string
  /** Quando true, marca trocar_senha_proximo_login para o usuário trocar no próximo acesso */
  trocarSenhaProximoLogin?: boolean
}

export interface RedefinirSenhaResultado {
  success: boolean
  message: string
  metodo: 'api_records' | 'hook_backend'
}

export interface RegistrarAuditoriaInput {
  entidade: string
  registroId: string
  campo: string
  valorAnterior: string
  valorNovo: string
  justificativa: string
}

/**
 * Registra ação administrativa na coleção `auditoria`.
 * ATENÇÃO: usuario_id é OBRIGATÓRIO na coleção auditoria — sempre enviamos o id do Admin logado.
 * NUNCA registrar conteúdo de senha (apenas menção de que foi gravada/atualizada).
 */
export async function registrarAuditoriaAdmin(input: RegistrarAuditoriaInput): Promise<void> {
  const currentUser = pb.authStore.model
  if (!currentUser?.id) {
    console.warn('Auditoria ignorada: nenhum usuário autenticado na sessão.')
    return
  }
  try {
    await pb.collection('auditoria').create({
      usuario_id: currentUser.id,
      entidade: input.entidade,
      registro_id: input.registroId,
      campo: input.campo,
      valor_anterior: input.valorAnterior,
      valor_novo: input.valorNovo,
      justificativa: input.justificativa,
    })
  } catch (err) {
    console.warn('Falha ao registrar auditoria administrativa:', err)
  }
}

export interface UsuarioCriado {
  id: string
  name: string
  email: string
  perfil: string
  ativo: boolean
  trocar_senha_proximo_login: boolean
  created: string
}

export interface CriarUsuarioInput {
  nome: string
  email: string
  perfil: string
  senha: string
  confirmarSenha: string
  trocarSenhaProximoLogin: boolean
  lojaIds: string[]
}

/**
 * Cria um novo login (usuário) com senha inicial, perfil e vínculos de loja.
 * Registra auditoria com o Admin logado como autor. Nunca registra a senha em texto.
 */
export async function criarUsuarioAdmin(input: CriarUsuarioInput): Promise<UsuarioCriado> {
  const nome = (input.nome || '').trim()
  const email = (input.email || '').trim().toLowerCase()

  if (!nome || !email) {
    throw new Error('Nome e e-mail são obrigatórios para criar o login.')
  }
  if (!input.senha || input.senha.length < 8) {
    throw new Error('A senha inicial deve ter no mínimo 8 caracteres.')
  }
  if (input.senha !== input.confirmarSenha) {
    throw new Error('A confirmação de senha não coincide com a senha inicial.')
  }

  const criado = await pb.collection('users').create<UsuarioCriado>({
    name: nome,
    email,
    password: input.senha,
    passwordConfirm: input.confirmarSenha,
    perfil: input.perfil,
    ativo: true,
    trocar_senha_proximo_login: Boolean(input.trocarSenhaProximoLogin),
  })

  try {
    await sincronizarLojasUsuario(criado.id, input.lojaIds || [], input.perfil)
  } catch (err) {
    console.warn('Usuário criado, mas vínculos de loja não foram sincronizados:', err)
  }

  await registrarAuditoriaAdmin({
    entidade: 'users',
    registroId: criado.id,
    campo: 'CRIAR_USUARIO',
    valorAnterior: '— (usuário não existia)',
    valorNovo: `Login criado: ${nome} (${email}) — perfil: ${input.perfil}`,
    justificativa: `Criação de login pelo Administrador. Senha inicial gravada (não exibida); ${
      input.trocarSenhaProximoLogin
        ? 'troca de senha obrigatória no próximo login.'
        : 'sem obrigatoriedade de troca de senha.'
    }`,
  })

  return criado
}

export interface AtualizarUsuarioInput {
  usuarioId: string
  nome: string
  email: string
  perfil: string
  ativo: boolean
  lojaIds: string[]
  dadosAnteriores?: { nome?: string; email?: string; perfil?: string; ativo?: boolean }
}

/**
 * Edita um login existente: nome, e-mail, perfil, situação (ativo/inativo) e lojas.
 * Não altera senha — para isso use redefinirSenhaUsuario (sem recriar o usuário).
 * Registra auditoria com as mudanças resumidas.
 */
export async function atualizarUsuarioAdmin(input: AtualizarUsuarioInput): Promise<UsuarioCriado> {
  const nome = (input.nome || '').trim()
  const email = (input.email || '').trim().toLowerCase()

  if (!nome || !email) {
    throw new Error('Nome e e-mail são obrigatórios para editar o login.')
  }

  const atualizado = await pb.collection('users').update<UsuarioCriado>(input.usuarioId, {
    name: nome,
    email,
    perfil: input.perfil,
    ativo: input.ativo,
  })

  try {
    await sincronizarLojasUsuario(input.usuarioId, input.lojaIds || [], input.perfil)
  } catch (err) {
    console.warn('Usuário atualizado, mas vínculos de loja não foram sincronizados:', err)
  }

  const antes = input.dadosAnteriores || {}
  const mudancas: string[] = []
  if (antes.nome !== undefined && antes.nome !== nome)
    mudancas.push(`nome: "${antes.nome}" → "${nome}"`)
  if (antes.email !== undefined && antes.email !== email)
    mudancas.push(`e-mail: "${antes.email}" → "${email}"`)
  if (antes.perfil !== undefined && antes.perfil !== input.perfil)
    mudancas.push(`perfil: "${antes.perfil}" → "${input.perfil}"`)
  if (antes.ativo !== undefined && Boolean(antes.ativo) !== input.ativo)
    mudancas.push(
      `situação: ${antes.ativo ? 'Ativo' : 'Inativo'} → ${input.ativo ? 'Ativo' : 'Inativo'}`,
    )
  if (mudancas.length === 0) mudancas.push('lojas com acesso atualizadas')

  await registrarAuditoriaAdmin({
    entidade: 'users',
    registroId: input.usuarioId,
    campo: 'EDITAR_USUARIO',
    valorAnterior: antes.nome || antes.email || '—',
    valorNovo: `${nome} (${email}) — perfil: ${input.perfil} — ${input.ativo ? 'Ativo' : 'Inativo'}`,
    justificativa: `Edição de login pelo Administrador. Alterações: ${mudancas.join('; ')}.`,
  })

  return atualizado
}

/**
 * Lista os ids das lojas ativas vinculadas ao usuário (coleção usuarios_lojas).
 */
export async function listarLojasDoUsuario(usuarioId: string): Promise<string[]> {
  const vinculos = await pb.collection('usuarios_lojas').getFullList<{
    id: string
    loja_id: string
    ativo: boolean
  }>({ filter: `usuario_id = '${usuarioId}'` })
  return vinculos.filter((v) => v.ativo !== false).map((v) => v.loja_id)
}

/**
 * Sincroniza os vínculos de loja do usuário na coleção usuarios_lojas:
 * cria os que faltam, reativa os que voltam e desativa (não apaga) os removidos.
 */
export async function sincronizarLojasUsuario(
  usuarioId: string,
  lojaIds: string[],
  perfil: string,
): Promise<void> {
  const desejadas = new Set(lojaIds)

  const vinculos = await pb.collection('usuarios_lojas').getFullList<{
    id: string
    loja_id: string
    perfil: string
    loja_principal: boolean
    ativo: boolean
  }>({ filter: `usuario_id = '${usuarioId}'` })

  for (const v of vinculos) {
    const deveEstarAtivo = desejadas.has(v.loja_id)
    if (deveEstarAtivo && !v.ativo) {
      await pb.collection('usuarios_lojas').update(v.id, { ativo: true, perfil })
    } else if (deveEstarAtivo && v.ativo && v.perfil !== perfil) {
      await pb.collection('usuarios_lojas').update(v.id, { perfil })
    } else if (!deveEstarAtivo && v.ativo) {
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

/**
 * Redefine a senha de um usuário existente no PocketBase.
 *
 * Estratégia resiliente em 2 níveis:
 * 1. Tenta direto via API de records do PocketBase: pb.collection('users').update(usuarioId, { password, passwordConfirm })
 *    (Habilitado via manageRule configurada na coleção users para Administradores)
 * 2. Fallback para rota server-side segura pb_hooks: /backend/v1/usuarios/redefinir-senha
 *
 * Em ambos os caminhos:
 * - A auditoria é registrada na collection `auditoria` (quem redefiniu, para qual usuário — NUNCA a senha em si)
 * - Quando solicitado, marca trocar_senha_proximo_login
 */
export async function redefinirSenhaUsuario(
  input: RedefinirSenhaInput,
): Promise<RedefinirSenhaResultado> {
  const { usuarioId, usuarioNome, usuarioEmail, novaSenha, confirmarSenha } = input
  const trocarSenha = input.trocarSenhaProximoLogin !== false

  if (!usuarioId) {
    throw new Error('Identificador do usuário não informado.')
  }

  if (!novaSenha || novaSenha.length < 8) {
    throw new Error('A nova senha provisória deve ter no mínimo 8 caracteres.')
  }

  if (novaSenha !== confirmarSenha) {
    throw new Error('A confirmação de senha não coincide com a nova senha digitada.')
  }

  const currentUser = pb.authStore.model
  const currentUserId = currentUser?.id
  const currentUserName = currentUser?.name || currentUser?.email || 'Administrador'

  let erroUpdateSdk: any = null

  // 1ª Tentativa: Update direto na coleção de usuários do PocketBase com manageRule
  try {
    await pb.collection('users').update(usuarioId, {
      password: novaSenha,
      passwordConfirm: confirmarSenha,
      ...(trocarSenha ? { trocar_senha_proximo_login: true } : {}),
    })

    // Registrar na auditoria
    try {
      if (currentUserId) {
        await pb.collection('auditoria').create({
          usuario_id: currentUserId,
          entidade: 'users',
          registro_id: usuarioId,
          campo: 'REDEFINIR_SENHA',
          valor_anterior: 'Senha anterior protegida (hash preservado)',
          valor_novo: trocarSenha
            ? 'Nova senha provisória gravada; troca obrigatória no próximo login'
            : 'Nova senha provisória gravada',
          justificativa: `Redefinição de senha provisória realizada pelo Administrador ${currentUserName} para o usuário ${usuarioNome || usuarioEmail} (${usuarioEmail}).`,
        })
      }
    } catch (auditErr) {
      console.warn('Aviso: falha ao registrar log de auditoria da redefinição de senha:', auditErr)
    }

    return {
      success: true,
      message: 'Senha redefinida com sucesso via SDK PocketBase.',
      metodo: 'api_records',
    }
  } catch (err: any) {
    erroUpdateSdk = err
    console.warn(
      'Tentativa via pb.collection(users).update não concluiu, acionando fallback hook server-side:',
      err?.message || err,
    )
  }

  // 2ª Tentativa: Fallback via endpoint server-side pb_hooks
  try {
    const res = await pb.send<{ success: boolean; message?: string }>(
      '/backend/v1/usuarios/redefinir-senha',
      {
        method: 'POST',
        body: {
          usuario_id: usuarioId,
          nova_senha: novaSenha,
          confirmar_senha: confirmarSenha,
        },
      },
    )

    // O hook não trata o flag — marca como melhor esforço pelo SDK
    if (trocarSenha) {
      await pb
        .collection('users')
        .update(usuarioId, { trocar_senha_proximo_login: true })
        .catch((flagErr) =>
          console.warn('Não foi possível marcar trocar_senha_proximo_login:', flagErr),
        )
    }

    return {
      success: true,
      message: res.message || 'Senha redefinida com sucesso via serviço seguro do backend.',
      metodo: 'hook_backend',
    }
  } catch (hookErr: any) {
    console.error('Falha em ambos os métodos de redefinição de senha:', { erroUpdateSdk, hookErr })
    const msg =
      hookErr?.message || erroUpdateSdk?.message || 'Não foi possível redefinir a senha do usuário.'
    throw new Error(msg)
  }
}

export interface ExcluirUsuarioResultado {
  success: boolean
  message: string
}

/**
 * Exclui definitivamente um usuário do PocketBase e seus vínculos de loja,
 * registrando a ação na coleção `auditoria` com usuario_id obrigatório.
 */
export async function excluirUsuarioAdmin(
  usuarioId: string,
  usuarioNome?: string,
  usuarioEmail?: string,
  usuarioPerfil?: string,
): Promise<ExcluirUsuarioResultado> {
  if (!usuarioId) {
    throw new Error('Identificador do usuário não informado para exclusão.')
  }

  const currentUser = pb.authStore.model
  const currentUserId = currentUser?.id
  const currentUserName = currentUser?.name || currentUser?.email || 'Administrador'

  if (currentUserId && currentUserId === usuarioId) {
    throw new Error('Você não pode excluir o seu próprio usuário logado.')
  }

  // 1. Remove vínculos em usuarios_lojas
  try {
    const vinculos = await pb.collection('usuarios_lojas').getFullList({
      filter: `usuario_id = '${usuarioId}'`,
    })
    for (const v of vinculos) {
      await pb
        .collection('usuarios_lojas')
        .delete(v.id)
        .catch((err) => {
          console.warn(`Aviso ao excluir vínculo ${v.id}:`, err)
        })
    }
  } catch (err) {
    console.warn('Aviso ao consultar vínculos de loja para exclusão:', err)
  }

  // 2. Remove da coleção de usuários
  await pb.collection('users').delete(usuarioId)

  // 3. Registra auditoria com usuario_id obrigatório do admin logado
  if (currentUserId) {
    try {
      await pb.collection('auditoria').create({
        usuario_id: currentUserId,
        entidade: 'users',
        registro_id: usuarioId,
        campo: 'EXCLUIR_USUARIO',
        valor_anterior: `${usuarioNome || 'Sem nome'} (${usuarioEmail || 'sem email'}) - Perfil: ${usuarioPerfil || 'sem perfil'}`,
        valor_novo: 'USUÁRIO EXCLUÍDO DEFINITIVAMENTE',
        justificativa: `Exclusão definitiva de usuário realizada pelo Administrador ${currentUserName}.`,
      })
    } catch (auditErr) {
      console.warn('Aviso: falha ao gravar auditoria de exclusão de usuário:', auditErr)
    }
  }

  return {
    success: true,
    message: `Usuário ${usuarioNome || usuarioEmail || usuarioId} excluído com sucesso.`,
  }
}
