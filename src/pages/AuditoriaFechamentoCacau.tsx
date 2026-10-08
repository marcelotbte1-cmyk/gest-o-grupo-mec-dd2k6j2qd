import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Layers,
  FileSpreadsheet,
  Trash2,
  Edit,
  Save,
  HelpCircle,
  TrendingDown,
  TrendingUp,
  X,
  Calendar,
  UploadCloud,
} from 'lucide-react'
import { ModalImportarConciliacao } from '@/components/conciliacao/ModalImportarConciliacao'
import { ModalImportarFinancas360 } from '@/components/conciliacao/ModalImportarFinancas360'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  COLUNAS_MATRIZ,
  ColunaMatrizKey,
  DiaMatrizConciliacao,
  extrairFechamentoValores,
  calcularResultadoMatriz,
  carregarLancamentosConciliacao,
  carregarCancelamentosFechamento,
  salvarConciliacaoCelula,
  salvarCancelamentoFechamento,
  excluirFechamentoComFilhos,
  excluirLoteFechamentos,
  auditarDiaFechamento,
  FechamentoValoresMatriz,
  ConciliacaoValoresMatriz,
} from '@/services/conciliacaoMatrizService'
import { getNomeCurtoLoja } from '@/lib/formatters'

interface OperacaoItem {
  id: string
  codigo: string
  nome: string
  software_pdv: string
  software_retaguarda: string
  status_implantacao: string
  ativo: boolean
  configuracoes: any
}

/**
 * Normaliza qualquer formato de data retornado pelo PocketBase ("2026-09-09 00:00:00.000Z",
 * "2026-09-09T00:00:00.000Z", "2026-09-09", Date ou DD/MM/AAAA) para estritamente "AAAA-MM-DD".
 */
export function normalizarData(valor?: string | Date | null): string {
  if (!valor) return ''
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return ''
    const ano = valor.getUTCFullYear()
    const mes = String(valor.getUTCMonth() + 1).padStart(2, '0')
    const dia = String(valor.getUTCDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  const str = String(valor).trim()
  if (!str) return ''

  // PocketBase / ISO com espaço ou 'T': "YYYY-MM-DD..."
  const corte = str.split(/[T\s]/)[0]
  if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) {
    return corte
  }

  // Padrão brasileiro DD/MM/AAAA
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(corte)) {
    const [d, m, y] = corte.split('/')
    return `${y}-${m}-${d}`
  }

  // Tenta substring direta de 10 caracteres se começar com 4 dígitos
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }

  return corte
}

export const AuditoriaFechamentoCacau: React.FC = () => {
  const { user, isAdmin, can } = useAuth()
  const { toast } = useToast()

  const podeGerenciarFechamentos =
    isAdmin ||
    user?.perfil === 'Administrador' ||
    user?.perfil === 'Financeiro' ||
    can('fechamentos', 'excluir') ||
    can('fechamentos', 'editar')

  // Modal Importar Conciliação (Cielo / Alelo / iFood)
  const [modalImportarConciliacaoAberto, setModalImportarConciliacaoAberto] = useState(false)

  // Modal Importar Finanças 360 (Retaguarda Cacau → linha FECHAMENTO)
  const [modalImportarFinancas360Aberto, setModalImportarFinancas360Aberto] = useState(false)

  // Operação ativa: Cacau Show padrão
  const [operacoes, setOperacoes] = useState<OperacaoItem[]>([])
  const [operacaoSelecionada, setOperacaoSelecionada] = useState<string>('cacau_show')

  // Filtros
  const [lojas, setLojas] = useState<any[]>([])
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [dataInicio, setDataInicio] = useState<string>(() => {
    const now = new Date()
    const primeiroDia = new Date(now.getFullYear(), now.getMonth(), 1)
    return normalizarData(primeiroDia)
  })
  const [dataFim, setDataFim] = useState<string>(() => {
    const now = new Date()
    const ultimoDia = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    return normalizarData(ultimoDia)
  })
  const [loading, setLoading] = useState(false)

  // Matriz de Conciliação
  const [matrizDias, setMatrizDias] = useState<DiaMatrizConciliacao[]>([])

  // Edição inline de conciliação
  // chave: `${lojaId}_${dataIso}_${colunaKey}` => valor string digitado
  const [edicoesConciliacao, setEdicoesConciliacao] = useState<Record<string, string>>({})
  const [salvandoCelula, setSalvandoCelula] = useState<string | null>(null)

  // Edição inline de cancelamentos
  // chave: `${lojaId}_${dataIso}_valor` => string, chave `${lojaId}_${dataIso}_obs` => string
  const [edicoesCancelamentoValor, setEdicoesCancelamentoValor] = useState<Record<string, string>>(
    {},
  )
  const [edicoesCancelamentoObs, setEdicoesCancelamentoObs] = useState<Record<string, string>>({})
  const [salvandoCancelamento, setSalvandoCancelamento] = useState<string | null>(null)

  // Modal Ocorrência Direta de Falta/Sobra de Caixa (Item 2)
  const [modalOcorrenciaAberto, setModalOcorrenciaAberto] = useState(false)
  const [diaOcorrencia, setDiaOcorrencia] = useState<DiaMatrizConciliacao | null>(null)
  const [ocTipo, setOcTipo] = useState<'Falta de caixa' | 'Sobra de caixa'>('Falta de caixa')
  const [ocValorConferido, setOcValorConferido] = useState<string>('')
  const [ocDescricao, setOcDescricao] = useState<string>('')
  const [ocJustificativa, setOcJustificativa] = useState<string>('')
  const [salvandoOcorrenciaDireta, setSalvandoOcorrenciaDireta] = useState(false)

  // Modais de Sobra/Falta e Detalhes
  const [diaSelecionado, setDiaSelecionado] = useState<DiaMatrizConciliacao | null>(null)
  const [modalDetalheAberto, setModalDetalheAberto] = useState(false)
  const [modalSobraFaltaAberto, setModalSobraFaltaAberto] = useState(false)
  const [sobraFaltaValor, setSobraFaltaValor] = useState<string>('')
  const [sobraFaltaTipo, setSobraFaltaTipo] = useState<'sobra' | 'falta' | 'exata'>('falta')
  const [sobraFaltaMotivo, setSobraFaltaMotivo] = useState<string>('')
  const [salvandoSobraFalta, setSalvandoSobraFalta] = useState(false)

  // Auditoria explícita (Item 2 e 3)
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState(false)
  const [justificativaAuditoria, setJustificativaAuditoria] = useState('')
  const [executandoAuditoria, setExecutandoAuditoria] = useState(false)

  // Modais de Exclusão (Unitária e em Lote)
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false)
  const [diaParaExcluir, setDiaParaExcluir] = useState<DiaMatrizConciliacao | null>(null)
  const [excluindoFechamento, setExcluindoFechamento] = useState(false)

  const [modalExclusaoLoteAberto, setModalExclusaoLoteAberto] = useState(false)
  const [loteLojaId, setLoteLojaId] = useState<string>('todas')
  const [loteDataInicio, setLoteDataInicio] = useState<string>(() => normalizarData(dataInicio))
  const [loteDataFim, setLoteDataFim] = useState<string>(() => normalizarData(dataFim))
  const [confirmacaoLoteTexto, setConfirmacaoLoteTexto] = useState('')
  const [excluindoLote, setExcluindoLote] = useState(false)

  // Modal de Edição de Fechamento (Loja)
  const [modalEditarAberto, setModalEditarAberto] = useState(false)
  const [editResponsavel, setEditResponsavel] = useState('')
  const [editTempLoja, setEditTempLoja] = useState('')
  const [editTempEstoque, setEditTempEstoque] = useState('')
  const [editObservacoes, setEditObservacoes] = useState('')
  const [salvandoEdicao, setSalvandoEdicao] = useState(false)

  // 1. Carregar Operações e Lojas
  useEffect(() => {
    const carregarCadastros = async () => {
      try {
        const ops = await pb.collection('fechamento_operacoes').getFullList({ sort: 'nome' })
        setOperacoes(ops as any)

        const lj = await pb.collection('lojas').getFullList({ sort: 'codigo' })
        setLojas(lj)
      } catch (e) {
        console.warn('Erro ao carregar operações/lojas:', e)
      }
    }
    carregarCadastros()
  }, [])

  // 2. Carregar Matriz de Conciliação
  const carregarMatriz = useCallback(async () => {
    try {
      setLoading(true)

      if (operacaoSelecionada !== 'cacau_show') {
        setMatrizDias([])
        return
      }

      const dtIniNorm = normalizarData(dataInicio)
      const dtFimNorm = normalizarData(dataFim)

      let filterFech = `data >= '${dtIniNorm} 00:00:00.000Z' && data <= '${dtFimNorm} 23:59:59.999Z'`
      if (lojaFiltro !== 'todas') {
        filterFech += ` && loja_id = '${lojaFiltro}'`
      }

      // Busca fechamentos gravados
      const fechamentos = await pb.collection('fechamentos').getFullList({
        filter: filterFech,
        sort: '-data',
      })

      // Busca registros de ifood_vendas do período para preencher conciliação automática do iFood
      let filterIfood = `data >= '${dtIniNorm} 00:00:00.000Z' && data <= '${dtFimNorm} 23:59:59.999Z'`
      if (lojaFiltro !== 'todas') filterIfood += ` && loja_id = '${lojaFiltro}'`

      const ifoodVendas = await pb.collection('ifood_vendas').getFullList({
        filter: filterIfood,
      })
      const mapIfoodPorDia = new Map<string, number>()
      for (const iv of ifoodVendas) {
        const dIso = iv.data ? iv.data.split(/[T\s]/)[0] : ''
        const key = `${iv.loja_id}_${dIso}`
        mapIfoodPorDia.set(
          key,
          Math.round(((mapIfoodPorDia.get(key) || 0) + (iv.valor_bruto || 0)) * 100) / 100,
        )
      }

      // Busca ocorrências abertas
      const ocorrencias = await pb.collection('ocorrencias').getFullList({
        filter: `status = 'Aberta'`,
        sort: '-created',
      })

      // Busca conciliações externas já lançadas (Cielo, e-commerce, dinheiro, etc.)
      const mapaConciliacoes = await carregarLancamentosConciliacao(
        lojaFiltro,
        dtIniNorm,
        dtFimNorm,
      )

      // Busca cancelamentos manuais gravados
      const mapaCancelamentos = await carregarCancelamentosFechamento(
        lojaFiltro,
        dtIniNorm,
        dtFimNorm,
      )

      const mapLojas = new Map(lojas.map((l) => [l.id, l]))

      // Monta os blocos de 3 linhas por dia
      const diasMontados: DiaMatrizConciliacao[] = fechamentos.map((f: any) => {
        const dStr = normalizarData(f.data)
        const lj = mapLojas.get(f.loja_id)
        const chaveDia = `${f.loja_id}_${dStr}`

        // Linha A: FECHAMENTO
        const fechValores = extrairFechamentoValores(f)

        // Linha CANCELAMENTOS (entre Fechamento e Conciliação)
        const cancSalvo = mapaCancelamentos.get(chaveDia)
        const cancelamentoValor = Number(cancSalvo?.valor) || 0
        const cancelamentoObs = cancSalvo?.observacao || ''

        // Linha B: CONCILIAÇÃO
        const concSalva = mapaConciliacoes.get(chaveDia)
        const valoresSalvos = concSalva?.valores || {}

        // Se o iFood tiver sido importado pelo extrato iFood, alimenta a conciliação
        const ifoodExtrato = mapIfoodPorDia.get(chaveDia) || 0
        const ifoodConc =
          typeof valoresSalvos.ifood === 'number'
            ? valoresSalvos.ifood
            : ifoodExtrato > 0
              ? ifoodExtrato
              : 0

        const concValores: ConciliacaoValoresMatriz = {
          dinheiro: valoresSalvos.dinheiro || 0,
          cartaoCred1x: valoresSalvos.cartaoCred1x || 0,
          cartaoCredParc: valoresSalvos.cartaoCredParc || 0,
          cartaoDebTef: valoresSalvos.cartaoDebTef || 0,
          pixTef: valoresSalvos.pixTef || 0,
          pixPos: valoresSalvos.pixPos || 0,
          alimentacaoTef: valoresSalvos.alimentacaoTef || 0,
          posDeb: valoresSalvos.posDeb || 0,
          posCred: valoresSalvos.posCred || 0,
          posCredParc: valoresSalvos.posCredParc || 0,
          ifood: ifoodConc,
          ecommerce: valoresSalvos.ecommerce || 0,
          mazzaDinheiro: valoresSalvos.mazzaDinheiro || 0,
          boleto: valoresSalvos.boleto || 0,
          totalDia: 0,
        }

        // Calcula total da conciliação
        let somaConc = 0
        COLUNAS_MATRIZ.forEach((col) => {
          if (col.key !== 'totalDia') {
            somaConc += (concValores as any)[col.key] || 0
          }
        })
        concValores.totalDia = Math.round(somaConc * 100) / 100

        // Linha C: RESULTADO = (FECHAMENTO − CANCELAMENTOS) − CONCILIAÇÃO
        const resultadoValores = calcularResultadoMatriz(
          fechValores,
          concValores,
          cancelamentoValor,
        )

        // Ocorrências abertas do dia
        const ocsDoDia = ocorrencias
          .filter(
            (oc) =>
              oc.fechamento_id === f.id ||
              (oc.loja_id === f.loja_id && (oc.descricao || '').includes(dStr)),
          )
          .map((oc) => ({
            id: oc.id,
            tipo: oc.tipo || 'Ocorrência',
            valor: oc.valor,
            descricao: oc.descricao || '',
          }))
        const temOc = ocsDoDia.length > 0

        const sobraFalta = typeof f.sobra_falta === 'number' ? f.sobra_falta : 0
        let statusTipo: 'conciliado' | 'divergencia' | 'pendente' = 'conciliado'
        let statusTexto = f.status || 'Conciliado'

        if (Math.abs(resultadoValores.totalDia) > 1.0) {
          statusTipo = 'divergencia'
          statusTexto = `Divergência de R$ ${Math.abs(resultadoValores.totalDia).toFixed(2)} (${resultadoValores.totalDia < 0 ? 'Falta' : 'Sobra'})`
        } else if (f.status === 'Conciliado' || f.status === 'Aprovado') {
          statusTipo = 'conciliado'
          statusTexto = 'Conciliado'
        } else {
          statusTipo = 'pendente'
          statusTexto = f.status || 'Em conferência'
        }

        return {
          data: dStr,
          lojaId: f.loja_id,
          lojaCodigo: lj?.codigo || 'L??',
          lojaNome: lj?.nome || 'Loja',
          fechamentoId: f.id,
          fechamentoRaw: f,
          fechamento: fechValores,
          cancelamento: {
            id: cancSalvo?.id,
            valor: cancelamentoValor,
            observacao: cancelamentoObs,
            valorAnterior: cancSalvo?.valor_anterior,
            usuarioId: cancSalvo?.usuario_id,
            usuarioNome: cancSalvo?.usuario_nome,
            atualizadoEm: cancSalvo?.updated || cancSalvo?.created,
            historico: cancSalvo?.historico_auditoria,
          },
          conciliacao: concValores,
          resultado: resultadoValores,
          taxasOperadoras: concSalva?.taxas_operadoras,
          sobraFaltaReal: sobraFalta,
          statusTexto,
          statusTipo,
          temOcorrenciaAberta: temOc,
          ocorrenciasAbertas: ocsDoDia,
          responsavelNome: f.responsavel_nome || '—',
          detalhesMazza: f.detalhes_mazza_sessoes,
          auditado: !!f.auditado,
          auditadoEm: f.auditado_em,
          auditadoPorNome: f.auditado_por_nome,
          valorFinalAuditado: f.valor_final_auditado,
        }
      })

      setMatrizDias(diasMontados)
    } catch (e: any) {
      console.error('Erro na matriz de conciliação Cacau Show:', e)
      toast({
        title: 'Erro ao carregar matriz',
        description: e.message || 'Falha ao buscar os fechamentos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [operacaoSelecionada, dataInicio, dataFim, lojaFiltro, lojas, toast])

  useEffect(() => {
    if (lojas.length > 0) {
      carregarMatriz()
    }
  }, [lojas, carregarMatriz])

  // Salvar valor digitado inline na célula de conciliação ao perder o foco ou apertar Enter
  const handleBlurConciliacao = async (dia: DiaMatrizConciliacao, colunaKey: ColunaMatrizKey) => {
    const editKey = `${dia.lojaId}_${dia.data}_${colunaKey}`
    const rawVal = edicoesConciliacao[editKey]
    if (rawVal === undefined) return // Não houve alteração

    // Normaliza input brasileiro (ex.: "1.250,50", "250,00", "250.00", "250", "—")
    let novoValor = 0
    const strLimpa = String(rawVal)
      .replace(/[—-]/g, '')
      .trim()
    if (strLimpa !== '') {
      const parsed = parseFloat(
        strLimpa
          .replace(/[R$\s]/g, '')
          .replace(/\./g, '')
          .replace(',', '.'),
      )
      novoValor = isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
    }

    try {
      setSalvandoCelula(editKey)
      await salvarConciliacaoCelula(dia.lojaId, dia.data, colunaKey, novoValor, user?.id)

      // Atualiza estado local imediatamente
      setMatrizDias((prev) =>
        prev.map((d) => {
          if (d.lojaId === dia.lojaId && d.data === dia.data) {
            const novaConc = { ...d.conciliacao, [colunaKey]: novoValor }
            let somaConc = 0
            COLUNAS_MATRIZ.forEach((c) => {
              if (c.key !== 'totalDia') somaConc += (novaConc as any)[c.key] || 0
            })
            novaConc.totalDia = Math.round(somaConc * 100) / 100
            const cancVal = d.cancelamento?.valor || 0
            const novoResultado = calcularResultadoMatriz(d.fechamento, novaConc, cancVal)

            return {
              ...d,
              conciliacao: novaConc,
              resultado: novoResultado,
            }
          }
          return d
        }),
      )

      // Limpa do mapa de edições para que a célula volte a exibir formatBRL(val) ou "—"
      setEdicoesConciliacao((prev) => {
        const clone = { ...prev }
        delete clone[editKey]
        return clone
      })

      toast({
        title: 'Valor salvo com sucesso!',
        description: `Conciliação atualizada para o dia ${dia.data}.`,
      })
    } catch (e: any) {
      console.error('Erro ao salvar conciliação manual:', e)
      toast({
        title: 'Erro ao salvar valor',
        description: e.message || 'Falha na persistência da célula de conciliação.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoCelula(null)
    }
  }

  // Salvar valor/observação de Cancelamentos (Item 1)
  const handleSalvarCancelamento = async (
    dia: DiaMatrizConciliacao,
    novoValorStr?: string,
    novaObsStr?: string,
  ) => {
    const key = `${dia.lojaId}_${dia.data}`
    const rawVal = novoValorStr !== undefined ? novoValorStr : edicoesCancelamentoValor[key]
    const rawObs = novaObsStr !== undefined ? novaObsStr : edicoesCancelamentoObs[key]

    // Se nenhum dos dois foi editado no estado local, não precisa salvar
    if (rawVal === undefined && rawObs === undefined) return

    let valorNum = dia.cancelamento?.valor || 0
    if (rawVal !== undefined) {
      const strLimpa = String(rawVal)
        .replace(/[—-]/g, '')
        .trim()
      if (strLimpa !== '') {
        const parsed = parseFloat(
          strLimpa
            .replace(/[R$\s]/g, '')
            .replace(/\./g, '')
            .replace(',', '.'),
        )
        valorNum = isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100
      } else {
        valorNum = 0
      }
    }

    const obsFinal =
      rawObs !== undefined ? rawObs.trim() : (dia.cancelamento?.observacao || '').trim()

    try {
      setSalvandoCancelamento(key)
      const salvo = await salvarCancelamentoFechamento({
        lojaId: dia.lojaId,
        dataIso: dia.data,
        valor: valorNum,
        observacao: obsFinal,
        usuarioId: user?.id,
        usuarioNome: user?.name || user?.email || 'Financeiro',
        fechamentoId: dia.fechamentoId,
      })

      // Atualiza o estado da matriz recalculando RESULTADO = (FECHAMENTO − CANCELAMENTOS) − CONCILIAÇÃO
      setMatrizDias((prev) =>
        prev.map((d) => {
          if (d.lojaId === dia.lojaId && d.data === dia.data) {
            const novoResultado = calcularResultadoMatriz(d.fechamento, d.conciliacao, valorNum)
            return {
              ...d,
              cancelamento: {
                id: salvo.id,
                valor: valorNum,
                observacao: obsFinal,
                valorAnterior: salvo.valor_anterior,
                usuarioId: user?.id,
                usuarioNome: user?.name || user?.email || 'Financeiro',
                atualizadoEm: salvo.updated || salvo.created,
                historico: salvo.historico_auditoria,
              },
              resultado: novoResultado,
            }
          }
          return d
        }),
      )

      // Limpa os rascunhos locais
      setEdicoesCancelamentoValor((prev) => {
        const clone = { ...prev }
        delete clone[key]
        return clone
      })
      setEdicoesCancelamentoObs((prev) => {
        const clone = { ...prev }
        delete clone[key]
        return clone
      })

      toast({
        title: 'Cancelamento gravado!',
        description: `Cancelamento de ${formatBRL(valorNum)} conferido e registrado com trilha de auditoria.`,
      })
    } catch (e: any) {
      console.error('Erro ao salvar cancelamento:', e)
      toast({
        title: 'Erro ao salvar cancelamento',
        description: e.message || 'Falha na gravação do abatimento.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoCancelamento(null)
    }
  }

  // Abertura do formulário de ocorrência direta de falta/sobra de caixa (Item 2)
  const handleAbrirOcorrenciaDireta = (dia: DiaMatrizConciliacao) => {
    setDiaOcorrencia(dia)
    const dif = dia.resultado.totalDia
    const tipoOc: 'Falta de caixa' | 'Sobra de caixa' =
      dif < 0 ? 'Falta de caixa' : 'Sobra de caixa'
    setOcTipo(tipoOc)
    // O valor conferido inicial é a divergência calculada em módulo (duas casas)
    setOcValorConferido(Math.abs(dif) > 0 ? Math.abs(dif).toFixed(2).replace('.', ',') : '')
    setOcDescricao(
      `Divergência apurada no fechamento de ${dia.data} (${dia.lojaCodigo}): ${tipoOc} de ${formatBRL(Math.abs(dif))}. Conferência manual do financeiro.`,
    )
    setOcJustificativa('')
    setModalOcorrenciaAberto(true)
  }

  // Confirmação do registro da ocorrência pré-preenchida com valor conferido (Item 2)
  const handleConfirmarOcorrenciaDireta = async () => {
    if (!diaOcorrencia) return

    const rawVal = ocValorConferido
      .replace(/[R$\s]/g, '')
      .replace(/\./g, '')
      .replace(',', '.')
      .trim()
    const valorNum = parseFloat(rawVal)
    const valorFinal = isNaN(valorNum) ? 0 : Math.round(valorNum * 100) / 100

    if (!ocDescricao.trim()) {
      toast({
        title: 'Descrição necessária',
        description: 'Informe o contexto ou detalhe da ocorrência.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvandoOcorrenciaDireta(true)
      const novaOc = await pb.collection('ocorrencias').create({
        loja_id: diaOcorrencia.lojaId,
        tipo: ocTipo,
        categoria: 'Caixa',
        prioridade: valorFinal > 50 ? 'Alta' : 'Média',
        origem: 'Manual',
        valor: valorFinal,
        descricao: ocDescricao.trim(),
        justificativa: ocJustificativa.trim() || undefined,
        status: 'Aberta',
        fechamento_id: diaOcorrencia.fechamentoId || undefined,
        responsavel_id: user?.id,
      })

      toast({
        title: 'Ocorrência registrada!',
        description: `${ocTipo} vinculada ao fechamento do dia ${diaOcorrencia.data}.`,
      })

      // Atualiza na matriz o array de ocorrências abertas para o dia
      setMatrizDias((prev) =>
        prev.map((d) => {
          if (d.lojaId === diaOcorrencia.lojaId && d.data === diaOcorrencia.data) {
            const list = d.ocorrenciasAbertas ? [...d.ocorrenciasAbertas] : []
            list.unshift({
              id: novaOc.id,
              tipo: novaOc.tipo,
              valor: novaOc.valor,
              descricao: novaOc.descricao,
            })
            return {
              ...d,
              temOcorrenciaAberta: true,
              ocorrenciasAbertas: list,
            }
          }
          return d
        }),
      )

      setModalOcorrenciaAberto(false)
      setDiaOcorrencia(null)
    } catch (e: any) {
      console.error('Erro ao registrar ocorrência direta:', e)
      toast({
        title: 'Erro ao registrar ocorrência',
        description: e.message || 'Falha ao salvar a divergência.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoOcorrenciaDireta(false)
    }
  }

  // Executar exclusão unitária
  const handleConfirmarExclusaoUnitaria = async () => {
    if (!diaParaExcluir?.fechamentoId) return
    try {
      setExcluindoFechamento(true)
      await excluirFechamentoComFilhos(
        diaParaExcluir.fechamentoId,
        diaParaExcluir.lojaId,
        diaParaExcluir.data,
      )

      toast({
        title: 'Fechamento excluído com sucesso!',
        description: `Fechamento do dia ${diaParaExcluir.data} e todos os seus registros vinculados foram removidos para manter a conciliação limpa.`,
      })

      setModalExcluirAberto(false)
      setDiaParaExcluir(null)
      carregarMatriz()
    } catch (e: any) {
      toast({
        title: 'Erro ao excluir fechamento',
        description: e.message || 'Falha ao remover o registro.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoFechamento(false)
    }
  }

  // Executar exclusão em lote
  const handleConfirmarExclusaoLote = async () => {
    if (confirmacaoLoteTexto.trim().toUpperCase() !== 'EXCLUIR') {
      toast({
        title: 'Confirmação necessária',
        description: 'Digite exatamente "EXCLUIR" para autorizar a limpeza em lote.',
        variant: 'destructive',
      })
      return
    }

    try {
      setExcluindoLote(true)
      const res = await excluirLoteFechamentos(loteLojaId, loteDataInicio, loteDataFim)

      toast({
        title: 'Limpeza em lote finalizada!',
        description: `${res.totalExcluidos} fechamento(s) de teste removido(s) com sucesso.`,
      })

      setModalExclusaoLoteAberto(false)
      setConfirmacaoLoteTexto('')
      carregarMatriz()
    } catch (e: any) {
      toast({
        title: 'Erro na exclusão em lote',
        description: e.message || 'Falha ao excluir fechamentos.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoLote(false)
    }
  }

  // Salvar Edição de Fechamento (Responsável / Temperaturas / Observações)
  const handleSalvarEdicaoFechamento = async () => {
    if (!diaSelecionado?.fechamentoId) return
    try {
      setSalvandoEdicao(true)
      await pb.collection('fechamentos').update(diaSelecionado.fechamentoId, {
        responsavel_nome: editResponsavel,
        temperatura_loja: editTempLoja ? parseFloat(editTempLoja) : 0,
        temperatura_estoque: editTempEstoque ? parseFloat(editTempEstoque) : 0,
        observacoes: editObservacoes,
      })

      toast({
        title: 'Fechamento atualizado',
        description: 'Dados operacionais salvos com sucesso.',
      })

      setModalEditarAberto(false)
      carregarMatriz()
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar fechamento',
        description: e.message || 'Falha na atualização.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoEdicao(false)
    }
  }

  // Lançar Sobra/Falta manual auditável
  const handleSalvarSobraFalta = async () => {
    if (!diaSelecionado?.fechamentoId) return
    const rawVal = sobraFaltaValor.trim()
    const parsedVal = rawVal ? parseFloat(rawVal.replace(',', '.')) : 0
    const valorNum = isNaN(parsedVal) ? 0 : Math.abs(parsedVal)

    try {
      setSalvandoSobraFalta(true)
      const ajusteReal =
        sobraFaltaTipo === 'exata' ? 0 : sobraFaltaTipo === 'sobra' ? valorNum : -valorNum
      const novoStatus = Math.abs(ajusteReal) > 0 ? 'Divergência' : 'Conciliado'

      const descricaoAjuste =
        ajusteReal === 0
          ? 'Conferido sem diferença (R$ 0,00)'
          : `${sobraFaltaTipo.toUpperCase()} de R$ ${valorNum.toFixed(2)}`

      await pb.collection('fechamentos').update(diaSelecionado.fechamentoId, {
        sobra_falta: ajusteReal,
        observacoes: `${diaSelecionado.statusTexto} | Ajuste Financeiro: ${descricaoAjuste} - Motivo: ${sobraFaltaMotivo || 'Conferência de caixa/envelope'}`,
        status: novoStatus,
      })

      if (Math.abs(ajusteReal) > 0) {
        await pb.collection('ocorrencias').create({
          loja_id: diaSelecionado.lojaId,
          tipo: sobraFaltaTipo === 'sobra' ? 'Sobra de caixa' : 'Falta de caixa',
          categoria: 'Caixa',
          prioridade: valorNum > 50 ? 'Alta' : 'Média',
          origem: 'Manual',
          valor: valorNum,
          descricao: `Lançamento manual de ${sobraFaltaTipo} de R$ ${valorNum.toFixed(2)} no fechamento do dia ${diaSelecionado.data} pelo financeiro. Motivo: ${sobraFaltaMotivo || 'Conferência de envelope/caixa'}`,
          status: 'Aberta',
          fechamento_id: diaSelecionado.fechamentoId,
          responsavel_id: user?.id,
        })
      }

      toast({
        title: 'Lançamento registrado!',
        description:
          ajusteReal === 0
            ? 'Fechamento conciliado sem divergência.'
            : `${sobraFaltaTipo === 'sobra' ? 'Sobra' : 'Falta'} de R$ ${valorNum.toFixed(2)} registrada.`,
      })

      setModalSobraFaltaAberto(false)
      setSobraFaltaValor('')
      setSobraFaltaMotivo('')
      carregarMatriz()
    } catch (e: any) {
      toast({
        title: 'Erro ao registrar',
        description: e.message || 'Falha ao salvar a sobra/falta.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoSobraFalta(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(val || 0)
  }

  // Executar Auditoria Explícita do Dia (Item 2 e 3)
  const handleAbrirModalAuditoria = (dia: DiaMatrizConciliacao) => {
    setDiaSelecionado(dia)
    setJustificativaAuditoria(dia.fechamentoRaw?.justificativa || '')
    setModalAuditoriaAberto(true)
  }

  const handleConfirmarAuditoria = async () => {
    if (!diaSelecionado) return

    try {
      setExecutandoAuditoria(true)
      const res = await auditarDiaFechamento({
        dia: diaSelecionado,
        usuarioId: user?.id || '',
        usuarioNome: user?.name || user?.email || 'Financeiro',
        justificativaAuditoria,
      })

      toast({
        title: 'Dia auditado com sucesso!',
        description: `Valor final conferido de ${formatBRL(res.valorAuditado)} gravado. Fluxos de metas, impostos e envelopes atualizados automaticamente.`,
      })

      setModalAuditoriaAberto(false)
      carregarMatriz()
    } catch (err: any) {
      toast({
        title: 'Não foi possível auditar o dia',
        description: err.message || 'Verifique se há diferenças sem justificativa.',
        variant: 'destructive',
      })
    } finally {
      setExecutandoAuditoria(false)
    }
  }

  // Totais do período e consolidação linear de taxas por tipo/bandeira (Item 2)
  const resumoPeriodo = useMemo(() => {
    let totFechamento = 0
    let totCancelamentos = 0
    let totConciliacao = 0
    let totResultado = 0
    let totTaxasCielo = 0
    let totTaxasPixCielo = 0
    let totTaxasPixRede = 0
    let totTaxasAlelo = 0
    let totTaxasIfood = 0
    let totTaxasFinancas360 = 0
    const bandeirasCieloMap: Record<string, number> = {}
    const bandeirasPixCieloMap: Record<string, number> = {}
    const bandeirasPixRedeMap: Record<string, number> = {}
    const bandeirasAleloMap: Record<string, number> = {}
    const bandeirasIfoodMap: Record<string, number> = {}
    const bandeirasFinancas360Map: Record<string, number> = {}

    matrizDias.forEach((d) => {
      totFechamento += d.fechamento.totalDia
      totCancelamentos += d.cancelamento?.valor || 0
      totConciliacao += d.conciliacao.totalDia
      totResultado += d.resultado.totalDia

      // Se houver taxas de Finanças 360 nos detalhes do fechamento
      const f360Taxas = d.fechamentoRaw?.detalhes_conciliacao?.financas360_total_taxas
      const f360TaxasBandeiras = d.fechamentoRaw?.detalhes_conciliacao?.financas360_taxas_dia
      if (typeof f360Taxas === 'number' && f360Taxas > 0) {
        totTaxasFinancas360 += f360Taxas
      }
      if (f360TaxasBandeiras && typeof f360TaxasBandeiras === 'object') {
        Object.entries(f360TaxasBandeiras).forEach(([band, val]) => {
          bandeirasFinancas360Map[band] = (bandeirasFinancas360Map[band] || 0) + (Number(val) || 0)
        })
      }

      if (d.taxasOperadoras) {
        if (d.taxasOperadoras.financas_360) {
          const tF360 = d.taxasOperadoras.financas_360.totalTaxas || 0
          if (totTaxasFinancas360 === 0 && tF360 > 0) totTaxasFinancas360 += tF360
          if (d.taxasOperadoras.financas_360.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.financas_360.taxasPorBandeira).forEach(
              ([band, val]) => {
                if (!bandeirasFinancas360Map[band]) {
                  bandeirasFinancas360Map[band] =
                    (bandeirasFinancas360Map[band] || 0) + (Number(val) || 0)
                }
              },
            )
          }
        }
        if (d.taxasOperadoras.cielo) {
          totTaxasCielo += d.taxasOperadoras.cielo.totalTaxas || 0
          if (d.taxasOperadoras.cielo.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.cielo.taxasPorBandeira).forEach(([band, val]) => {
              bandeirasCieloMap[band] = (bandeirasCieloMap[band] || 0) + (val || 0)
            })
          }
        }
        if (d.taxasOperadoras.pix_cielo) {
          totTaxasPixCielo += d.taxasOperadoras.pix_cielo.totalTaxas || 0
          if (d.taxasOperadoras.pix_cielo.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.pix_cielo.taxasPorBandeira).forEach(([band, val]) => {
              bandeirasPixCieloMap[band] = (bandeirasPixCieloMap[band] || 0) + (val || 0)
            })
          }
        }
        if (d.taxasOperadoras.pix_rede) {
          totTaxasPixRede += d.taxasOperadoras.pix_rede.totalTaxas || 0
          if (d.taxasOperadoras.pix_rede.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.pix_rede.taxasPorBandeira).forEach(([band, val]) => {
              bandeirasPixRedeMap[band] = (bandeirasPixRedeMap[band] || 0) + (val || 0)
            })
          }
        }
        if (d.taxasOperadoras.alelo) {
          totTaxasAlelo += d.taxasOperadoras.alelo.totalTaxas || 0
          if (d.taxasOperadoras.alelo.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.alelo.taxasPorBandeira).forEach(([band, val]) => {
              bandeirasAleloMap[band] = (bandeirasAleloMap[band] || 0) + (val || 0)
            })
          }
        }
        if (d.taxasOperadoras.ifood) {
          totTaxasIfood += d.taxasOperadoras.ifood.totalTaxas || 0
          if (d.taxasOperadoras.ifood.taxasPorBandeira) {
            Object.entries(d.taxasOperadoras.ifood.taxasPorBandeira).forEach(([band, val]) => {
              bandeirasIfoodMap[band] = (bandeirasIfoodMap[band] || 0) + (val || 0)
            })
          }
        }
      }
    })

    const totalTaxasGeral =
      totTaxasCielo +
      totTaxasPixCielo +
      totTaxasPixRede +
      totTaxasAlelo +
      totTaxasIfood +
      totTaxasFinancas360

    return {
      fechamento: Math.round(totFechamento * 100) / 100,
      cancelamentos: Math.round(totCancelamentos * 100) / 100,
      conciliacao: Math.round(totConciliacao * 100) / 100,
      resultado: Math.round(totResultado * 100) / 100,
      totalDias: matrizDias.length,
      taxas: {
        totalGeral: Math.round(totalTaxasGeral * 100) / 100,
        cielo: Math.round(totTaxasCielo * 100) / 100,
        pixCielo: Math.round(totTaxasPixCielo * 100) / 100,
        pixRede: Math.round(totTaxasPixRede * 100) / 100,
        alelo: Math.round(totTaxasAlelo * 100) / 100,
        ifood: Math.round(totTaxasIfood * 100) / 100,
        financas360: Math.round(totTaxasFinancas360 * 100) / 100,
        cieloBandeiras: bandeirasCieloMap,
        pixCieloBandeiras: bandeirasPixCieloMap,
        pixRedeBandeiras: bandeirasPixRedeMap,
        aleloBandeiras: bandeirasAleloMap,
        ifoodBandeiras: bandeirasIfoodMap,
        financas360Bandeiras: bandeirasFinancas360Map,
      },
    }
  }, [matrizDias])

  return (
    <div className="space-y-5 max-w-full mx-auto pb-20 px-2 sm:px-4">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-600" />
            Matriz de Auditoria de Fechamentos Cacau Show
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Conferência estruturada por dia: Fechamento × Cancelamentos PDV × Conciliação Externa ×
            Resultado auditável com registro direto de ocorrência
          </p>
        </div>

        <div className="flex items-center gap-2">
          {podeGerenciarFechamentos && (
            <Button
              onClick={() => setModalImportarFinancas360Aberto(true)}
              size="sm"
              className="text-xs h-8 bg-amber-700 hover:bg-amber-800 text-white font-semibold shadow-sm"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
              Importar Finanças 360
            </Button>
          )}

          {podeGerenciarFechamentos && (
            <Button
              onClick={() => setModalImportarConciliacaoAberto(true)}
              size="sm"
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm"
            >
              <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
              Importar conciliação
            </Button>
          )}

          {podeGerenciarFechamentos && (
            <Button
              onClick={() => {
                setLoteLojaId(lojaFiltro)
                setLoteDataInicio(normalizarData(dataInicio))
                setLoteDataFim(normalizarData(dataFim))
                setConfirmacaoLoteTexto('')
                setModalExclusaoLoteAberto(true)
              }}
              variant="outline"
              size="sm"
              className="text-xs h-8 text-rose-700 border-rose-300 hover:bg-rose-50"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-600" />
              Excluir em Lote (Testes)
            </Button>
          )}

          <Button
            onClick={carregarMatriz}
            variant="outline"
            size="sm"
            disabled={loading}
            className="text-xs h-8 text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Seletor de Operação Linear */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700 text-xs uppercase tracking-wider">
            Operação:
          </span>
          <div className="flex flex-wrap gap-2">
            {operacoes.map((op) => {
              const isSelected = operacaoSelecionada === op.codigo
              const isAtivo = op.codigo === 'cacau_show' || op.status_implantacao === 'ativo'
              return (
                <button
                  key={op.codigo}
                  onClick={() => {
                    if (isAtivo) setOperacaoSelecionada(op.codigo)
                    else {
                      toast({
                        title: `${op.nome} (Em Implantação)`,
                        description: 'Operação em fase de implantação. Modelo Cacau Show ativo.',
                      })
                    }
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                    isSelected
                      ? 'bg-amber-600 border-amber-600 text-white font-semibold'
                      : isAtivo
                        ? 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {op.nome} {!isAtivo && '(em implantação)'}
                </button>
              )
            })}
          </div>
        </div>
        <span className="text-[11px] text-slate-500">
          Softwares: Software Show + Mazza (Revenda) | Retaguarda: Master Retail
        </span>
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Loja Cacau Show</label>
            <select
              value={lojaFiltro}
              onChange={(e) => setLojaFiltro(e.target.value)}
              className="w-full h-8 px-2 rounded-md border border-slate-200 bg-white text-xs"
            >
              <option value="todas">Todas as Lojas Cacau Show</option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Inicial (Mês Atual)</label>
            <Input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Final</label>
            <Input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>
        </CardContent>
      </Card>

      {/* Resumo da Matriz no Período */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
        <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
            Fechamento Total
          </span>
          <span className="text-sm font-bold text-slate-900 font-mono">
            {formatBRL(resumoPeriodo.fechamento)}
          </span>
          <span className="text-[10px] text-slate-400 block">{resumoPeriodo.totalDias} dia(s)</span>
        </div>

        <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
            Cancelamentos PDV (Abatimento)
          </span>
          <span className="text-sm font-bold text-amber-900 font-mono">
            {formatBRL(resumoPeriodo.cancelamentos)}
          </span>
          <span className="text-[10px] text-slate-400 block">Conferidos no PDV</span>
        </div>

        <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
            Conciliação Total
          </span>
          <span className="text-sm font-bold text-slate-900 font-mono">
            {formatBRL(resumoPeriodo.conciliacao)}
          </span>
          <span className="text-[10px] text-slate-400 block">Operadoras e cartões</span>
        </div>

        <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
            Diferença Geral: (Fech − Canc) − Conc
          </span>
          <span
            className={`text-sm font-bold font-mono ${
              resumoPeriodo.resultado < 0
                ? 'text-rose-600'
                : resumoPeriodo.resultado > 0
                  ? 'text-slate-900'
                  : 'text-emerald-700'
            }`}
          >
            {formatBRL(resumoPeriodo.resultado)}
          </span>
          <span className="text-[10px] text-slate-400 block">
            {resumoPeriodo.resultado < 0 ? 'Diferença negativa (vermelho)' : 'Equilibrado ou sobra'}
          </span>
        </div>

        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-center">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
            Fórmula de Auditoria
          </span>
          <p className="text-[11px] text-slate-600 leading-tight">
            <strong>RESULTADO</strong> = (FECHAMENTO − CANCELAMENTOS) − CONCILIAÇÃO. Registre
            ocorrências na linha RESULTADO.
          </p>
        </div>
      </div>

      {/* ITEM 2: Cabeçalho Linear das Taxas das Operadoras (SEM badges/balões) */}
      <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
          <span className="font-semibold text-slate-800 text-xs">
            Taxas Retidas pelas Operadoras no Período (Base para Futuro Modelo de Despesas):
          </span>
          <span className="font-mono font-bold text-slate-900 text-xs">
            Total de Taxas Retidas: {formatBRL(resumoPeriodo.taxas.totalGeral)}
          </span>
        </div>

        <div className="space-y-1 text-[11px] text-slate-600 font-sans">
          {/* PIX Rede */}
          <div>
            <strong className="text-slate-700">PIX Rede:</strong>{' '}
            {formatBRL(resumoPeriodo.taxas.pixRede)}
            {Object.keys(resumoPeriodo.taxas.pixRedeBandeiras).length > 0 && (
              <span className="text-slate-500">
                {' '}
                — por tipo/modalidade:{' '}
                {Object.entries(resumoPeriodo.taxas.pixRedeBandeiras)
                  .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                  .join(' • ')}
              </span>
            )}
          </div>

          {/* PIX Cielo */}
          <div>
            <strong className="text-slate-700">PIX Cielo:</strong>{' '}
            {formatBRL(resumoPeriodo.taxas.pixCielo)}
            {Object.keys(resumoPeriodo.taxas.pixCieloBandeiras).length > 0 && (
              <span className="text-slate-500">
                {' '}
                — por tipo/modalidade:{' '}
                {Object.entries(resumoPeriodo.taxas.pixCieloBandeiras)
                  .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                  .join(' • ')}
              </span>
            )}
          </div>

          {/* Cartão Cielo */}
          <div>
            <strong className="text-slate-700">Cartão Cielo:</strong>{' '}
            {formatBRL(resumoPeriodo.taxas.cielo)}
            {Object.keys(resumoPeriodo.taxas.cieloBandeiras).length > 0 && (
              <span className="text-slate-500">
                {' '}
                — por bandeira:{' '}
                {Object.entries(resumoPeriodo.taxas.cieloBandeiras)
                  .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                  .join(' • ')}
              </span>
            )}
          </div>

          {/* Alelo */}
          <div>
            <strong className="text-slate-700">Alelo:</strong>{' '}
            {formatBRL(resumoPeriodo.taxas.alelo)}
            {Object.keys(resumoPeriodo.taxas.aleloBandeiras).length > 0 && (
              <span className="text-slate-500">
                {' '}
                — por bandeira:{' '}
                {Object.entries(resumoPeriodo.taxas.aleloBandeiras)
                  .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                  .join(' • ')}
              </span>
            )}
          </div>

          {/* iFood */}
          <div>
            <strong className="text-slate-700">iFood:</strong>{' '}
            {formatBRL(resumoPeriodo.taxas.ifood)}
            {Object.keys(resumoPeriodo.taxas.ifoodBandeiras).length > 0 && (
              <span className="text-slate-500">
                {' '}
                — por forma de pagamento:{' '}
                {Object.entries(resumoPeriodo.taxas.ifoodBandeiras)
                  .map(([forma, val]) => `${forma}: ${formatBRL(val)}`)
                  .join(' • ')}
              </span>
            )}
          </div>

          {/* Finanças 360 (se houver taxas) */}
          {resumoPeriodo.taxas.financas360 > 0 && (
            <div>
              <strong className="text-slate-700">Finanças 360:</strong>{' '}
              {formatBRL(resumoPeriodo.taxas.financas360)}
              {Object.keys(resumoPeriodo.taxas.financas360Bandeiras).length > 0 && (
                <span className="text-slate-500">
                  {' '}
                  — por bandeira:{' '}
                  {Object.entries(resumoPeriodo.taxas.financas360Bandeiras)
                    .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                    .join(' • ')}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* MATRIZ DE CONCILIAÇÃO COMPLETA: 15 Colunas, 3 Linhas por dia */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto max-w-full">
          <table className="w-full text-xs text-left border-collapse min-w-[1350px]">
            <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 uppercase tracking-wider text-[10px] sticky top-0 z-10">
              <tr>
                <th className="p-2 font-bold w-28 border-r border-slate-200">Data / Loja</th>
                <th className="p-2 font-bold w-24 border-r border-slate-200 text-center">Linha</th>
                {COLUNAS_MATRIZ.map((col) => (
                  <th
                    key={col.key}
                    className={`p-2 font-semibold text-right border-r border-slate-200 ${
                      col.key === 'totalDia' ? 'bg-slate-200/70 font-bold text-slate-900' : ''
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="p-2 font-semibold text-center w-28">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y-2 divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={18} className="p-8 text-center text-slate-400">
                    Carregando matriz de conciliação...
                  </td>
                </tr>
              ) : matrizDias.length === 0 ? (
                <tr>
                  <td colSpan={18} className="p-8 text-center text-slate-500">
                    Nenhum fechamento encontrado para o período. Importe relatórios Master Retail /
                    Mazza na página de Importações.
                  </td>
                </tr>
              ) : (
                matrizDias.map((dia) => {
                  const chaveLinha = `${dia.lojaId}_${dia.data}`

                  return (
                    <React.Fragment key={chaveLinha}>
                      {/* LINHA 1: FECHAMENTO (Master Retail + Mazza) */}
                      <tr className="bg-amber-50/70 hover:bg-amber-100/60 border-t-2 border-slate-300">
                        {/* Célula mesclada de Data / Loja — ITEM 3: apenas Loja 01, Loja 02, etc. SEM o nome da loja */}
                        <td
                          rowSpan={4}
                          className="p-2 border-r border-slate-200 align-top bg-slate-50/50 font-mono"
                        >
                          <div className="font-bold text-slate-900">{dia.data}</div>
                          <div className="text-xs font-bold text-amber-950 mt-0.5">
                            {getNomeCurtoLoja({ codigo: dia.lojaCodigo, nome: dia.lojaNome })}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            Resp: {dia.responsavelNome}
                          </div>
                          {/* Indicador linear sem badge/pílula */}
                          <div className="mt-1 text-[11px]">
                            {dia.auditado ? (
                              <div>
                                <span className="font-semibold text-emerald-700">Auditado</span>
                                {dia.auditadoPorNome && (
                                  <div className="text-[10px] text-slate-500 font-normal">
                                    por {dia.auditadoPorNome}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="font-semibold text-amber-700">Em aberto</span>
                            )}
                          </div>
                          {/* ITEM 2: Ocorrências abertas em texto linear simples com link direto */}
                          {dia.temOcorrenciaAberta && (
                            <div className="mt-1 text-[10px] text-slate-600 border-t border-slate-200 pt-1 space-y-0.5">
                              <span className="font-semibold text-rose-700 block">
                                Ocorrência(s) aberta(s):
                              </span>
                              {dia.ocorrenciasAbertas && dia.ocorrenciasAbertas.length > 0 ? (
                                dia.ocorrenciasAbertas.map((oc) => (
                                  <a
                                    key={oc.id}
                                    href={`/ocorrencias?id=${oc.id}`}
                                    className="block text-slate-700 hover:text-amber-700 underline truncate max-w-[120px]"
                                    title={`${oc.tipo} — ${oc.descricao}`}
                                  >
                                    • {oc.tipo}
                                    {oc.valor != null && oc.valor > 0
                                      ? ` (${formatBRL(oc.valor)})`
                                      : ''}
                                  </a>
                                ))
                              ) : (
                                <a
                                  href={`/ocorrencias`}
                                  className="text-rose-600 hover:underline block"
                                >
                                  • Ver ocorrência
                                </a>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Rótulo Linha 1 */}
                        <td className="p-2 border-r border-slate-200 font-bold text-amber-950 bg-amber-200/60 text-center text-[10px]">
                          FECHAMENTO
                        </td>

                        {/* Colunas Fechamento */}
                        {COLUNAS_MATRIZ.map((col) => {
                          const val = (dia.fechamento as any)[col.key] || 0
                          const isTotal = col.key === 'totalDia'
                          return (
                            <td
                              key={col.key}
                              className={`p-1.5 text-right font-mono border-r border-slate-200 ${
                                isTotal ? 'bg-amber-100 font-bold text-slate-900' : 'text-slate-800'
                              }`}
                            >
                              {val !== 0 ? formatBRL(val) : '—'}
                            </td>
                          )
                        })}

                        {/* Ações mescladas no bloco de 4 linhas */}
                        <td
                          rowSpan={4}
                          className="p-2 text-center align-middle border-l border-slate-200 space-y-1 bg-slate-50/30"
                        >
                          <Button
                            variant="ghost"
                            size="sm"
                            className={`h-6 px-1.5 text-[11px] w-full justify-start ${
                              dia.auditado
                                ? 'text-emerald-700 font-semibold hover:bg-emerald-50'
                                : 'text-slate-800 font-semibold hover:bg-slate-200'
                            }`}
                            onClick={() => handleAbrirModalAuditoria(dia)}
                          >
                            {dia.auditado ? '✓ Auditado' : 'Auditar Dia'}
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px] text-slate-600 hover:bg-slate-200 w-full justify-start"
                            onClick={() => {
                              setDiaSelecionado(dia)
                              setModalDetalheAberto(true)
                            }}
                          >
                            Ver Detalhes
                          </Button>

                          {podeGerenciarFechamentos && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-1.5 text-[11px] text-blue-700 hover:bg-blue-100 w-full justify-start"
                                onClick={() => {
                                  setDiaSelecionado(dia)
                                  setEditResponsavel(
                                    dia.responsavelNome !== '—' ? dia.responsavelNome : '',
                                  )
                                  setEditTempLoja(
                                    dia.fechamentoRaw?.temperatura_loja
                                      ? String(dia.fechamentoRaw.temperatura_loja)
                                      : '',
                                  )
                                  setEditTempEstoque(
                                    dia.fechamentoRaw?.temperatura_estoque
                                      ? String(dia.fechamentoRaw.temperatura_estoque)
                                      : '',
                                  )
                                  setEditObservacoes(dia.fechamentoRaw?.observacoes || '')
                                  setModalEditarAberto(true)
                                }}
                              >
                                <Edit className="w-3 h-3 mr-1" /> Editar
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-1.5 text-[11px] text-amber-700 hover:bg-amber-100 w-full justify-start"
                                onClick={() => {
                                  setDiaSelecionado(dia)
                                  if (dia.sobraFaltaReal === 0) {
                                    setSobraFaltaTipo('exata')
                                    setSobraFaltaValor('0')
                                  } else {
                                    setSobraFaltaTipo(dia.sobraFaltaReal > 0 ? 'sobra' : 'falta')
                                    setSobraFaltaValor(String(Math.abs(dia.sobraFaltaReal)))
                                  }
                                  setModalSobraFaltaAberto(true)
                                }}
                              >
                                Sobra/Falta
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-1.5 text-[11px] text-rose-700 hover:bg-rose-100 w-full justify-start"
                                onClick={() => {
                                  setDiaParaExcluir(dia)
                                  setModalExcluirAberto(true)
                                }}
                              >
                                <Trash2 className="w-3 h-3 mr-1" /> Excluir
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>

                      {/* LINHA CANCELAMENTOS (ITEM 1: entre Fechamento e Conciliação) */}
                      <tr className="bg-orange-50/40 hover:bg-orange-100/40 border-t border-orange-200">
                        {/* Rótulo Linha Cancelamentos */}
                        <td className="p-2 border-r border-slate-200 font-bold text-amber-950 bg-amber-100 text-center text-[10px]">
                          CANCELAMENTOS
                        </td>

                        {/* Células de Cancelamentos: valor e observação livres */}
                        {(() => {
                          const cancKey = `${dia.lojaId}_${dia.data}`
                          const isSavingCanc = salvandoCancelamento === cancKey
                          const cancValAtual = dia.cancelamento?.valor || 0
                          const cancObsAtual = dia.cancelamento?.observacao || ''

                          const valDisplay =
                            edicoesCancelamentoValor[cancKey] !== undefined
                              ? edicoesCancelamentoValor[cancKey]
                              : cancValAtual > 0
                                ? formatBRL(cancValAtual)
                                : '—'

                          const obsDisplay =
                            edicoesCancelamentoObs[cancKey] !== undefined
                              ? edicoesCancelamentoObs[cancKey]
                              : cancObsAtual

                          return (
                            <>
                              {/* Célula de Valor do cancelamento (editável manualmente) */}
                              <td
                                colSpan={4}
                                className="p-1 border-r border-slate-200 text-left bg-transparent"
                              >
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-amber-900 font-semibold uppercase tracking-wider pl-1">
                                    Valor abatido:
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="R$ 0,00"
                                    value={valDisplay}
                                    disabled={isSavingCanc}
                                    onFocus={(e) => {
                                      if (
                                        edicoesCancelamentoValor[cancKey] === undefined &&
                                        cancValAtual > 0
                                      ) {
                                        setEdicoesCancelamentoValor((prev) => ({
                                          ...prev,
                                          [cancKey]: String(cancValAtual).replace('.', ','),
                                        }))
                                        e.target.select()
                                      }
                                    }}
                                    onChange={(e) => {
                                      const v = e.target.value
                                      setEdicoesCancelamentoValor((prev) => ({
                                        ...prev,
                                        [cancKey]: v,
                                      }))
                                    }}
                                    onBlur={() => handleSalvarCancelamento(dia)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        ;(e.target as HTMLElement).blur()
                                      }
                                    }}
                                    className="w-32 text-right font-mono text-xs px-1.5 py-0.5 rounded border border-amber-200 hover:border-amber-400 focus:border-amber-600 focus:bg-white outline-none bg-white/70 font-semibold text-amber-950"
                                  />
                                </div>
                              </td>

                              {/* Célula de Observação do cancelamento */}
                              <td
                                colSpan={10}
                                className="p-1 border-r border-slate-200 text-left bg-transparent"
                              >
                                <div className="flex items-center gap-1.5 w-full">
                                  <span className="text-[10px] text-slate-500 whitespace-nowrap">
                                    Obs (nº venda cancelada / forma conferida no PDV):
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Ex: Venda cancelada nº 45892 no PDV 01, TEF cancelado no sistema..."
                                    value={obsDisplay}
                                    disabled={isSavingCanc}
                                    onChange={(e) => {
                                      const v = e.target.value
                                      setEdicoesCancelamentoObs((prev) => ({
                                        ...prev,
                                        [cancKey]: v,
                                      }))
                                    }}
                                    onBlur={() => handleSalvarCancelamento(dia)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        ;(e.target as HTMLElement).blur()
                                      }
                                    }}
                                    className="flex-1 font-sans text-xs px-2 py-0.5 rounded border border-slate-200 hover:border-slate-400 focus:border-slate-600 focus:bg-white outline-none bg-white/70 text-slate-800 placeholder:text-slate-400"
                                  />
                                </div>
                              </td>

                              {/* Coluna Total Dia do Cancelamento */}
                              <td className="p-1.5 text-right font-mono font-bold text-amber-950 bg-amber-100/60 border-r border-slate-200">
                                {cancValAtual > 0 ? formatBRL(cancValAtual) : '—'}
                              </td>
                            </>
                          )
                        })()}
                      </tr>

                      {/* LINHA 2: CONCILIAÇÃO (Relatórios Externos / Digitação Inline) */}
                      <tr className="bg-slate-200/50 hover:bg-slate-200/70 border-t border-slate-300">
                        {/* Rótulo Linha 2 */}
                        <td className="p-2 border-r border-slate-200 font-bold text-slate-800 bg-slate-300 text-center text-[10px]">
                          CONCILIAÇÃO
                        </td>

                        {/* Colunas Conciliação */}
                        {COLUNAS_MATRIZ.map((col) => {
                          const isTotal = col.key === 'totalDia'
                          const editKey = `${dia.lojaId}_${dia.data}_${col.key}`
                          const valPersistido = (dia.conciliacao as any)[col.key] || 0
                          const valorDisplay =
                            edicoesConciliacao[editKey] !== undefined
                              ? edicoesConciliacao[editKey]
                              : valPersistido > 0
                                ? formatBRL(valPersistido)
                                : '—'

                          if (isTotal) {
                            return (
                              <td
                                key={col.key}
                                className="p-1.5 text-right font-mono font-bold text-slate-900 bg-slate-300/60 border-r border-slate-200"
                              >
                                {valPersistido > 0 ? formatBRL(valPersistido) : '—'}
                              </td>
                            )
                          }

                          // Célula editável inline com mesmo formato moeda BR
                          const isSaving = salvandoCelula === editKey
                          return (
                            <td
                              key={col.key}
                              className="p-1 border-r border-slate-200 text-right bg-transparent"
                            >
                              <input
                                type="text"
                                placeholder="—"
                                value={valorDisplay}
                                disabled={isSaving}
                                onFocus={(e) => {
                                  // Ao focar, se não há edição pendente e há valor persistido > 0, normaliza para edição amigável
                                  if (
                                    edicoesConciliacao[editKey] === undefined &&
                                    valPersistido > 0
                                  ) {
                                    setEdicoesConciliacao((prev) => ({
                                      ...prev,
                                      [editKey]: String(valPersistido).replace('.', ','),
                                    }))
                                    // Seleciona o conteúdo para facilitar a digitação
                                    e.target.select()
                                  }
                                }}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setEdicoesConciliacao((prev) => ({
                                    ...prev,
                                    [editKey]: val,
                                  }))
                                }}
                                onBlur={() =>
                                  handleBlurConciliacao(dia, col.key as ColunaMatrizKey)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    ;(e.target as HTMLElement).blur()
                                  }
                                }}
                                className="w-full text-right font-mono text-xs px-1.5 py-0.5 rounded border border-transparent hover:border-slate-400 focus:border-slate-600 focus:bg-white outline-none transition-colors text-slate-800"
                              />
                            </td>
                          )
                        })}
                      </tr>

                      {/* LINHA 3: RESULTADO = (FECHAMENTO − CANCELAMENTOS) − CONCILIAÇÃO */}
                      <tr className="bg-white hover:bg-slate-50 font-mono border-t border-slate-200">
                        {/* Rótulo Linha 3 */}
                        <td className="p-2 border-r border-slate-200 font-bold text-slate-900 bg-slate-100 text-center text-[10px]">
                          RESULTADO
                        </td>

                        {/* Colunas Resultado */}
                        {COLUNAS_MATRIZ.map((col) => {
                          const resVal = (dia.resultado as any)[col.key] || 0
                          const isTotal = col.key === 'totalDia'
                          const isNegativo = resVal < -0.01
                          const isPositivo = resVal > 0.01

                          return (
                            <td
                              key={col.key}
                              className={`p-1.5 text-right border-r border-slate-200 ${
                                isTotal ? 'font-bold bg-slate-200/60' : ''
                              } ${
                                isNegativo
                                  ? 'text-rose-600 font-bold bg-rose-50/40'
                                  : isPositivo
                                    ? 'text-slate-800 font-semibold'
                                    : 'text-emerald-700'
                              }`}
                            >
                              <div className="flex flex-col items-end">
                                <span>{resVal !== 0 ? formatBRL(resVal) : '0,00'}</span>
                                {/* ITEM 2: Ação "Registrar ocorrência" no final da linha RESULTADO (coluna totalDia) */}
                                {isTotal && (
                                  <button
                                    type="button"
                                    onClick={() => handleAbrirOcorrenciaDireta(dia)}
                                    className="mt-1 text-[10px] font-sans font-semibold text-rose-700 hover:text-rose-900 hover:underline inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                                    title="Registrar ocorrência direta de falta/sobra de caixa para este fechamento"
                                  >
                                    <AlertTriangle className="w-3 h-3 text-rose-600" />
                                    Registrar ocorrência
                                  </button>
                                )}
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* MODAL: REGISTRAR OCORRÊNCIA DIRETA DE FALTA/SOBRA DE CAIXA (ITEM 2) */}
      <Dialog open={modalOcorrenciaAberto} onOpenChange={setModalOcorrenciaAberto}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Registrar Ocorrência de Falta / Sobra de Caixa
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Formulário pré-preenchido com a divergência do fechamento do dia. O valor registrado
              será o CONFERIDO pelo financeiro.
            </DialogDescription>
          </DialogHeader>

          {diaOcorrencia && (
            <div className="space-y-3 py-2 text-slate-700">
              {/* Resumo do fechamento do dia */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Loja:</span>
                  <span className="font-semibold text-slate-900">
                    {getNomeCurtoLoja({
                      codigo: diaOcorrencia.lojaCodigo,
                      nome: diaOcorrencia.lojaNome,
                    })}{' '}
                    — {diaOcorrencia.lojaNome}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Data do Fechamento:</span>
                  <span className="font-semibold font-mono text-slate-900">
                    {diaOcorrencia.data}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Fechamento Líquido (Fech − Canc):</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatBRL(
                      diaOcorrencia.fechamento.totalDia - (diaOcorrencia.cancelamento?.valor || 0),
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Conciliação (Operadoras):</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatBRL(diaOcorrencia.conciliacao.totalDia)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-700">Divergência Calculada:</span>
                  <span
                    className={`font-mono font-bold ${
                      diaOcorrencia.resultado.totalDia < 0 ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    {formatBRL(Math.abs(diaOcorrencia.resultado.totalDia))} (
                    {diaOcorrencia.resultado.totalDia < 0 ? 'Falta de caixa' : 'Sobra de caixa'})
                  </span>
                </div>
              </div>

              {/* Tipo de ocorrência */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Tipo de Divergência</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOcTipo('Falta de caixa')}
                    className={`py-1.5 text-center rounded border font-semibold text-xs ${
                      ocTipo === 'Falta de caixa'
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Falta de Caixa
                  </button>
                  <button
                    type="button"
                    onClick={() => setOcTipo('Sobra de caixa')}
                    className={`py-1.5 text-center rounded border font-semibold text-xs ${
                      ocTipo === 'Sobra de caixa'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Sobra de Caixa
                  </button>
                </div>
              </div>

              {/* Valor Conferido (editável pelo financeiro) */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Valor Conferido pelo Financeiro (R$)*
                </label>
                <Input
                  type="text"
                  placeholder="0,00"
                  value={ocValorConferido}
                  onChange={(e) => setOcValorConferido(e.target.value)}
                  className="text-xs h-8 font-mono bg-white"
                />
                <span className="text-[11px] text-slate-500">
                  O valor da ocorrência é o CONFERIDO pelo financeiro, ajustável se diferir da
                  divergência calculada.
                </span>
              </div>

              {/* Descrição / Contexto */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Descrição e Contexto*</label>
                <textarea
                  rows={2}
                  value={ocDescricao}
                  onChange={(e) => setOcDescricao(e.target.value)}
                  className="w-full text-xs p-2 rounded border border-slate-200 bg-white"
                  placeholder="Informe os detalhes da conferência física, operador do caixa ou lote..."
                />
              </div>

              {/* Justificativa / Providência inicial */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Justificativa / Providência Inicial
                </label>
                <Input
                  type="text"
                  placeholder="Ex: Solicitado termo de conferência da gerência da loja..."
                  value={ocJustificativa}
                  onChange={(e) => setOcJustificativa(e.target.value)}
                  className="text-xs h-8 bg-white"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={salvandoOcorrenciaDireta}
              onClick={() => {
                setModalOcorrenciaAberto(false)
                setDiaOcorrencia(null)
              }}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={salvandoOcorrenciaDireta}
              onClick={handleConfirmarOcorrenciaDireta}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {salvandoOcorrenciaDireta ? 'Gravando...' : 'Gravar Ocorrência Vinculada'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 1: EXCLUIR FECHAMENTO INDIVIDUAL */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Fechamento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação remove o fechamento e todos os registros filhos do dia para manter a
              conciliação consistente.
            </DialogDescription>
          </DialogHeader>

          {diaParaExcluir && (
            <div className="space-y-3 py-2 text-slate-700">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1">
                <div>
                  Loja:{' '}
                  <strong>
                    {diaParaExcluir.lojaCodigo} — {diaParaExcluir.lojaNome}
                  </strong>
                </div>
                <div>
                  Data: <strong>{diaParaExcluir.data}</strong>
                </div>
                <div>
                  Total do Fechamento:{' '}
                  <strong>{formatBRL(diaParaExcluir.fechamento.totalDia)}</strong>
                </div>
              </div>

              <p className="text-[11px] text-slate-600">
                Serão excluídos em cascata: itens de meios de pagamento, vendas PDV do dia,
                ocorrências vinculadas, movimentações de caixinha daquele fechamento, registros
                iFood e Mazza do dia e valores de conciliação.
              </p>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindoFechamento}
              onClick={() => setModalExcluirAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoFechamento}
              onClick={handleConfirmarExclusaoUnitaria}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs"
            >
              {excluindoFechamento ? 'Excluindo...' : 'Sim, Excluir Fechamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: EXCLUSÃO EM LOTE (PARA TESTES DE IMPORTAÇÃO) */}
      <Dialog open={modalExclusaoLoteAberto} onOpenChange={setModalExclusaoLoteAberto}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-900 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Limpeza em Lote de Fechamentos de Teste
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite limpar múltiplos fechamentos de teste por loja e intervalo de datas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Loja Alvo</label>
              <select
                value={loteLojaId}
                onChange={(e) => setLoteLojaId(e.target.value)}
                className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs"
              >
                <option value="todas">Todas as Lojas</option>
                {lojas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} — {l.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Data Inicial</label>
                <Input
                  type="date"
                  value={loteDataInicio}
                  onChange={(e) => setLoteDataInicio(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Data Final</label>
                <Input
                  type="date"
                  value={loteDataFim}
                  onChange={(e) => setLoteDataFim(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 space-y-1">
              <strong>Atenção:</strong> Todos os fechamentos, movimentações de caixinha, ocorrências
              e lançamentos de conciliação das lojas e datas selecionadas serão excluídos de forma
              irreversível.
            </div>

            <div className="space-y-1 pt-1">
              <label className="font-semibold text-slate-800">
                Digite <strong className="text-rose-700">EXCLUIR</strong> para confirmar:
              </label>
              <Input
                type="text"
                placeholder="EXCLUIR"
                value={confirmacaoLoteTexto}
                onChange={(e) => setConfirmacaoLoteTexto(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindoLote}
              onClick={() => setModalExclusaoLoteAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoLote || confirmacaoLoteTexto.trim().toUpperCase() !== 'EXCLUIR'}
              onClick={handleConfirmarExclusaoLote}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindoLote ? 'Excluindo Lote...' : 'Confirmar Limpeza em Lote'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: EDITAR FECHAMENTO (LOJA / DADOS OPERACIONAIS) */}
      <Dialog open={modalEditarAberto} onOpenChange={setModalEditarAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Edit className="w-4 h-4 text-blue-600" />
              Editar Fechamento da Loja
            </DialogTitle>
          </DialogHeader>

          {diaSelecionado && (
            <div className="space-y-3 py-2 text-slate-700">
              <p className="text-slate-600">
                Loja: <strong>{diaSelecionado.lojaCodigo}</strong> • Data:{' '}
                <strong>{diaSelecionado.data}</strong>
              </p>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Responsável pelo Fechamento</label>
                <Input
                  type="text"
                  placeholder="Nome do operador / gerente..."
                  value={editResponsavel}
                  onChange={(e) => setEditResponsavel(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Temp. Loja (°C)</label>
                  <Input
                    type="number"
                    step="0.1"
                    placeholder="24"
                    value={editTempLoja}
                    onChange={(e) => setEditTempLoja(e.target.value)}
                    className="h-8 text-xs bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Temp. Estoque (°C)</label>
                  <Input
                    type="number"
                    step="0.1"
                    placeholder="22"
                    value={editTempEstoque}
                    onChange={(e) => setEditTempEstoque(e.target.value)}
                    className="h-8 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Observações Operacionais</label>
                <textarea
                  rows={3}
                  value={editObservacoes}
                  onChange={(e) => setEditObservacoes(e.target.value)}
                  className="w-full text-xs p-2 rounded border border-slate-200 bg-white"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={salvandoEdicao}
              onClick={() => setModalEditarAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={salvandoEdicao}
              onClick={handleSalvarEdicaoFechamento}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {salvandoEdicao ? 'Salvando...' : 'Salvar Fechamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: AUDITORIA DETALHADA DO DIA */}
      <Dialog open={modalDetalheAberto} onOpenChange={setModalDetalheAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center justify-between">
              <span>
                Auditoria do Dia: {diaSelecionado?.lojaCodigo} — {diaSelecionado?.data}
              </span>
              <span className="text-xs font-normal text-slate-500 font-mono">
                {diaSelecionado?.statusTexto}
              </span>
            </DialogTitle>
          </DialogHeader>

          {diaSelecionado && (
            <div className="space-y-4 pt-2">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <span className="text-slate-500 text-[10px] block">Responsável</span>
                  <span className="font-semibold text-slate-800">
                    {diaSelecionado.responsavelNome}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Temp. Loja / Estoque</span>
                  <span className="font-semibold text-slate-800">
                    {diaSelecionado.fechamentoRaw?.temperatura_loja || 0}°C /{' '}
                    {diaSelecionado.fechamentoRaw?.temperatura_estoque || 0}°C
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Total Fechamento</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {formatBRL(diaSelecionado.fechamento.totalDia)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Total Conciliado</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {formatBRL(diaSelecionado.conciliacao.totalDia)}
                  </span>
                </div>
              </div>

              {/* Sessões Mazza se disponíveis */}
              {diaSelecionado.detalhesMazza && Array.isArray(diaSelecionado.detalhesMazza) && (
                <div className="border border-amber-200 rounded-lg p-3 bg-amber-50/30 space-y-2">
                  <span className="font-bold text-amber-950 text-xs block">
                    Sessões do Mazza Importadas no Dia:
                  </span>
                  <div className="space-y-1.5">
                    {diaSelecionado.detalhesMazza.map((sess: any, sIdx: number) => (
                      <div
                        key={sIdx}
                        className="p-2 bg-white rounded border border-amber-200 flex items-center justify-between text-xs"
                      >
                        <div>
                          <strong>Sessão {sess.sessao}</strong> ({sess.caixa}) — Operador:{' '}
                          {sess.operador}
                        </div>
                        <div className="font-mono text-amber-900 font-bold">
                          {formatBRL(sess.total)} (Dinheiro: {formatBRL(sess.dinheiro)} | PIX:{' '}
                          {formatBRL(sess.pix)})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalDetalheAberto(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: SOBRA / FALTA AUDITÁVEL */}
      <Dialog open={modalSobraFaltaAberto} onOpenChange={setModalSobraFaltaAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Lançamento de Sobra / Falta Auditável
            </DialogTitle>
          </DialogHeader>

          {diaSelecionado && (
            <div className="space-y-4 pt-2">
              <p className="text-slate-600">
                Loja: <strong>{diaSelecionado.lojaCodigo}</strong> • Data:{' '}
                <strong>{diaSelecionado.data}</strong>
              </p>

              <div className="space-y-2">
                <label className="font-semibold text-slate-700 block">Tipo de Apuração</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSobraFaltaTipo('falta')}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'falta'
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Falta de Caixa
                  </button>
                  <button
                    type="button"
                    onClick={() => setSobraFaltaTipo('sobra')}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'sobra'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Sobra de Caixa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSobraFaltaTipo('exata')
                      setSobraFaltaValor('0')
                    }}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'exata'
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Sem Diferença (R$ 0,00)
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Valor (R$)</label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={sobraFaltaValor}
                  onChange={(e) => setSobraFaltaValor(e.target.value)}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Motivo / Justificativa Auditável
                </label>
                <textarea
                  rows={3}
                  placeholder="Ex: Diferença na contagem do envelope no escritório..."
                  value={sobraFaltaMotivo}
                  onChange={(e) => setSobraFaltaMotivo(e.target.value)}
                  className="w-full text-xs p-2 rounded border border-slate-200 bg-white"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalSobraFaltaAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={salvandoSobraFalta}
              onClick={handleSalvarSobraFalta}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
            >
              {salvandoSobraFalta ? 'Salvando...' : 'Confirmar Lançamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* MODAL 6: AUDITORIA EXPLÍCITA PELO FINANCEIRO (Item 2 e 3) */}
      <Dialog open={modalAuditoriaAberto} onOpenChange={setModalAuditoriaAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Auditoria Final do Dia — Ação do Financeiro
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O dia só recebe o status "Auditado" com esta ação explícita. Todas as sobras e
              diferenças devem estar justificadas.
            </DialogDescription>
          </DialogHeader>

          {diaSelecionado && (
            <div className="space-y-3 py-2 text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Loja / Data:</span>
                  <span className="font-semibold text-slate-900">
                    {diaSelecionado.lojaCodigo} — {diaSelecionado.data}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Fechamento (Master Retail):</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatBRL(diaSelecionado.fechamento.totalDia)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Conciliação (Operadoras):</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatBRL(diaSelecionado.conciliacao.totalDia)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-700">Diferença (RESULTADO):</span>
                  <span
                    className={`font-mono font-bold ${
                      Math.abs(diaSelecionado.resultado.totalDia) > 0.05
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatBRL(diaSelecionado.resultado.totalDia)}
                  </span>
                </div>
                {diaSelecionado.sobraFaltaReal !== 0 && (
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-700">Sobra / Falta Física:</span>
                    <span
                      className={`font-mono font-bold ${
                        diaSelecionado.sobraFaltaReal < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatBRL(diaSelecionado.sobraFaltaReal)}
                    </span>
                  </div>
                )}
              </div>

              {/* Status da Auditoria Atual se já foi auditado antes */}
              {diaSelecionado.auditado && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-900 text-[11px]">
                  <strong>Dia já auditado</strong> por{' '}
                  {diaSelecionado.auditadoPorNome || 'financeiro'}
                  {diaSelecionado.auditadoEm &&
                    ` em ${new Date(diaSelecionado.auditadoEm).toLocaleString('pt-BR')}`}
                  . Re-auditar atualizará o valor final nos módulos vinculados.
                </div>
              )}

              {/* Campo de Justificativa Auditável (Obrigatório se houver diferença) */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Justificativa de Sobras e Diferenças{' '}
                  {(Math.abs(diaSelecionado.resultado.totalDia) > 0.05 ||
                    Math.abs(diaSelecionado.sobraFaltaReal) > 0.05) && (
                    <span className="text-rose-600 font-bold">* (Obrigatório para auditar)</span>
                  )}
                </label>
                <textarea
                  rows={3}
                  placeholder={
                    Math.abs(diaSelecionado.resultado.totalDia) > 0.05 ||
                    Math.abs(diaSelecionado.sobraFaltaReal) > 0.05
                      ? 'Descreva claramente o motivo da sobra/falta ou diferença de conciliação para liberação...'
                      : 'Observação opcional da auditoria...'
                  }
                  value={justificativaAuditoria}
                  onChange={(e) => setJustificativaAuditoria(e.target.value)}
                  className="w-full text-xs p-2 rounded border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded border border-slate-200 space-y-1">
                <span className="font-semibold text-slate-700 block">
                  Fluxos disparados após confirmação:
                </span>
                <div>
                  • O valor final auditado alimenta o FAT realizado em Metas e FAT fiscal em
                  Impostos.
                </div>
                <div>
                  • O menu Envelopes/Depósitos é alimentado com a relação de envelopes de dinheiro
                  da loja.
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={executandoAuditoria}
              onClick={() => setModalAuditoriaAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={executandoAuditoria}
              onClick={handleConfirmarAuditoria}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs"
            >
              {executandoAuditoria ? 'Auditando...' : 'Confirmar e Auditar Dia'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL IMPORTAR CONCILIAÇÃO (CIELO / ALELO / IFOOD) */}
      <ModalImportarConciliacao
        aberto={modalImportarConciliacaoAberto}
        onOpenChange={setModalImportarConciliacaoAberto}
        lojas={lojas}
        lojaPadraoId={lojaFiltro}
        usuarioId={user?.id}
        onImportadoSucesso={carregarMatriz}
      />

      {/* MODAL IMPORTAR FINANÇAS 360 (ALIMENTA A LINHA FECHAMENTO) */}
      <ModalImportarFinancas360
        aberto={modalImportarFinancas360Aberto}
        onOpenChange={setModalImportarFinancas360Aberto}
        lojas={lojas}
        lojaPadraoId={lojaFiltro}
        usuarioId={user?.id}
        onImportadoSucesso={carregarMatriz}
      />
    </div>
  )
}

export default AuditoriaFechamentoCacau
