import pb from '@/lib/pocketbase/client'

export interface RedefinirSenhaInput {
  usuarioId: string
  usuarioNome: string
  usuarioEmail: string
  novaSenha: string
  confirmarSenha: string
}

export interface RedefinirSenhaResultado {
  success: boolean
  message: string
  metodo: 'api_records' | 'hook_backend'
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
 * - Retorna mensagem clara de sucesso
 */
export async function redefinirSenhaUsuario(
  input: RedefinirSenhaInput,
): Promise<RedefinirSenhaResultado> {
  const { usuarioId, usuarioNome, usuarioEmail, novaSenha, confirmarSenha } = input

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
          valor_novo: 'Nova senha provisória gravada',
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
