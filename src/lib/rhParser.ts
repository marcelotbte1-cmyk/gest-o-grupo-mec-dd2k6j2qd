import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import type {
  Cargo,
  Colaborador,
  ContratoTrabalho,
  FeriasEvento,
  FeriasPeriodo,
  FolgaMovimento,
  Loja,
} from '@/types'
import { getOrCreateCargo } from '@/services/rh'

export interface RowColaboradorImport {
  originalIndex: number
  nome_completo: string
  situacao: 'Ativo' | 'Inativo'
  cargo_nome: string
  loja_atuante_nome: string
  loja_registro_nome: string
  data_admissao: string
  data_nascimento: string
  cpf: string // Preservar texto com zeros
  rg: string
  ctps: string
  pis: string
  celular: string
  email: string
  endereco: string
  complemento: string
  bairro: string
  cidade: string
  cep: string
  estado_civil: string
  possui_filhos: boolean
  qtd_filhos: number
  contato_emergencia: string
  nome_mae: string
  // Status de validação
  statusValidacao: 'valido' | 'alerta' | 'erro'
  erros: string[]
  // IDs reconciliados
  cargo_id?: string
  loja_atuante_id?: string
  loja_registro_id?: string
}

export interface RowContratoImport {
  originalIndex: number
  nome_colaborador: string
  cpf: string
  data_inicio: string
  primeira_prorrogacao: string
  segunda_prorrogacao: string
  contrato_experiencia: boolean
  situacao: 'Ativo' | 'Prorrogado' | 'Efetivado' | 'Rescindido'
  data_rescisao: string
  observacoes: string
  statusValidacao: 'valido' | 'alerta' | 'erro'
  erros: string[]
  colaborador_id?: string
}

export interface RowFolgaImport {
  originalIndex: number
  nome_colaborador: string
  cpf: string
  data: string
  tipo: 'Crédito de folga' | 'Concessão' | 'Ajuste' | 'Cancelamento'
  qtd_dias: number
  motivo: string
  observacao: string
  statusValidacao: 'valido' | 'alerta' | 'erro'
  erros: string[]
  colaborador_id?: string
}

export interface RowFeriasImport {
  originalIndex: number
  nome_colaborador: string
  cpf: string
  inicio_aquisitivo: string
  fim_aquisitivo: string
  limite_concessao: string
  situacao: 'Dentro do prazo' | 'A vencer' | 'Vencido' | 'Programado' | 'Usufruído'
  inicio_planejado?: string
  fim_planejado?: string
  dias_planejados?: number
  inicio_realizado?: string
  fim_realizado?: string
  dias_realizados?: number
  venda_abono_dias?: number
  statusValidacao: 'valido' | 'alerta' | 'erro'
  erros: string[]
  colaborador_id?: string
  periodo_id?: string
}

export interface PlanilhaRHParseResult {
  colaboradores: RowColaboradorImport[]
  contratos: RowContratoImport[]
  folgas: RowFolgaImport[]
  ferias: RowFeriasImport[]
  resumo: {
    totalColaboradores: number
    colaboradoresValidos: number
    colaboradoresComErro: number
    totalContratos: number
    totalFolgas: number
    totalFerias: number
  }
}

/**
 * Normaliza textos (remove acentos, espaços extras e lower)
 */
export function normalizarString(val: any): string {
  if (val === null || val === undefined) return ''
  return String(val)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Normaliza datas do formato Excel (numérico ou string DD/MM/AAAA) para YYYY-MM-DD
 */
export function normalizarDataExcel(val: any): string {
  if (!val) return ''

  // Se for número serial do Excel
  if (typeof val === 'number') {
    try {
      const utcDays = Math.floor(val - 25569)
      const utcValue = utcDays * 86400
      const dateInfo = new Date(utcValue * 1000)
      return dateInfo.toISOString().split('T')[0]
    } catch (_) {
      return ''
    }
  }

  const s = String(val).trim()
  if (!s) return ''

  // Se já for YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.substring(0, 10)
  }

  // Se for DD/MM/YYYY
  const partes = s.split(/[/\-.]/)
  if (partes.length === 3) {
    let dia = partes[0]
    let mes = partes[1]
    let ano = partes[2]

    if (ano.length === 2) {
      ano = `20${ano}`
    }

    if (ano.length === 4 && dia.length <= 2 && mes.length <= 2) {
      return `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
    }
  }

  return ''
}

/**
 * Preserva zeros à esquerda e formata CPF
 */
export function normalizarCpfTexto(val: any): string {
  if (!val) return ''
  let s = String(val).trim().replace(/\D/g, '')
  if (!s) return ''
  if (s.length < 11) {
    s = s.padStart(11, '0')
  }
  if (s.length === 11) {
    return `${s.substring(0, 3)}.${s.substring(3, 6)}.${s.substring(6, 9)}-${s.substring(9, 11)}`
  }
  return s
}

/**
 * Reconcilia nome de loja com a lista do PocketBase
 */
export function reconciliarLoja(nomeOuCodigo: string, lojas: Loja[]): Loja | undefined {
  if (!nomeOuCodigo) return undefined
  const norm = normalizarString(nomeOuCodigo)

  // 1. Tentar por código exato (L01, L02, L03...)
  const porCodigo = lojas.find((l) => normalizarString(l.codigo) === norm)
  if (porCodigo) return porCodigo

  // 2. Tentar por nome ou se o código/nome está contido
  const porNome = lojas.find(
    (l) =>
      normalizarString(l.nome) === norm ||
      norm.includes(normalizarString(l.codigo)) ||
      normalizarString(l.nome).includes(norm),
  )
  if (porNome) return porNome

  // 3. Fallbacks comuns de apelidos
  if (norm.includes('pingo') || norm.includes('doce')) {
    return lojas.find((l) => l.codigo === 'L03')
  }
  if (
    norm.includes('matriz') ||
    norm.includes('taubate') ||
    norm.includes('loja 1') ||
    norm.includes('l01')
  ) {
    return lojas.find((l) => l.codigo === 'L01')
  }
  if (norm.includes('cacapava') || norm.includes('loja 2') || norm.includes('l02')) {
    return lojas.find((l) => l.codigo === 'L02')
  }

  return undefined
}

/**
 * Parser principal do XLSX
 */
export function parsePlanilhaRH(
  workbook: XLSX.WorkBook,
  lojasExistentes: Loja[],
  cargosExistentes: Cargo[],
  colaboradoresExistentes: Colaborador[],
): PlanilhaRHParseResult {
  const result: PlanilhaRHParseResult = {
    colaboradores: [],
    contratos: [],
    folgas: [],
    ferias: [],
    resumo: {
      totalColaboradores: 0,
      colaboradoresValidos: 0,
      colaboradoresComErro: 0,
      totalContratos: 0,
      totalFolgas: 0,
      totalFerias: 0,
    },
  }

  const sheetNames = workbook.SheetNames
  const mapaColabPorCpf = new Map<string, RowColaboradorImport>()
  const mapaColabPorNome = new Map<string, RowColaboradorImport>()

  // 1. ABA DE CADASTRO DE FUNCIONÁRIOS
  const colabSheetName =
    sheetNames.find(
      (n) =>
        normalizarString(n).includes('cadastro') ||
        normalizarString(n).includes('funcionar') ||
        normalizarString(n).includes('colaborad'),
    ) || sheetNames[0]

  if (colabSheetName && workbook.Sheets[colabSheetName]) {
    const rawRows = XLSX.utils.sheet_to_json<any>(workbook.Sheets[colabSheetName], { defval: '' })

    rawRows.forEach((row, idx) => {
      // Identificar colunas dinamicamente
      const chaves = Object.keys(row)
      const getVal = (termos: string[]) => {
        const k = chaves.find((chave) => {
          const n = normalizarString(chave)
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return k ? row[k] : ''
      }

      const nomeCompleto = String(getVal(['nome', 'funcionario', 'colaborador'])).trim()
      if (!nomeCompleto) return // Linha em branco

      const cpfRaw = getVal(['cpf'])
      const cpfNorm = normalizarCpfTexto(cpfRaw)
      const rg = String(getVal(['rg'])).trim()
      const ctps = String(getVal(['ctps', 'carteira'])).trim()
      const pis = String(getVal(['pis', 'pasep'])).trim()

      const cargoNome = String(getVal(['cargo', 'funcao', 'ocupacao'])).trim()
      const lojaAtuanteNome = String(
        getVal(['atuante', 'loja atual', 'loja atuacao', 'loja']),
      ).trim()
      const lojaRegistroNome = String(getVal(['registro', 'empresa registro', 'cnpj'])).trim()

      const dataAdmissao = normalizarDataExcel(getVal(['admissao', 'data de admissao', 'inicio']))
      const dataNasc = normalizarDataExcel(getVal(['nascimento', 'data nascimento', 'nasc']))

      const celular = String(getVal(['celular', 'telefone', 'whatsapp', 'fone'])).trim()
      const email = String(getVal(['email', 'e-mail'])).trim()

      const endereco = String(getVal(['endereco', 'rua', 'logradouro'])).trim()
      const complemento = String(getVal(['complemento'])).trim()
      const bairro = String(getVal(['bairro'])).trim()
      const cidade = String(getVal(['cidade'])).trim()
      const cep = String(getVal(['cep'])).trim()

      const estadoCivil = String(getVal(['estado civil', 'civil'])).trim()
      const filhosVal = getVal(['filhos', 'tem filhos', 'possui filhos'])
      const possuiFilhos =
        filhosVal === true ||
        ['sim', 's', 'true', '1'].includes(normalizarString(filhosVal)) ||
        Number(filhosVal) > 0
      const qtdFilhos =
        Number(getVal(['qtd', 'quantidade filhos', 'numero filhos'])) || (possuiFilhos ? 1 : 0)

      const contatoEmergencia = String(getVal(['emergencia', 'contato'])).trim()
      const nomeMae = String(getVal(['mae', 'nome da mae', 'filiacao'])).trim()

      const situacaoRaw = normalizarString(getVal(['situacao', 'status', 'ativo']))
      const situacao: 'Ativo' | 'Inativo' =
        situacaoRaw.includes('inativ') ||
        situacaoRaw.includes('deslig') ||
        situacaoRaw.includes('demit')
          ? 'Inativo'
          : 'Ativo'

      // Validação e Reconciliação
      const erros: string[] = []

      // Reconciliar Loja
      const lojaAtuanteObj = reconciliarLoja(lojaAtuanteNome, lojasExistentes)
      const lojaRegistroObj = lojaRegistroNome
        ? reconciliarLoja(lojaRegistroNome, lojasExistentes)
        : lojaAtuanteObj

      if (!lojaAtuanteObj) {
        erros.push(`Loja atuante "${lojaAtuanteNome || 'Vazia'}" não encontrada no sistema`)
      }

      // Reconciliar Cargo
      let cargoObj = cargosExistentes.find(
        (c) => normalizarString(c.nome) === normalizarString(cargoNome),
      )

      const item: RowColaboradorImport = {
        originalIndex: idx + 2,
        nome_completo: nomeCompleto,
        situacao,
        cargo_nome: cargoNome || 'A definir',
        loja_atuante_nome: lojaAtuanteNome,
        loja_registro_nome: lojaRegistroNome,
        data_admissao: dataAdmissao,
        data_nascimento: dataNasc,
        cpf: cpfNorm,
        rg,
        ctps,
        pis,
        celular,
        email,
        endereco,
        complemento,
        bairro,
        cidade,
        cep,
        estado_civil: estadoCivil,
        possui_filhos: possuiFilhos,
        qtd_filhos: qtdFilhos,
        contato_emergencia: contatoEmergencia,
        nome_mae: nomeMae,
        statusValidacao: erros.length > 0 ? 'alerta' : 'valido',
        erros,
        cargo_id: cargoObj?.id,
        loja_atuante_id: lojaAtuanteObj?.id,
        loja_registro_id: lojaRegistroObj?.id,
      }

      result.colaboradores.push(item)
      if (cpfNorm) mapaColabPorCpf.set(cpfNorm, item)
      mapaColabPorNome.set(normalizarString(nomeCompleto), item)
    })
  }

  // 2. ABA DE CONTRATOS
  const contratosSheetName = sheetNames.find(
    (n) => normalizarString(n).includes('contrat') || normalizarString(n).includes('experienc'),
  )

  if (contratosSheetName && workbook.Sheets[contratosSheetName]) {
    const rawContratos = XLSX.utils.sheet_to_json<any>(workbook.Sheets[contratosSheetName], {
      defval: '',
    })
    rawContratos.forEach((row, idx) => {
      const chaves = Object.keys(row)
      const getVal = (termos: string[]) => {
        const k = chaves.find((chave) => {
          const n = normalizarString(chave)
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return k ? row[k] : ''
      }

      const nomeColab = String(getVal(['nome', 'funcionario', 'colaborador'])).trim()
      const cpf = normalizarCpfTexto(getVal(['cpf']))
      if (!nomeColab && !cpf) return

      const dataInicio = normalizarDataExcel(getVal(['inicio', 'data inicio', 'admissao']))
      const pProrrogacao = normalizarDataExcel(
        getVal(['primeira', '1a prorrogacao', '1 prorrogacao']),
      )
      const sProrrogacao = normalizarDataExcel(
        getVal(['segunda', '2a prorrogacao', '2 prorrogacao']),
      )
      const rescisao = normalizarDataExcel(getVal(['rescisao', 'demissao', 'termino']))

      const situacaoRaw = normalizarString(getVal(['situacao', 'status']))
      let situacao: 'Ativo' | 'Prorrogado' | 'Efetivado' | 'Rescindido' = 'Ativo'
      if (situacaoRaw.includes('rescind') || situacaoRaw.includes('demit')) situacao = 'Rescindido'
      else if (situacaoRaw.includes('efetiv')) situacao = 'Efetivado'
      else if (situacaoRaw.includes('prorrog')) situacao = 'Prorrogado'

      const obs = String(getVal(['observ', 'obs', 'motivo'])).trim()

      const erros: string[] = []
      if (!dataInicio) erros.push('Data de início ausente')

      result.contratos.push({
        originalIndex: idx + 2,
        nome_colaborador: nomeColab,
        cpf,
        data_inicio: dataInicio,
        primeira_prorrogacao: pProrrogacao,
        segunda_prorrogacao: sProrrogacao,
        contrato_experiencia: true,
        situacao,
        data_rescisao: rescisao,
        observacoes: obs,
        statusValidacao: erros.length > 0 ? 'alerta' : 'valido',
        erros,
      })
    })
  }

  // 3. ABA DE CONTROLE DE FOLGAS
  const folgasSheetName = sheetNames.find(
    (n) => normalizarString(n).includes('folga') || normalizarString(n).includes('banco de hora'),
  )

  if (folgasSheetName && workbook.Sheets[folgasSheetName]) {
    const rawFolgas = XLSX.utils.sheet_to_json<any>(workbook.Sheets[folgasSheetName], {
      defval: '',
    })
    rawFolgas.forEach((row, idx) => {
      const chaves = Object.keys(row)
      const getVal = (termos: string[]) => {
        const k = chaves.find((chave) => {
          const n = normalizarString(chave)
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return k ? row[k] : ''
      }

      const nomeColab = String(getVal(['nome', 'funcionario', 'colaborador'])).trim()
      const cpf = normalizarCpfTexto(getVal(['cpf']))
      if (!nomeColab && !cpf) return

      const data = normalizarDataExcel(getVal(['data', 'data folga', 'dia']))
      const tipoRaw = normalizarString(getVal(['tipo', 'movimento']))
      let tipo: 'Crédito de folga' | 'Concessão' | 'Ajuste' | 'Cancelamento' = 'Crédito de folga'

      if (tipoRaw.includes('concess') || tipoRaw.includes('gozad') || tipoRaw.includes('usufru')) {
        tipo = 'Concessão'
      } else if (tipoRaw.includes('ajuste')) {
        tipo = 'Ajuste'
      } else if (tipoRaw.includes('cancel')) {
        tipo = 'Cancelamento'
      }

      const qtd = Number(getVal(['qtd', 'quantidade', 'dias'])) || 1
      const motivo = String(getVal(['motivo', 'justificativa'])).trim()
      const obs = String(getVal(['observ', 'obs'])).trim()

      const erros: string[] = []
      if (!data) erros.push('Data ausente')

      result.folgas.push({
        originalIndex: idx + 2,
        nome_colaborador: nomeColab,
        cpf,
        data: data || new Date().toISOString().split('T')[0],
        tipo,
        qtd_dias: Math.abs(qtd),
        motivo: motivo || 'Importação de histórico',
        observacao: obs,
        statusValidacao: erros.length > 0 ? 'alerta' : 'valido',
        erros,
      })
    })
  }

  // 4. ABA DE FÉRIAS / MAPA DE FÉRIAS
  const feriasSheetName = sheetNames.find(
    (n) => normalizarString(n).includes('ferias') || normalizarString(n).includes('mapa'),
  )

  if (feriasSheetName && workbook.Sheets[feriasSheetName]) {
    const rawFerias = XLSX.utils.sheet_to_json<any>(workbook.Sheets[feriasSheetName], {
      defval: '',
    })
    rawFerias.forEach((row, idx) => {
      const chaves = Object.keys(row)
      const getVal = (termos: string[]) => {
        const k = chaves.find((chave) => {
          const n = normalizarString(chave)
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return k ? row[k] : ''
      }

      const nomeColab = String(getVal(['nome', 'funcionario', 'colaborador'])).trim()
      const cpf = normalizarCpfTexto(getVal(['cpf']))
      if (!nomeColab && !cpf) return

      let iniAquisitivo = normalizarDataExcel(
        getVal(['inicio aquisitivo', 'aquisitivo inicio', 'aquisitivo']),
      )
      let fimAquisitivo = normalizarDataExcel(getVal(['fim aquisitivo', 'aquisitivo fim']))
      let limiteConcessao = normalizarDataExcel(getVal(['limite', 'concessao limite', 'concessao']))

      // Se tiver só início, calcular fim e limite
      if (iniAquisitivo && (!fimAquisitivo || !limiteConcessao)) {
        const dIni = new Date(iniAquisitivo)
        const dFim = new Date(dIni)
        dFim.setFullYear(dFim.getFullYear() + 1)
        dFim.setDate(dFim.getDate() - 1)
        const dLim = new Date(dFim)
        dLim.setFullYear(dLim.getFullYear() + 1)

        fimAquisitivo = fimAquisitivo || dFim.toISOString().split('T')[0]
        limiteConcessao = limiteConcessao || dLim.toISOString().split('T')[0]
      }

      const iniPlan = normalizarDataExcel(
        getVal(['inicio planejado', 'planejado inicio', 'programado']),
      )
      const fimPlan = normalizarDataExcel(getVal(['fim planejado', 'planejado fim']))
      const diasPlan = Number(getVal(['dias planejados', 'dias programados', 'dias'])) || 30

      const iniReal = normalizarDataExcel(
        getVal(['inicio realizado', 'realizado inicio', 'gozado']),
      )
      const fimReal = normalizarDataExcel(getVal(['fim realizado', 'realizado fim']))
      const diasReal = Number(getVal(['dias realizados', 'dias gozados'])) || 0
      const abono = Number(getVal(['abono', 'venda', 'pecuniario'])) || 0

      const situacaoRaw = normalizarString(getVal(['situacao', 'status']))
      let situacao: 'Dentro do prazo' | 'A vencer' | 'Vencido' | 'Programado' | 'Usufruído' =
        'Dentro do prazo'

      if (situacaoRaw.includes('usufru') || diasReal >= 30) situacao = 'Usufruído'
      else if (situacaoRaw.includes('vencid')) situacao = 'Vencido'
      else if (situacaoRaw.includes('a vencer')) situacao = 'A vencer'
      else if (situacaoRaw.includes('program') || iniPlan) situacao = 'Programado'

      result.ferias.push({
        originalIndex: idx + 2,
        nome_colaborador: nomeColab,
        cpf,
        inicio_aquisitivo: iniAquisitivo,
        fim_aquisitivo: fimAquisitivo,
        limite_concessao: limiteConcessao,
        situacao,
        inicio_planejado: iniPlan,
        fim_planejado: fimPlan,
        dias_planejados: diasPlan,
        inicio_realizado: iniReal,
        fim_realizado: fimReal,
        dias_realizados: diasReal,
        venda_abono_dias: abono,
        statusValidacao: !iniAquisitivo ? 'alerta' : 'valido',
        erros: !iniAquisitivo ? ['Período aquisitivo não especificado'] : [],
      })
    })
  }

  // Resumo
  result.resumo = {
    totalColaboradores: result.colaboradores.length,
    colaboradoresValidos: result.colaboradores.filter((c) => c.statusValidacao === 'valido').length,
    colaboradoresComErro: result.colaboradores.filter((c) => c.statusValidacao !== 'valido').length,
    totalContratos: result.contratos.length,
    totalFolgas: result.folgas.length,
    totalFerias: result.ferias.length,
  }

  return result
}
