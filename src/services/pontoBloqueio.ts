// Bloqueio por prazo de 3 DIAS CORRIDOS (B1), ciclo de correção do gerente (B2) e
// reabertura somente RH/Admin (B3) — regras da folha de ponto.
// O backend (pocketbase/hooks/ponto_bloqueio.js) é a autoridade: repete aqui o mesmo
// cálculo para travar os campos na tela antes de o servidor recusar o update.

export interface LancamentoPontoDia {
  id: string
  data?: string
  preenchido_em?: string
  correcao_solicitada?: boolean
  correcao_obs?: string
  reaberto_ate?: string
  tipo_dia?: string
  justificativa?: string
  eh_folga?: boolean
  falta?: boolean
  [campo: string]: any
}

export type PapelPonto = 'funcionario' | 'gerente' | 'rh' | 'admin'

// Terminal "Loja": sessão do colaborador autenticado por CPF+PIN (via
// ModalIdentificacaoColaboradorLoja, armazenada em sessionStorage) —
// enquanto existir, o mapeamento 'Loja'→'gerente' NÃO se aplica: a sessão
// é de FUNCIONÁRIO editando somente a própria folha.
export interface SessaoColabPin {
  id: string
  nome_completo: string
}

const CHAVE_SESSAO_COLAB_PIN = 'mec_sessao_colab_pin'

export function definirColaboradorPinSessao(
  info: { id: string; nome_completo: string } | null,
): void {
  try {
    if (!info || !info.id) {
      sessionStorage.removeItem(CHAVE_SESSAO_COLAB_PIN)
    } else {
      sessionStorage.setItem(
        CHAVE_SESSAO_COLAB_PIN,
        JSON.stringify({ id: info.id, nome_completo: info.nome_completo || '' }),
      )
    }
  } catch {
    // sessionStorage indisponível: segue sem sessão de PIN
  }
}

export function lerColaboradorPinSessao(): SessaoColabPin | null {
  try {
    const bruto = sessionStorage.getItem(CHAVE_SESSAO_COLAB_PIN)
    if (!bruto) return null
    const dados = JSON.parse(bruto)
    if (!dados || !dados.id) return null
    return { id: String(dados.id), nome_completo: String(dados.nome_completo || '') }
  } catch {
    return null
  }
}

export function papelPonto(
  perfil?: string,
  isAdmin?: boolean,
  colabPinAtivo?: boolean,
): PapelPonto {
  if (colabPinAtivo) return 'funcionario'
  const p = (perfil || '').trim()
  if (isAdmin || p === 'Administrador') return 'admin'
  if (p === 'RH') return 'rh'
  if (p === 'Gerente de Loja' || p === 'Gerente' || p === 'Loja') return 'gerente'
  return 'funcionario'
}

export const isRhOuAdmin = (papel: PapelPonto) => papel === 'rh' || papel === 'admin'

// Gerente/Loja NUNCA edita folha de funcionário (B2/B3) — só pode marcar
// inconsistências e "Solicitar correção" na conferência mensal.
export const podeEditarFolhaPonto = (papel: PapelPonto, statusFolha: string): boolean => {
  if (statusFolha === 'Fechada') return false
  return papel === 'funcionario' || isRhOuAdmin(papel)
}

function parseDataSegura(valor?: string): Date | null {
  if (!valor) return null
  const d = new Date(String(valor).replace(' ', 'T'))
  return isNaN(d.getTime()) ? null : d
}

function fimDoDia(d: Date): Date {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

// Prazo de edição: 23:59:59 do 3º DIA CORRIDO a contar do dia do PREENCHIMENTO
// (não da data de referência da batida) — quem preenche atrasado ainda ajusta
// por 3 dias corridos. Contagem simples pelo calendário: sem pular fim de
// semana nem feriado.
export function prazoEdicaoDmaisUm(preenchidoEm?: string): Date | null {
  const d = parseDataSegura(preenchidoEm)
  if (!d) return null
  const prazo = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  prazo.setDate(prazo.getDate() + 3)
  return fimDoDia(prazo)
}

export function diaTrancadoPorPreenchimento(
  lanc: LancamentoPontoDia,
  agora: Date = new Date(),
): boolean {
  const prazo = prazoEdicaoDmaisUm(lanc?.preenchido_em)
  return !!prazo && agora.getTime() > prazo.getTime()
}

// Dia editável pelo FUNCIONÁRIO:
//  - folha Fechada tranca tudo (como hoje);
//  - correção solicitada pelo gerente: editável ATÉ O FIM DO MÊS de referência
//    OU até salvar a correção (o que vier primeiro) — depois tranca de novo;
//  - sem correção: até 23:59 do 3º dia corrido do preenchimento.
export function diaEditavelFuncionario(
  lanc: LancamentoPontoDia,
  statusFolha: string,
  agora: Date = new Date(),
): boolean {
  if (!lanc) return false
  if (statusFolha === 'Fechada') return false
  if (lanc.correcao_solicitada) {
    const ate = parseDataSegura(lanc.reaberto_ate)
    if (ate) return agora.getTime() <= fimDoDia(ate).getTime()
    return true // reaberto sem prazo definido: editável até salvar a correção
  }
  // Reabertura DIRETA do dia por RH/Administrador (justificativa auditada):
  // o dia volta a ser editável pelo funcionário pela MESMA janela de 3 dias
  // corridos da reabertura (reaberto_ate estampado no momento em que o
  // RH/Admin reabriu).
  const reabertoAte = parseDataSegura(lanc.reaberto_ate)
  if (reabertoAte) {
    return agora.getTime() <= fimDoDia(reabertoAte).getTime()
  }
  return !diaTrancadoPorPreenchimento(lanc, agora)
}

// Dia reaberto DIRETAMENTE por RH/Administrador e ainda dentro do prazo
// (destaque visual na grade, distinto do ciclo de correção do gerente).
export function diaReabertoPorRHAdmin(lanc: LancamentoPontoDia, agora: Date = new Date()): boolean {
  if (!lanc?.reaberto_ate || lanc.correcao_solicitada) return false
  const ate = parseDataSegura(lanc.reaberto_ate)
  if (!ate) return false
  return agora.getTime() <= fimDoDia(ate).getTime()
}

// Último dia do mês de referência da folha (competência 'YYYY-MM-DD[THH...]' ou 'YYYY-MM')
// — usado como reaberto_ate do ciclo de correção.
export function fimDoMesCompetencia(competencia?: string): string {
  if (!competencia) return ''
  const texto = String(competencia)
  const partes = texto.split('-')
  const ano = parseInt(partes[0] || '', 10)
  const mes = parseInt(partes[1] || '', 10)
  if (!ano || !mes) return ''
  const ultimo = new Date(ano, mes, 0) // dia 0 do mês seguinte = último dia do mês
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${ano}-${pad(mes)}-${pad(ultimo.getDate())} 23:59:59.000Z`
}

// Dia com o ciclo de correção ATIVO (destaque 'Correção solicitada pelo gerente'):
// marcado pelo gerente, ainda sem resolução e dentro da janela (reaberto_ate).
export function diaEmCorrecaoAtiva(lanc: LancamentoPontoDia, agora: Date = new Date()): boolean {
  if (!lanc?.correcao_solicitada) return false
  if (lanc.correcao_resolvida_em) return false
  const ate = parseDataSegura(lanc.reaberto_ate)
  if (ate) return agora.getTime() <= fimDoDia(ate).getTime()
  return true
}

export interface MarcacaoCorrecao {
  dias: LancamentoPontoDia[]
  observacao: string
}

// Motivo exibido no indicador do dia (texto linear, sem badges).
export function motivoTrancadoDia(lanc: LancamentoPontoDia, statusFolha: string): string {
  if (statusFolha === 'Fechada') return 'Folha fechada — reabertura somente por RH/Administrador'
  if (lanc.correcao_solicitada) return 'Correção solicitada pelo gerente'
  if (diaTrancadoPorPreenchimento(lanc))
    return 'Prazo de ajuste encerrado (3 dias corridos do preenchimento) — reabertura somente por RH/Administrador'
  return ''
}
