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
    .replace(/[:]+/g, '')
    .toLowerCase()
}

/**
 * Capitaliza nomes próprios: 1ª maiúscula por palavra, conectivos minúsculos (de, da, do, dos, das, e)
 */
export function capitalizarNome(texto: string): string {
  if (!texto) return ''
  const conectivos = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
  // Preserva múltiplos espaços ou pontuação básica
  const palavras = texto.trim().split(/\s+/)
  return palavras
    .map((palavra, idx) => {
      // Se tiver parênteses ou traço, tratar partes
      const lower = palavra.toLowerCase()
      if (idx > 0 && conectivos.has(lower)) {
        return lower
      }
      // Se for abreviação com ponto tipo "S.A." ou números
      if (/^[0-9]+$/.test(palavra)) return palavra
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

/**
 * Capitaliza a parte do nome em strings como "Maria Silva (12) 99999-9999" ou "João de Souza - 11988887777"
 * sem estragar os números de telefone da mesma célula.
 */
export function capitalizarNomeComTelefone(texto: string): string {
  if (!texto) return ''
  // Identifica onde começam os telefones / parênteses de ddd ou números longos
  // Ex: "Maria da silva 12988888888" ou "Maria da silva (12) 98888-8888" ou "Maria da Silva - 12 99999-9999"
  // Separamos a parte textual inicial da parte de contato/números
  const match = texto.match(/^([^\d(]+)(.*)$/)
  if (match) {
    const parteNome = match[1]
    const parteResto = match[2]
    return `${capitalizarNome(parteNome.trim())} ${parteResto.trim()}`.trim()
  }
  return capitalizarNome(texto)
}

/**
 * Normaliza datas do formato Excel (numérico ou string DD/MM/AAAA) para YYYY-MM-DD
 */
export function normalizarDataExcel(val: any): string {
  if (!val) return ''

  // Se for objeto Date (quando o XLSX usa cellDates: true)
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const ano = val.getFullYear()
    const mes = String(val.getMonth() + 1).padStart(2, '0')
    const dia = String(val.getDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  // Se for número serial do Excel
  if (typeof val === 'number') {
    try {
      const utcDays = Math.floor(val - 25569)
      const utcValue = utcDays * 86400
      const dateInfo = new Date(utcValue * 1000)
      if (isNaN(dateInfo.getTime())) return ''
      return dateInfo.toISOString().split('T')[0]
    } catch (_) {
      return ''
    }
  }

  const s = String(val).trim()
  if (!s) return ''

  // Se for string ISO com data/hora em formato completo (ex: Mon Jul 17 2023...)
  if (s.includes('GMT') || s.includes('T')) {
    const parsed = new Date(s)
    if (!isNaN(parsed.getTime())) {
      const ano = parsed.getUTCFullYear()
      const mes = String(parsed.getUTCMonth() + 1).padStart(2, '0')
      const dia = String(parsed.getUTCDate()).padStart(2, '0')
      return `${ano}-${mes}-${dia}`
    }
  }

  // Se já for YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.substring(0, 10)
  }

  // Se for DD/MM/YYYY ou D/M/YYYY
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
/**
 * Normaliza o campo estado_civil para os valores aceitos pelo PocketBase:
 * 'Solteiro(a)' | 'Casado(a)' | 'Divorciado(a)' | 'Viúvo(a)' | 'União Estável' | 'Outro' | ''
 * Se vazio/omitido, retorna '' (não "Outro")
 */
export function normalizarEstadoCivil(val: any): string {
  if (val === null || val === undefined) return ''
  const s = String(val).trim()
  if (!s || s === '-' || s === '0') return ''

  const norm = normalizarString(s)

  if (norm.startsWith('solteir')) return 'Solteiro(a)'
  if (norm.startsWith('casad')) return 'Casado(a)'
  if (norm.startsWith('divorc')) return 'Divorciado(a)'
  if (norm.startsWith('viuv') || norm.startsWith('viúv')) return 'Viúvo(a)'
  if (norm.includes('uniao') || norm.includes('estavel')) return 'União Estável'

  // Qualquer outro valor não vazio
  return 'Outro'
}

/**
 * Reconcilia nome de loja com a lista do PocketBase.
 * Suporta códigos como "L1", "L01", "Loja 1", "Loja 01", "ESCRITÓRIO"
 */
export function reconciliarLoja(nomeOuCodigo: string, lojas: Loja[]): Loja | undefined {
  if (!nomeOuCodigo) return undefined
  const norm = normalizarString(nomeOuCodigo)

  // 1. Tentar por código exato (L01, L1, Loja 01, Loja 1...)
  const porCodigo = lojas.find((l) => {
    const codNorm = normalizarString(l.codigo)
    if (codNorm === norm) return true
    // "Loja 01" <-> "l1", "l01"
    const digitosL = codNorm.replace(/\D/g, '')
    const digitosInput = norm.replace(/\D/g, '')
    if (digitosL && digitosInput && parseInt(digitosL, 10) === parseInt(digitosInput, 10)) {
      // Verificar se o input é tipo "l1", "l01", "loja 1", "loja 01"
      if (/^(l|loja)\s*0*\d+$/i.test(norm)) return true
    }
    return false
  })
  if (porCodigo) return porCodigo

  // 2. Se for ESCRITÓRIO ou similar, mapeia para matriz/sede (Loja 01 ou primeira loja do grupo)
  if (
    norm.includes('escritorio') ||
    norm.includes('sede') ||
    norm.includes('matriz') ||
    norm.includes('adm')
  ) {
    const loja1 = lojas.find((l) => l.codigo.includes('01') || l.codigo.includes('1'))
    if (loja1) return loja1
    return lojas[0]
  }

  // 3. Tentar por nome ou se o código/nome está contido
  const porNome = lojas.find((l) => {
    const nomeNorm = normalizarString(l.nome)
    const codNorm = normalizarString(l.codigo)
    return (
      nomeNorm === norm ||
      codNorm === norm ||
      norm.includes(codNorm) ||
      norm.includes(nomeNorm) ||
      nomeNorm.includes(norm)
    )
  })
  if (porNome) return porNome

  // 4. Reconhecimento por número de loja extraído (ex: "L6 - PINGO DOCE..." ou "L10 - HAVAIANAS...")
  const matchL = norm.match(/^l\s*(\d+)/i) || norm.match(/\bl\s*(\d+)\b/i)
  if (matchL) {
    const num = parseInt(matchL[1], 10)
    const porNum = lojas.find((l) => {
      const codDig = l.codigo.replace(/\D/g, '')
      return codDig && parseInt(codDig, 10) === num
    })
    if (porNum) return porNum
  }

  // 5. Fallbacks comuns por palavras-chave de marcas e bairros/shoppings
  if (norm.includes('pingo') || norm.includes('doce')) {
    if (norm.includes('centro')) {
      const l11 = lojas.find((l) => l.codigo.includes('11'))
      if (l11) return l11
    }
    const l6 = lojas.find((l) => l.codigo.includes('06') || l.codigo.includes('6'))
    if (l6) return l6
  }

  if (norm.includes('havaianas')) {
    if (norm.includes('centro')) {
      const l9 = lojas.find((l) => l.codigo.includes('09') || l.codigo.includes('9'))
      if (l9) return l9
    }
    if (norm.includes('pinda') || norm.includes('patio')) {
      const l10 = lojas.find((l) => l.codigo.includes('10'))
      if (l10) return l10
    }
    const l4 = lojas.find((l) => l.codigo.includes('04') || l.codigo.includes('4'))
    if (l4) return l4
  }

  if (norm.includes('cacau')) {
    if (norm.includes('tere') || norm.includes('santa')) {
      const l8 = lojas.find((l) => l.codigo.includes('08') || l.codigo.includes('8'))
      if (l8) return l8
    }
    if (norm.includes('centro ii') || norm.includes('centro 2')) {
      const l7 = lojas.find((l) => l.codigo.includes('07') || l.codigo.includes('7'))
      if (l7) return l7
    }
    if (norm.includes('centro') || norm.includes('centro i')) {
      const l2 = lojas.find((l) => l.codigo.includes('02') || l.codigo.includes('2'))
      if (l2) return l2
    }
    if (norm.includes('pinda') || norm.includes('patio')) {
      const l5 = lojas.find((l) => l.codigo.includes('05') || l.codigo.includes('5'))
      if (l5) return l5
    }
    const l1 = lojas.find((l) => l.codigo.includes('01') || l.codigo.includes('1'))
    if (l1) return l1
  }

  if (norm.includes('under') || norm.includes('down')) {
    const l3 = lojas.find((l) => l.codigo.includes('03') || l.codigo.includes('3'))
    if (l3) return l3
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
      // Identificar colunas dinamicamente preservando a ordem original
      const chaves = Object.keys(row)

      // Retorna o primeiro valor que combina com os termos (primeira ocorrência/índice na linha)
      const getVal = (termos: string[], excludes?: string[]) => {
        const k = chaves.find((chave) => {
          const n = normalizarString(chave)
          if (excludes && excludes.some((ex) => n.includes(normalizarString(ex)))) {
            return false
          }
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return k !== undefined ? row[k] : ''
      }

      // Função específica para pegar todas as chaves que batem
      const getAllVals = (termos: string[], excludes?: string[]) => {
        const matchingKeys = chaves.filter((chave) => {
          const n = normalizarString(chave)
          if (excludes && excludes.some((ex) => n.includes(normalizarString(ex)))) {
            return false
          }
          return termos.some((t) => n.includes(normalizarString(t)))
        })
        return matchingKeys.map((k) => ({ key: k, val: row[k] }))
      }

      const rawNomeCompleto = String(
        getVal(['nome completo', 'nome'], ['mae', 'emergencia', 'contato']),
      ).trim()
      if (!rawNomeCompleto) return // Linha em branco

      const nomeCompleto = capitalizarNome(rawNomeCompleto)

      const cpfRaw = getVal(['cpf'])
      const cpfNorm = normalizarCpfTexto(cpfRaw)
      const rgRaw = String(getVal(['rg'])).trim()
      const rg = rgRaw === '-' ? '' : rgRaw

      const ctpsRaw = String(getVal(['ctps', 'carteira'])).trim()
      const ctps = ctpsRaw === '-' ? '' : ctpsRaw

      const pisRaw = String(getVal(['pis', 'pasep'])).trim()
      const pis = pisRaw === '-' ? '' : pisRaw

      // (1) FUNÇÃO / CARGO: resolver colunas duplicadas ("FUNÇÃO" x2, uma com ":" no final)
      // pela primeira ocorrência encontrada
      const cargoNome = String(getVal(['funcao', 'cargo', 'ocupacao'])).trim()

      // (1) LOJA ATUANTE vs LOJA REGISTRO:
      // Se houver múltiplas colunas "LOJA REGISTRO" (ex: "LOJA REGISTRO" e "LOJA REGISTRO:"),
      // escolher a que contém código curto (ex: "L2", "L02", "L1", "Loja 2") e validar que existe.
      const todasLojasRegistro = getAllVals(['loja registro', 'registro', 'empresa registro'])
      let lojaRegistroNome = ''
      if (todasLojasRegistro.length > 0) {
        // Tentar encontrar aquela cujo valor é código curto conhecido (ex: regex ^L\d+ ou bate em loja existente)
        const comCodigoCurto = todasLojasRegistro.find((item) => {
          const valStr = String(item.val || '').trim()
          if (!valStr) return false
          const matchCurto = /^(l\s*0*\d+|loja\s*0*\d+)$/i.test(valStr)
          if (matchCurto) return true
          const lj = reconciliarLoja(valStr, lojasExistentes)
          return !!lj
        })
        lojaRegistroNome = String(
          comCodigoCurto ? comCodigoCurto.val : todasLojasRegistro[0].val,
        ).trim()
      }

      const lojaAtuanteVal = getVal(['loja atuante', 'atuante', 'loja atual', 'loja atuacao'])
      const lojaGenericaVal = getVal(['loja'], ['atuante', 'registro'])

      const lojaAtuanteNome = String(lojaAtuanteVal || lojaGenericaVal || '').trim()
      if (!lojaRegistroNome) {
        lojaRegistroNome = String(lojaGenericaVal || lojaAtuanteNome).trim()
      }

      const dataAdmissao = normalizarDataExcel(getVal(['data de admissao', 'admissao', 'inicio']))
      const dataNasc = normalizarDataExcel(getVal(['data de nascimento', 'nascimento', 'nasc']))

      // (3) CELULAR: telefones sem caracteres invisíveis (LTR/RTL marks, zero-width spaces, no-break spaces)
      const rawCelular = String(getVal(['celular', 'telefone', 'whatsapp', 'fone']))
      const celular = rawCelular
        .replace(/[\u200B-\u200F\uFEFF\u202A-\u202E\u00A0\u2060]/g, '')
        .trim()

      // (1) E-MAIL: vem especificamente de "E-MAIL PESSOAL" (ou "E-MAIL"/"EMAIL", excluindo cadastro)
      // NUNCA pegar "EMAIL USADO PARA CADASTRO" nem "ENDEREÇO DE E-MAIL" do carimbo do Google Forms
      let email = String(
        getVal(['e-mail pessoal', 'email pessoal'], ['usado para cadastro', 'endereco de e-mail']),
      ).trim()
      if (!email) {
        // Fallback: se não achar com "pessoal", buscar coluna com 'email'/'e-mail' que NÃO contenha "cadastro"
        email = String(
          getVal(['e-mail', 'email'], ['usado para cadastro', 'endereco de e-mail']),
        ).trim()
      }

      // (1) ENDEREÇO: vem estritamente de "ENDEREÇO COM NÚMERO" (ou "ENDEREÇO", "LOGRADOURO", "RUA")
      // NUNCA "EMAIL USADO PARA CADASTRO" nem "E-MAIL PESSOAL"
      const endereco = String(
        getVal(
          [
            'endereco com numero',
            'endereco com n',
            'endereco residencial',
            'endereco',
            'logradouro',
            'rua',
          ],
          ['e-mail', 'email'],
        ),
      ).trim()
      const complemento = String(getVal(['complemento'])).trim()
      const bairro = capitalizarNome(String(getVal(['bairro'])).trim())

      // (3) CIDADE: sem conectivo final ("Taubaté de" -> "Taubaté"), remover sufixos de estado e capitalizar
      let cidade = String(getVal(['cidade'])).trim()
      cidade = cidade.replace(/[-,/]\s*(sp|sao paulo)\b/gi, '').trim()
      // Remove conectivos no fim da string (ex: "Taubaté de", "Pinda de", "Tremembé da")
      cidade = cidade.replace(/\s+(de|da|do|dos|das)\s*$/i, '').trim()
      if (/^taubat[eé]$/i.test(cidade)) {
        cidade = 'Taubaté'
      } else if (/^trememb[eé]$/i.test(cidade)) {
        cidade = 'Tremembé'
      } else if (/^pindamonhangaba$/i.test(cidade)) {
        cidade = 'Pindamonhangaba'
      } else if (cidade) {
        cidade = capitalizarNome(cidade)
      }

      // CEP: com ou sem máscara
      let cep = String(getVal(['cep'])).trim()
      if (cep === '-' || cep === '0') cep = ''

      // ESTADO CIVIL: normalizar de acordo com regras estritas
      const estadoCivilRaw = getVal(['estado civil', 'civil'])
      const estadoCivil = normalizarEstadoCivil(estadoCivilRaw)

      // (3) FILHOS: TEM FILHOS=SIM com quantidade vazia -> qtd_filhos=0 (NÃO 1)
      const temFilhosRaw = getVal(
        ['tem filhos', 'possui filhos', 'filhos'],
        ['quantos', 'qtd', 'numero'],
      )
      const qtdFilhosRaw = getVal(['se sim, quantos', 'quantos', 'qtd', 'numero filhos'])

      const normTemFilhos = normalizarString(temFilhosRaw)
      let possuiFilhos =
        normTemFilhos === 'sim' || normTemFilhos === 's' || normTemFilhos === 'true'

      let qtdFilhos = 0
      const sQtd = String(qtdFilhosRaw).trim().replace(/\D/g, '')
      if (sQtd) {
        qtdFilhos = Number(sQtd) || 0
      }
      // Se TEM FILHOS = SIM mas a quantidade estiver vazia, qtd_filhos deve ser 0 (não 1)
      if (!possuiFilhos) {
        qtdFilhos = 0
      }

      // (3) LIMPEZA: Capitalização de nomes e contatos
      const rawContatoEmergencia = String(getVal(['emergencia', 'contato']))
        .trim()
        .replace(/[\u200B-\u200F\uFEFF\u202A-\u202E\u00A0\u2060]/g, '')
      const contatoEmergencia = capitalizarNomeComTelefone(rawContatoEmergencia)

      const rawNomeMae = String(getVal(['nome completo da mae', 'mae', 'filiacao'])).trim()
      const nomeMae = capitalizarNome(rawNomeMae)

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
        return k !== undefined ? row[k] : ''
      }

      // Procurar nome: pode ser coluna 'colaborador', 'nome', 'funcionario' ou a primeira coluna (ex: column_1)
      let nomeColab = String(getVal(['nome', 'funcionario', 'colaborador'])).trim()
      if (!nomeColab && chaves.length > 0) {
        const firstVal = String(row[chaves[0]]).trim()
        if (firstVal && firstVal !== '0' && firstVal !== '-') {
          nomeColab = firstVal
        }
      }

      const cpf = normalizarCpfTexto(getVal(['cpf']))

      // (3) LIMPEZA: Ignorar linhas da aba MAPA DE FÉRIAS sem nenhum período preenchido ou com nome inválido (ex.: nome "0", "-", "null")
      if (
        !nomeColab ||
        nomeColab === '0' ||
        nomeColab === '-' ||
        normalizarString(nomeColab) === '0'
      ) {
        return
      }

      nomeColab = capitalizarNome(nomeColab)

      let iniAquisitivo = normalizarDataExcel(
        getVal(['inicio aquisitivo', 'aquisitivo inicio', 'aquisitivo']),
      )
      let fimAquisitivo = normalizarDataExcel(getVal(['fim aquisitivo', 'aquisitivo fim']))
      let limiteConcessao = normalizarDataExcel(getVal(['limite', 'concessao limite', 'concessao']))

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

      // (3) Se nenhum período de férias estiver preenchido, ignorar a linha completamente
      if (!iniAquisitivo && !iniPlan && !iniReal) {
        return
      }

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
