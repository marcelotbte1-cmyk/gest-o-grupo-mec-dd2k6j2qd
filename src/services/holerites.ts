import pb from '@/lib/pocketbase/client'
import type { Colaborador, Loja } from '@/types'
import { lerColaboradorPinSessao } from '@/services/pontoBloqueio'

export type HoleriteStatus = 'importado' | 'aguardando_assinatura' | 'assinado'

export interface Holerite {
  id: string
  loja: string
  competencia: string // 'YYYY-MM'
  colaborador: string
  arquivo?: string
  status: HoleriteStatus
  enviado_em?: string
  assinado_em?: string
  ip_assinatura?: string
  assinatura_imagem?: string
  assinatura_nome?: string
  assinatura_cpf?: string
  token_assinatura?: string
  token_expira?: string
  usuario_id: string
  created: string
  updated: string
  expand?: {
    loja?: Loja
    colaborador?: Colaborador
  }
}

export interface HoleriteArquivoPendente {
  arquivo: File
  nomeArquivo: string
  cpfDetectado: string | null
  colaboradorSugerido: Colaborador | null
  colaboradorIdEscolhido: string | null
  jaExiste: boolean
}

/**
 * Normaliza CPF removendo pontuação e caracteres não-dígitos
 */
export function limparCpf(cpf: string | null | undefined): string {
  if (!cpf) return ''
  return cpf.replace(/\D/g, '')
}

/**
 * Tenta extrair CPF de 11 dígitos do nome do arquivo
 * Exemplo: 'holerite_12345678901_marcelo.pdf', '123.456.789-01.pdf', '05432198700.pdf'
 */
export function extrairCpfDoNomeArquivo(nomeArquivo: string): string | null {
  if (!nomeArquivo) return null
  // Regex 1: CPF formatado 000.000.000-00 ou 000000000-00
  const formatadoMatch = nomeArquivo.match(/\b(\d{3}\.?\d{3}\.?\d{3}[-_]?\d{2})\b/)
  if (formatadoMatch && formatadoMatch[1]) {
    const limpo = limparCpf(formatadoMatch[1])
    if (limpo.length === 11) return limpo
  }

  // Regex 2: sequência de 11 dígitos cercada por não-dígitos ou início/fim
  const digitosMatch = nomeArquivo.match(/(?:^|[^0-9])(\d{11})(?:[^0-9]|$)/)
  if (digitosMatch && digitosMatch[1]) {
    return digitosMatch[1]
  }

  return null
}

/**
 * Gera token seguro para link de assinatura
 */
export function gerarTokenHolerite(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let res = 'h_'
  for (let i = 0; i < 40; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return res
}

/**
 * URL do arquivo PDF do holerite
 */
export function getUrlArquivoHolerite(holerite: Holerite): string | null {
  if (!holerite.id || !holerite.arquivo) return null
  return pb.files.getUrl(holerite, holerite.arquivo)
}

/**
 * URL da imagem de assinatura do holerite
 */
export function getUrlAssinaturaHolerite(holerite: Holerite): string | null {
  if (!holerite.id || !holerite.assinatura_imagem) return null
  return pb.files.getUrl(holerite, holerite.assinatura_imagem)
}

/**
 * Resolve o colaborador vinculado ao usuário logado quando ele é Funcionário
 * (perfil) ou está em sessão PIN de colaborador (terminal Loja).
 * Vínculo por email; fallback por nome completo (mesmo padrão da folha de ponto).
 */
let cacheColaboradorFuncionario: { chave: string; id: string | null } | null = null

async function resolverColaboradorDoUsuarioLogado(): Promise<string | null> {
  const pin = lerColaboradorPinSessao()
  if (pin?.id) return pin.id

  const auth = (pb.authStore as any)?.record || (pb.authStore as any)?.model || null
  const perfil = String(auth?.perfil || '').trim()
  if (perfil !== 'Funcionário') return null

  const email = String(auth?.email || '')
    .toLowerCase()
    .trim()
  const nome = String(auth?.name || '').trim()
  const chave = `${perfil}|${email}|${nome}`
  if (cacheColaboradorFuncionario && cacheColaboradorFuncionario.chave === chave) {
    return cacheColaboradorFuncionario.id
  }

  let id: string | null = null
  if (email) {
    id = await pb
      .collection('colaboradores')
      .getFirstListItem(`email = '${email}'`)
      .then((c: Colaborador) => c.id)
      .catch(() => null)
  }
  if (!id && nome) {
    id = await pb
      .collection('colaboradores')
      .getFirstListItem(`nome_completo ~ '${nome}'`)
      .then((c: Colaborador) => c.id)
      .catch(() => null)
  }

  cacheColaboradorFuncionario = { chave, id }
  return id
}

/**
 * Lista holerites de uma loja e competência.
 * Funcionário (ou sessão PIN de colaborador) recebe SOMENTE os holerites do
 * próprio colaborador, em todas as competências. Sem vínculo resolvido,
 * a lista vem vazia — nunca os holerites de todos.
 */
export async function listarHolerites(filtros: {
  lojaId?: string
  competencia?: string
  status?: HoleriteStatus
}): Promise<Holerite[]> {
  const conds: string[] = []

  const pin = lerColaboradorPinSessao()
  const perfilLogado = String((pb.authStore as any)?.record?.perfil || '').trim()
  const ehFuncionario = !!pin || perfilLogado === 'Funcionário'
  if (ehFuncionario) {
    const colaboradorId = await resolverColaboradorDoUsuarioLogado()
    if (!colaboradorId) return []
    conds.push(`colaborador = '${colaboradorId}'`)
  }

  if (filtros.lojaId && filtros.lojaId !== 'todas') {
    conds.push(`loja = '${filtros.lojaId}'`)
  }
  if (filtros.competencia) {
    conds.push(`competencia = '${filtros.competencia}'`)
  }
  if (filtros.status) {
    conds.push(`status = '${filtros.status}'`)
  }

  const filter = conds.join(' && ')

  return pb.collection('holerites').getFullList<Holerite>({
    filter: filter || undefined,
    sort: 'created',
    expand: 'colaborador,loja',
  })
}

/**
 * 13º: apenas as competências de novembro e dezembro admitem um 3º holerite
 * por colaborador (13º integral ou adiantamento de 13º). Demais meses: 2.
 */
export function competenciaPermite13o(competencia: string): boolean {
  const mes = Number(String(competencia || '').slice(5, 7))
  return mes === 11 || mes === 12
}

/**
 * Cria ou substitui (re-upload) um holerite para colaborador + loja + competência
 */
export async function salvarHolerite({
  lojaId,
  competencia,
  colaboradorId,
  arquivo,
  usuarioId,
  forcarNovo,
}: {
  lojaId?: string | null
  competencia: string
  colaboradorId?: string | null
  arquivo: File
  usuarioId: string
  /** 13º: quando true e a competência é nov/dez, cria um NOVO holerite em vez de substituir o existente (admite até 3 por colaborador). */
  forcarNovo?: boolean
}): Promise<Holerite> {
  if (!usuarioId) {
    throw new Error('usuario_id é obrigatório para registrar holerite.')
  }

  // Idempotência: verificar se já existe holerite nesta competência
  // Se tiver colaborador definido: busca por colaborador + competência (ou colaborador + loja + competência)
  // Se não tiver colaborador: busca por mesmo nome de arquivo + competência para não duplicar
  let filtroExistente = ''
  if (colaboradorId) {
    filtroExistente = `competencia = '${competencia}' && colaborador = '${colaboradorId}'`
  } else if (lojaId) {
    filtroExistente = `competencia = '${competencia}' && loja = '${lojaId}' && colaborador = ''`
  }

  let existentes: Holerite[] = []
  if (filtroExistente) {
    existentes = await pb.collection('holerites').getFullList<Holerite>({
      filter: filtroExistente,
      sort: 'created',
    })
  }

  // 13º salário: em competências de novembro e dezembro a folha admite um 3º
  // holerite por colaborador (13º integral ou adiantamento de 13º), além do
  // salário e do adiantamento normais. Nos demais meses o limite segue 2.
  const competenciaPermiteTerceiro = competenciaPermite13o(competencia)
  const criarNovoDecimoTerceiro =
    Boolean(forcarNovo) && competenciaPermiteTerceiro && existentes.length < 3

  const formData = new FormData()
  formData.append('arquivo', arquivo)
  if (lojaId) {
    formData.append('loja', lojaId)
  }
  formData.append('competencia', competencia)
  if (colaboradorId) {
    formData.append('colaborador', colaboradorId)
  }
  formData.append('status', 'importado')
  formData.append('usuario_id', usuarioId)

  let registro: Holerite

  if (existentes.length > 0 && !criarNovoDecimoTerceiro) {
    // Com o flag do 13º ativo em nov/dez, a substituição (re-upload) mira o
    // holerite mais recente (o do 13º); sem o flag, o mais antigo (salário).
    const existente =
      forcarNovo && competenciaPermiteTerceiro ? existentes[existentes.length - 1] : existentes[0]
    if (existente.status === 'assinado') {
      throw new Error(
        'Este holerite já está assinado e não pode ser substituído ou alterado (registro imutável).',
      )
    }

    // Resetar token e campos de assinatura caso esteja sendo substituído
    formData.append('token_assinatura', '')
    formData.append('token_expira', '')
    formData.append('enviado_em', '')

    registro = await pb.collection('holerites').update<Holerite>(existente.id, formData, {
      expand: 'colaborador,loja',
    })

    // Auditoria com usuario_id obrigatório
    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioId,
        entidade: 'holerites',
        registro_id: registro.id,
        campo: 'SUBSTITUIÇÃO DE ARQUIVO DE HOLERITE',
        valor_anterior: existente.arquivo || '',
        valor_novo: arquivo.name,
        justificativa: `Arquivo do holerite substituído pelo usuário para ${competencia}.`,
      })
    } catch (errAudit) {
      console.warn('Falha na auditoria de substituição do holerite:', errAudit)
    }
  } else {
    registro = await pb.collection('holerites').create<Holerite>(formData, {
      expand: 'colaborador,loja',
    })

    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioId,
        entidade: 'holerites',
        registro_id: registro.id,
        campo: 'IMPORTAÇÃO DE HOLERITE',
        valor_anterior: '',
        valor_novo: arquivo.name,
        justificativa: `Holerite importado para a competência ${competencia}.`,
      })
    } catch (errAudit) {
      console.warn('Falha na auditoria de criação do holerite:', errAudit)
    }
  }

  return registro
}

/**
 * Envia um ou múltiplos holerites para assinatura eletrônica
 * Gera token com validade de 30 dias e cria notificação para o colaborador
 */
export async function enviarHoleritesParaAssinatura({
  holeriteIds,
  usuarioId,
}: {
  holeriteIds: string[]
  usuarioId: string
}): Promise<{ sucesso: number; erros: string[] }> {
  if (!usuarioId) {
    throw new Error('usuario_id é obrigatório para enviar holerites.')
  }

  const erros: string[] = []
  let sucesso = 0

  const agora = new Date()
  const expira = new Date()
  expira.setDate(agora.getDate() + 30) // 30 dias
  const agoraIso = agora.toISOString()
  const expiraIso = expira.toISOString()

  for (const id of holeriteIds) {
    try {
      const holerite = await pb.collection('holerites').getOne<Holerite>(id, {
        expand: 'colaborador,loja',
      })

      if (holerite.status === 'assinado') {
        erros.push(`Holerite #${id} já está assinado e não pode ser reenviado.`)
        continue
      }

      const token = holerite.token_assinatura || gerarTokenHolerite()

      await pb.collection('holerites').update(id, {
        status: 'aguardando_assinatura',
        enviado_em: agoraIso,
        token_assinatura: token,
        token_expira: expiraIso,
        usuario_id: usuarioId,
      })

      // Criar notificação no mesmo mecanismo do pré-cadastro/folha de ponto
      const colabNome = holerite.expand?.colaborador?.nome_completo || 'Colaborador'
      const lojaNome = holerite.expand?.loja?.nome || 'Loja'
      const linkPublico = `/assinar-holerite/${token}`

      try {
        await pb.collection('notificacoes').create({
          titulo: `Holerite Disponível para Assinatura (${holerite.competencia})`,
          descricao: `Holerite da competência ${holerite.competencia} enviado para ${colabNome} (${lojaNome}).`,
          perfil_alvo: 'Colaborador',
          lida: false,
          link: linkPublico,
        })
      } catch (errNotif) {
        console.warn('Aviso: falha ao criar notificação de holerite:', errNotif)
      }

      // Auditoria individual
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId,
          entidade: 'holerites',
          registro_id: id,
          campo: 'DISPARO DE LINK PARA ASSINATURA DE HOLERITE',
          valor_anterior: holerite.status,
          valor_novo: 'aguardando_assinatura',
          justificativa: `Link de assinatura de holerite gerado com validade de 30 dias (${token}).`,
        })
      } catch (errAudit) {
        console.warn('Falha na auditoria do envio de holerite:', errAudit)
      }

      sucesso++
    } catch (err: any) {
      erros.push(`Erro no holerite #${id}: ${err.message || 'Falha ao enviar'}`)
    }
  }

  return { sucesso, erros }
}

/**
 * Consulta pública de holerite por token para visualização na tela do celular
 */
export async function obterHoleritePorToken(token: string): Promise<{
  holerite: Holerite & { arquivo_url?: string | null; assinatura_imagem_url?: string | null }
  expirado: boolean
}> {
  if (!token || !token.trim()) {
    throw new Error('Token de assinatura não fornecido.')
  }

  const tokenLimpo = encodeURIComponent(token.trim())
  const resp = await pb.send<{
    holerite: Holerite & { arquivo_url?: string | null; assinatura_imagem_url?: string | null }
    expirado: boolean
  }>(`/backend/v1/holerites/assinatura/${tokenLimpo}`, {
    method: 'GET',
  })

  return resp
}

/**
 * Assina eletronicamente o holerite via endpoint backend (captura IP real)
 */
export async function assinarHoleritePorToken({
  token,
  cpf,
  nome,
  imagemBase64,
}: {
  token: string
  cpf: string
  nome?: string
  imagemBase64?: string
}): Promise<{
  success: boolean
  message: string
  holerite_id: string
  assinado_em: string
  ip_assinatura: string
}> {
  if (!token || !token.trim()) {
    throw new Error('Token de assinatura não fornecido.')
  }

  const tokenLimpo = encodeURIComponent(token.trim())
  const resp = await pb.send<{
    success: boolean
    message: string
    holerite_id: string
    assinado_em: string
    ip_assinatura: string
  }>(`/backend/v1/holerites/assinatura/${tokenLimpo}`, {
    method: 'POST',
    body: {
      cpf,
      nome,
      imagem_base64: imagemBase64,
    },
  })

  return resp
}

/**
 * Exclui holerite se NÃO estiver assinado
 */
export async function excluirHolerite(id: string, usuarioId: string): Promise<void> {
  const holerite = await pb.collection('holerites').getOne<Holerite>(id)
  if (holerite.status === 'assinado') {
    throw new Error('Holerite assinado é imutável e não pode ser excluído.')
  }

  await pb.collection('holerites').delete(id)

  try {
    await pb.collection('auditoria').create({
      usuario_id: usuarioId,
      entidade: 'holerites',
      registro_id: id,
      campo: 'EXCLUSÃO DE HOLERITE',
      valor_anterior: holerite.arquivo || '',
      valor_novo: 'EXCLUÍDO',
      justificativa: `Holerite excluído pelo usuário antes da assinatura.`,
    })
  } catch (errAudit) {
    console.warn('Falha na auditoria de exclusão de holerite:', errAudit)
  }
}

/**
 * Desfaz a assinatura de um holerite, limpando os dados de assinatura
 * e retornando o status para 'aguardando_assinatura', mantendo o
 * token_assinatura e token_expira para que o mesmo link permaneça válido.
 * Registra a ação na auditoria com usuario_id.
 */
export async function desfazerAssinaturaHolerite(
  id: string,
  usuarioId: string,
  nomeUsuario?: string,
): Promise<Holerite> {
  if (!id) {
    throw new Error('ID do holerite é obrigatório.')
  }
  if (!usuarioId) {
    throw new Error('ID do usuário é obrigatório para registrar a auditoria.')
  }

  // Tentar primeiro via endpoint backend dedicado
  try {
    const res = await pb.send<{
      success: boolean
      message: string
      holerite_id: string
      status: string
    }>(`/backend/v1/holerites/reverter-assinatura/${id}`, {
      method: 'POST',
    })
    if (res?.success) {
      // Buscar registro atualizado
      return await pb.collection('holerites').getOne<Holerite>(id, {
        expand: 'colaborador,colaborador.cargo_id,loja',
      })
    }
  } catch (errHook: any) {
    console.warn(
      'Aviso: chamada ao endpoint de reverter assinatura falhou, aplicando fallback via records API:',
      errHook,
    )
  }

  // Fallback direto via records API
  const holeriteAtual = await pb.collection('holerites').getOne<Holerite>(id, {
    expand: 'colaborador',
  })

  if (holeriteAtual.status !== 'assinado') {
    throw new Error(
      `O holerite não está com status assinado (status atual: ${holeriteAtual.status}).`,
    )
  }

  const assinadoEmAnt = holeriteAtual.assinado_em
  const cpfAnt = holeriteAtual.assinatura_cpf
  const nomeAnt = holeriteAtual.assinatura_nome
  const ipAnt = holeriteAtual.ip_assinatura
  const tokenAtual = holeriteAtual.token_assinatura
  const tokenExpiraAtual = holeriteAtual.token_expira

  const atualizado = await pb.collection('holerites').update<Holerite>(
    id,
    {
      status: 'aguardando_assinatura',
      assinado_em: null,
      assinatura_cpf: '',
      assinatura_nome: '',
      ip_assinatura: '',
      assinatura_imagem: null,
      token_assinatura: tokenAtual,
      token_expira: tokenExpiraAtual,
    },
    {
      expand: 'colaborador,colaborador.cargo_id,loja',
    },
  )

  try {
    await pb.collection('auditoria').create({
      usuario_id: usuarioId,
      entidade: 'holerites',
      registro_id: id,
      campo: 'REVERSÃO DE ASSINATURA DE HOLERITE',
      valor_anterior: 'assinado',
      valor_novo: 'aguardando_assinatura',
      justificativa: `Assinatura do holerite revertida por ${nomeUsuario || 'usuário RH/Admin'}. Dados anteriores: CPF ${cpfAnt || '—'}, Nome: ${nomeAnt || '—'}, IP: ${ipAnt || '—'}, Assinado em: ${assinadoEmAnt || '—'}. Link de assinatura mantido ativo.`,
    })
  } catch (errAudit) {
    console.warn('Falha ao registrar auditoria de reversão de holerite:', errAudit)
  }

  return atualizado
}
