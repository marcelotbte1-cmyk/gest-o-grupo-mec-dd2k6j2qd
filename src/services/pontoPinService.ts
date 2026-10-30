import pb from '@/lib/pocketbase/client'
import { formatarCpf, limparCpf } from '@/lib/capitalizacao'

/**
 * Gera hash SHA-256 seguro do PIN de 4 dígitos salteado com o CPF limpo do colaborador.
 * Nunca armazena o PIN em texto puro.
 */
export async function gerarHashPin(cpf: string, pin: string): Promise<string> {
  const cpfLimpo = limparCpf(cpf)
  const pinTrimmed = pin.trim()
  const payload = `grupomec:ponto:pin:${cpfLimpo}:${pinTrimmed}`

  const encoder = new TextEncoder()
  const data = encoder.encode(payload)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface ColaboradorPinInfo {
  id: string
  nome_completo: string
  cpf: string
  situacao: string
  loja_atuante_id?: string
  temPin: boolean
}

/**
 * Busca colaborador ativo por CPF e verifica se ele já possui PIN cadastrado.
 */
export async function buscarColaboradorPorCpfParaPonto(
  cpf: string,
  lojaId?: string,
): Promise<{
  encontrado: boolean
  colaborador?: ColaboradorPinInfo
  mensagemErro?: string
}> {
  const cpfLimpo = limparCpf(cpf)
  if (!cpfLimpo || cpfLimpo.length !== 11) {
    return {
      encontrado: false,
      mensagemErro: 'CPF inválido. Digite os 11 dígitos do CPF.',
    }
  }

  try {
    const cpfFormatado = formatarCpf(cpfLimpo)
    let filtro = `(cpf = '${cpfLimpo}' || cpf = '${cpfFormatado}')`
    if (lojaId) {
      filtro += ` && (loja_atuante_id = '${lojaId}' || loja_registro_id = '${lojaId}')`
    }

    const registros = await pb.collection('colaboradores').getList(1, 1, {
      filter: filtro,
    })

    if (!registros.items || registros.items.length === 0) {
      return {
        encontrado: false,
        mensagemErro:
          'Colaborador não encontrado nesta loja. Verifique o CPF ou procure o Gerente.',
      }
    }

    const item = registros.items[0]
    if (item.situacao !== 'Ativo') {
      return {
        encontrado: false,
        mensagemErro: `Colaborador está com situação '${item.situacao}'. Apenas colaboradores Ativos podem acessar a folha.`,
      }
    }

    const pinHash = item.pin_ponto_hash || ''
    const temPin = Boolean(pinHash && pinHash.length > 10)

    return {
      encontrado: true,
      colaborador: {
        id: item.id,
        nome_completo: item.nome_completo,
        cpf: item.cpf,
        situacao: item.situacao,
        loja_atuante_id: item.loja_atuante_id || item.loja_registro_id,
        temPin,
      },
    }
  } catch (err: unknown) {
    console.error('[PONTO] Falha ao consultar colaborador por CPF:', err)
    return {
      encontrado: false,
      mensagemErro: 'Erro ao consultar colaborador. Verifique o CPF ou procure o Gerente.',
    }
  }
}

/**
 * Cria o PIN de 4 dígitos no primeiro acesso do colaborador ativo.
 */
export async function cadastrarPinPrimeiroAcesso(
  colaboradorId: string,
  cpf: string,
  pin: string,
  confirmacaoPin: string,
  usuarioId?: string,
): Promise<{ success: boolean; mensagem?: string }> {
  if (pin !== confirmacaoPin) {
    return { success: false, mensagem: 'Os PINs digitados não conferem.' }
  }
  if (!/^\d{4}$/.test(pin)) {
    return { success: false, mensagem: 'O PIN deve conter exatamente 4 dígitos numéricos.' }
  }

  const agoraIso = new Date().toISOString()

  try {
    const hash = await gerarHashPin(cpf, pin)

    // 1. Gravar hash do PIN no colaborador (o sucesso do fluxo depende desta gravação)
    await pb.collection('colaboradores').update(colaboradorId, {
      pin_ponto_hash: hash,
      pin_ponto_criado_em: agoraIso,
    })
  } catch (errPin: unknown) {
    console.error('[PONTO PIN] Falha ao atualizar PIN do colaborador:', errPin)
    return {
      success: false,
      mensagem: 'Falha ao cadastrar PIN. Procure o Gerente.',
    }
  }

  // 2. Registrar na trilha de auditoria SEPARADAMENTE:
  // Se a auditoria falhar por qualquer motivo (ou usuarioId indisponível), o PIN já foi gravado
  // com sucesso e o fluxo deve seguir normalmente.
  const usuarioEfetivoId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''

  if (usuarioEfetivoId) {
    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioEfetivoId,
        entidade: 'colaboradores',
        registro_id: colaboradorId,
        campo: 'PRIMEIRO ACESSO: CRIAÇÃO DE PIN DE 4 DÍGITOS',
        valor_anterior: '',
        valor_novo: 'PIN_CRIADO_HASH_SHA256',
        justificativa: `Colaborador cadastrou seu PIN pessoal de 4 dígitos no primeiro acesso ao computador da loja em ${agoraIso}.`,
      })
    } catch (errAudit: unknown) {
      console.warn(
        '[PONTO PIN] Aviso: falha ao gravar log de auditoria do cadastro de PIN (PIN preservado com sucesso):',
        errAudit,
      )
    }
  } else {
    console.warn(
      '[PONTO PIN] Aviso: auditoria não registrada pois usuario_id não estava disponível.',
    )
  }

  return { success: true }
}

/**
 * Valida o PIN de 4 dígitos digitado pelo colaborador.
 */
export async function autenticarColaboradorPin(
  colaboradorId: string,
  cpf: string,
  pin: string,
): Promise<{ autenticado: boolean; mensagem?: string }> {
  if (!/^\d{4}$/.test(pin)) {
    return { autenticado: false, mensagem: 'O PIN deve conter 4 dígitos numéricos.' }
  }

  try {
    const colab = await pb.collection('colaboradores').getOne(colaboradorId)
    const hashAtual = colab.pin_ponto_hash || ''

    if (!hashAtual) {
      return {
        autenticado: false,
        mensagem: 'Colaborador ainda não possui PIN cadastrado. Realize o primeiro acesso.',
      }
    }

    const hashCalculado = await gerarHashPin(cpf, pin)
    if (hashCalculado !== hashAtual) {
      return { autenticado: false, mensagem: 'PIN incorreto. Tente novamente.' }
    }

    return { autenticado: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { autenticado: false, mensagem: `Erro na autenticação: ${msg}` }
  }
}

/**
 * Reseta o PIN de um colaborador (permitido somente por RH ou Gerente).
 * Registra o reset na trilha de auditoria.
 */
export async function resetarPinColaborador(
  colaboradorId: string,
  usuarioResponsavelId: string,
  usuarioResponsavelNome: string,
  perfilResponsavel: string,
  motivoJustificativa: string,
): Promise<{ success: boolean; mensagem?: string }> {
  if (!['RH', 'Administrador', 'Gerente de Loja', 'Gerente'].includes(perfilResponsavel)) {
    return {
      success: false,
      mensagem: 'Permissão negada. Apenas RH ou Gerente de Loja podem resetar o PIN.',
    }
  }

  if (!motivoJustificativa.trim()) {
    return {
      success: false,
      mensagem: 'É obrigatório informar a justificativa do reset de PIN para a auditoria.',
    }
  }

  try {
    const agoraIso = new Date().toISOString()
    const colab = await pb.collection('colaboradores').getOne(colaboradorId)

    await pb.collection('colaboradores').update(colaboradorId, {
      pin_ponto_hash: '',
      pin_ponto_resetado_em: agoraIso,
      pin_ponto_resetado_por: `${usuarioResponsavelNome} (${perfilResponsavel})`,
    })

    // Registrar na auditoria
    await pb.collection('auditoria').create({
      usuario_id: usuarioResponsavelId,
      entidade: 'colaboradores',
      registro_id: colaboradorId,
      campo: 'RESET DE PIN PESSOAL DO PONTO',
      valor_anterior: 'HASH_EXISTENTE',
      valor_novo: 'PIN_RESETADO_AGUARDANDO_PRIMEIRO_ACESSO',
      justificativa: `PIN resetado por ${usuarioResponsavelNome} (${perfilResponsavel}) em ${agoraIso}. Motivo: ${motivoJustificativa}. Colaborador ${colab.nome_completo} criará novo PIN no próximo acesso.`,
    })

    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, mensagem: `Falha ao resetar PIN: ${msg}` }
  }
}
