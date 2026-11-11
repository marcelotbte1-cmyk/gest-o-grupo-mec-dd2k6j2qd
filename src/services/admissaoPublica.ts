import pb from '@/lib/pocketbase/client'
import type { Loja, Cargo, Colaborador } from '@/types'
import {
  limparCpf,
  formatarCpf,
  limparTelefone,
  limparCep,
  capitalizarNome,
  capitalizarCargo,
} from '@/lib/capitalizacao'

export interface CatalogoAdmissaoPublicoResponse {
  success?: boolean
  lojaSelecionada?: Loja | null
  lojas?: Loja[]
  cargos?: Cargo[]
}

export interface PreCadastroPayloadPublico {
  token?: string
  nome_completo: string
  cpf: string
  rg?: string
  ctps_numero?: string
  ctps_serie?: string
  ctps?: string
  pis?: string
  data_nascimento?: string
  nacionalidade?: string
  estado_civil?: string
  nome_mae?: string
  possui_filhos?: boolean
  qtd_filhos?: number
  celular: string
  email?: string
  contato_emergencia: string
  telefone_emergencia: string
  endereco: string
  endereco_numero: string
  complemento?: string
  bairro: string
  cidade: string
  cep: string
  loja_id: string
  cargo_id?: string
  cargo_pretendido_nome?: string
}

export interface SubmeterPreCadastroPublicoResponse {
  success?: boolean
  message?: string
  id?: string
  nome?: string
  situacao?: string
  colaborador?: Colaborador
}

/**
 * Retorna a base absoluta do PocketBase garantindo que rotas customizadas
 * (/backend/v1/...) chamadas a partir de hosts estáticos (ex: *.goskip.app)
 * alcancem o domínio correto do backend.
 */
export function getBackendBaseUrl(): string {
  const base = pb.baseUrl || ''
  return base.replace(/\/+$/, '')
}

/**
 * Carrega o catálogo público de admissão (lojas ativas, cargos ativos e
 * opcionalmente a loja selecionada pelo token).
 */
export async function obterCatalogoAdmissao(
  token?: string | null,
): Promise<CatalogoAdmissaoPublicoResponse> {
  const tokenLimpo = token ? token.trim() : ''
  const baseUrl = getBackendBaseUrl()
  const path = tokenLimpo
    ? `/backend/v1/admissao/catalogo?token=${encodeURIComponent(tokenLimpo)}`
    : '/backend/v1/admissao/catalogo'

  const fullUrl = `${baseUrl}${path}`

  // 1. Tentar primeiro fetch direto com fullUrl absoluta (não depende de authStore e não sofre com rotas relativas do host estático)
  try {
    const res = await fetch(fullUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    })
    if (res.ok) {
      const data = (await res.json()) as CatalogoAdmissaoPublicoResponse
      return data
    }
  } catch (errFetch) {
    console.warn('obterCatalogoAdmissao: fetch direto falhou, tentando pb.send:', errFetch)
  }

  // 2. Fallback: pb.send com fullUrl absoluta
  try {
    const data = await pb.send<CatalogoAdmissaoPublicoResponse>(fullUrl, {
      method: 'GET',
    })
    return data
  } catch (errPbSend) {
    console.warn('obterCatalogoAdmissao: pb.send com fullUrl falhou, tentando path:', errPbSend)
    // 3. Fallback: pb.send com path relativo (caso baseUrl já esteja no pb)
    return await pb.send<CatalogoAdmissaoPublicoResponse>(path, {
      method: 'GET',
    })
  }
}

/**
 * Submete o pré-cadastro pelo endpoint público do backend (/backend/v1/admissao/submeter),
 * que valida CPF, capitaliza campos, cria registro de auditoria com usuario_id e gera notificação para o RH.
 */
export async function submeterPreCadastroPublico(
  payload: PreCadastroPayloadPublico,
): Promise<SubmeterPreCadastroPublicoResponse> {
  const baseUrl = getBackendBaseUrl()
  const url = `${baseUrl}/backend/v1/admissao/submeter`

  const cpfDigits = limparCpf(payload.cpf)
  if (!cpfDigits || cpfDigits.length !== 11) {
    throw new Error('CPF inválido. Informe um CPF completo e válido com 11 dígitos.')
  }

  if (!payload.loja_id) {
    throw new Error('Loja pretendida é obrigatória. Selecione a unidade onde deseja trabalhar.')
  }

  const bodyData = {
    ...payload,
    cpf: formatarCpf(cpfDigits),
    nome_completo: capitalizarNome(payload.nome_completo.trim()),
    nome_mae: payload.nome_mae ? capitalizarNome(payload.nome_mae.trim()) : '',
    endereco: payload.endereco ? capitalizarNome(payload.endereco.trim()) : '',
    bairro: payload.bairro ? capitalizarNome(payload.bairro.trim()) : '',
    cidade: payload.cidade ? capitalizarNome(payload.cidade.trim()) : '',
    cargo_pretendido_nome: payload.cargo_pretendido_nome
      ? capitalizarCargo(payload.cargo_pretendido_nome.trim())
      : '',
    celular: limparTelefone(payload.celular),
    telefone_emergencia: limparTelefone(payload.telefone_emergencia),
    cep: limparCep(payload.cep),
  }

  // 1. Tentar fetch direto com URL absoluta
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(bodyData),
    })

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      const msg = data?.error || data?.message || `Erro ${response.status} ao enviar pré-cadastro.`
      throw new Error(msg)
    }

    return data as SubmeterPreCadastroPublicoResponse
  } catch (err: any) {
    // Se o erro for mensagem de validação retornada pela API, propagar direto
    if (err?.message && !err.message.includes('fetch')) {
      throw err
    }

    console.warn('submeterPreCadastroPublico: fetch falhou, tentando pb.send com fullUrl:', err)

    // 2. Fallback via pb.send com fullUrl
    try {
      const res = await pb.send<SubmeterPreCadastroPublicoResponse>(url, {
        method: 'POST',
        body: bodyData,
      })
      return res
    } catch (errPb: any) {
      if (errPb?.data?.error || errPb?.data?.message) {
        throw new Error(errPb.data.error || errPb.data.message)
      }
      throw errPb
    }
  }
}
