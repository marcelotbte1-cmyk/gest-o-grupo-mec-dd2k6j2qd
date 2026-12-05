import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import pb from '@/lib/pocketbase/client'
import { RhResumoContabilidade, ItemResumoContabilidade } from '@/types'
import {
  buscarResumoContabilidade,
  gerarItensSugeridos,
  salvarRascunhoResumo,
  fecharResumoContabilidade,
  reabrirResumoContabilidade,
  listarHistoricoResumos,
  exportarResumoCsv,
} from '@/services/resumoContabilidade'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import { minutosParaHora, horaParaMinutos } from '@/lib/pontoCalculos'
import {
  PopoverAtestadoFaltas,
  ItemAtestadoFalta,
  resumoAtestadoFaltas,
} from '@/components/rh/PopoverAtestadoFaltas'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import {
  FileSpreadsheet,
  Save,
  Lock,
  Unlock,
  Download,
  Clock,
  Building2,
  Calendar,
  History,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react'

const MESES = [
  { valor: 1, nome: 'Janeiro' },
  { valor: 2, nome: 'Fevereiro' },
  { valor: 3, nome: 'Março' },
  { valor: 4, nome: 'Abril' },
  { valor: 5, nome: 'Maio' },
  { valor: 6, nome: 'Junho' },
  { valor: 7, nome: 'Julho' },
  { valor: 8, nome: 'Agosto' },
  { valor: 9, nome: 'Setembro' },
  { valor: 10, nome: 'Outubro' },
  { valor: 11, nome: 'Novembro' },
  { valor: 12, nome: 'Dezembro' },
]

export const ResumoContabilidade: React.FC = () => {
  const { user, perfil, can, isAdmin, lojasAutorizadas } = useAuth()

  // Restrição de acesso: configurável por permissão ou Administrador
  const temPermissao =
    isAdmin ||
    can('resumo_contabilidade', 'visualizar') ||
    perfil === 'Administrador' ||
    perfil === 'Financeiro' ||
    user?.perfil === 'Administrador' ||
    user?.perfil === 'Financeiro'

  // Competência inicial: mês corrente
  const dataHoje = new Date()
  const [ano, setAno] = useFiltroPersistente<number>(
    'rh_resumo_contabilidade',
    'ano',
    dataHoje.getFullYear(),
  )
  const [mes, setMes] = useFiltroPersistente<number>(
    'rh_resumo_contabilidade',
    'mes',
    dataHoje.getMonth() + 1,
  )

  // Lojas: 'all' (Todas) consolida todas as lojas da permissão do usuário
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'rh_resumo_contabilidade',
    'loja',
    'all',
  )
  const modoTodas = !lojaSelecionadaId || lojaSelecionadaId === 'all'

  // Estado do resumo carregado
  const [resumo, setResumo] = useState<RhResumoContabilidade | null>(null)
  const [itens, setItens] = useState<ItemResumoContabilidade[]>([])

  // Carregamento e salvamento
  const [carregando, setCarregando] = useState<boolean>(false)
  const [salvando, setSalvando] = useState<boolean>(false)
  const [fechando, setFechando] = useState<boolean>(false)

  // Modal Fechamento
  const [modalFecharAberto, setModalFecharAberto] = useState<boolean>(false)

  // Modal Reabertura
  const [modalReabrirAberto, setModalReabrirAberto] = useState<boolean>(false)
  const [justificativaReabertura, setJustificativaReabertura] = useState<string>('')

  // Modal Histórico
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState<boolean>(false)
  const [historico, setHistorico] = useState<RhResumoContabilidade[]>([])
  const [carregandoHistorico, setCarregandoHistorico] = useState<boolean>(false)

  // Ordenação clicável no cabeçalho (todas as colunas)
  type CampoOrdenacaoResumo =
    | 'colaborador_nome'
    | 'cargo_nome'
    | 'loja_registro_nome'
    | 'dias_atestado'
    | 'dias_falta'
    | 'horas_extras_60_minutos'
    | 'horas_extras_100_minutos'
    | 'ferias_inicio'
    | 'feriados_no_mes'
    | 'vr_valor'
    | 'auxilio_combustivel_valor'
    | 'vt_valor'
    | 'vt_percentual_desconto'
    | 'vt_liquido'
    | 'observacoes'
  const [ordenacao, setOrdenacao] = useState<EstadoOrdenacao<CampoOrdenacaoResumo> | null>(null)
  const handleOrdenar = (campo: CampoOrdenacaoResumo) =>
    setOrdenacao((atual) => alternarOrdenacao(atual, campo, 'asc'))

  // Edição de horas em HH:mm: mantém o texto parcial enquanto digita
  const [edicaoHe, setEdicaoHe] = useState<{
    id: string
    campo: 'horas_extras_60_minutos' | 'horas_extras_100_minutos'
    texto: string
  } | null>(null)

  // Carrega o resumo contábil para a loja (ou Todas) e competência selecionadas
  const carregarResumo = useCallback(async () => {
    if (!ano || !mes) return

    setCarregando(true)
    try {
      if (modoTodas) {
        // Consolidação de todas as lojas da permissão do usuário (somente visualização)
        const consolidado: ItemResumoContabilidade[] = []
        const vistos = new Set<string>()
        for (const loja of lojasAutorizadas) {
          const existente = await buscarResumoContabilidade(loja.id, ano, mes)
          const itensLoja =
            existente?.itens && existente.itens.length > 0
              ? existente.itens
              : await gerarItensSugeridos(loja.id, ano, mes).catch(() => [])
          for (const it of itensLoja) {
            if (vistos.has(it.colaborador_id)) continue
            vistos.add(it.colaborador_id)
            consolidado.push(it)
          }
        }
        setResumo(null)
        setItens(consolidado)
        return
      }

      const existente = await buscarResumoContabilidade(lojaSelecionadaId, ano, mes)

      if (existente && existente.itens && existente.itens.length > 0) {
        setResumo(existente)
        setItens(existente.itens)
      } else {
        // Se ainda não foi salvo ou não tem itens, gerar sugestões pré-preenchidas
        const sugeridos = await gerarItensSugeridos(lojaSelecionadaId, ano, mes)
        setResumo(existente || null)
        setItens(sugeridos)
      }
    } catch (err: any) {
      console.error('Erro ao carregar resumo contábil:', err)
      toast({
        title: 'Atenção',
        description: 'Não foi possível carregar os dados contábeis desta competência.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [modoTodas, lojaSelecionadaId, lojasAutorizadas, ano, mes])

  useEffect(() => {
    if (temPermissao) {
      carregarResumo()
    }
  }, [temPermissao, carregarResumo])

  // Loja ativa selecionada
  const lojaAtual = useMemo(() => {
    return lojasAutorizadas.find((l) => l.id === lojaSelecionadaId) || null
  }, [lojasAutorizadas, lojaSelecionadaId])

  const statusAtual = resumo?.status || 'Aberto'
  const estaFechado = statusAtual === 'Fechado'

  // Ordenação aplicada em memória (sem alterar o array original)
  const itensOrdenados = useMemo(
    () =>
      ordenarLista<ItemResumoContabilidade, CampoOrdenacaoResumo>(itens, ordenacao, (it, campo) => {
        const val = it[campo]
        if (val === undefined || val === null) return ''
        return val
      }),
    [itens, ordenacao],
  )

  // Manipulador de edição de campo na grade (por colaborador, independe da ordenação)
  const handleAlterarItem = (
    colaboradorId: string,
    campo: keyof ItemResumoContabilidade,
    valor: any,
  ) => {
    if (estaFechado || modoTodas) return

    setItens((prev) =>
      prev.map((it) => {
        if (it.colaborador_id !== colaboradorId) return it
        const item = { ...it, [campo]: valor }

        // Se alterou vt_valor ou vt_percentual_desconto, recalcula VT líquido
        if (campo === 'vt_valor' || campo === 'vt_percentual_desconto') {
          const vValor = campo === 'vt_valor' ? Number(valor) || 0 : item.vt_valor || 0
          const vPerc =
            campo === 'vt_percentual_desconto'
              ? Number(valor) || 0
              : item.vt_percentual_desconto || 0
          item.vt_liquido = Math.round(vValor * (vPerc / 100) * 100) / 100
        }

        return item
      }),
    )
  }

  // Atestados e Faltas: itens detalhados por colaborador, gravados no campo itens JSON
  const obterItensAtestadoFaltas = (colaboradorId: string): ItemAtestadoFalta[] => {
    const it = itens.find((i) => i.colaborador_id === colaboradorId) as
      | (ItemResumoContabilidade & { atestado_faltas_itens?: ItemAtestadoFalta[] })
      | undefined
    return it?.atestado_faltas_itens || []
  }

  const handleAlterarItensAtestadoFaltas = (
    colaboradorId: string,
    novosItens: ItemAtestadoFalta[],
  ) => {
    if (estaFechado || modoTodas) return
    setItens((prev) =>
      prev.map((it) =>
        it.colaborador_id === colaboradorId
          ? ({ ...it, atestado_faltas_itens: novosItens } as ItemResumoContabilidade)
          : it,
      ),
    )
    // Recalcula os contadores resumidos que alimentam contabilidade
    const diasAtest = novosItens
      .filter((i) => i.tipo === 'Atestado')
      .reduce((s, i) => s + (Number(i.dias) || 0), 0)
    const diasFalta = novosItens
      .filter((i) => i.tipo === 'Falta')
      .reduce((s, i) => s + (Number(i.dias) || 0), 0)
    setItens((prev2) =>
      prev2.map((it) =>
        it.colaborador_id === colaboradorId
          ? { ...it, dias_atestado: diasAtest, dias_falta: diasFalta }
          : it,
      ),
    )
  }

  // Horas em HH:mm: exibe com minutosParaHora e converte a digitação com horaParaMinutos
  const valorHe = (
    id: string,
    campo: 'horas_extras_60_minutos' | 'horas_extras_100_minutos',
    minutos?: number,
  ) => {
    if (edicaoHe && edicaoHe.id === id && edicaoHe.campo === campo) return edicaoHe.texto
    return minutosParaHora(minutos || 0)
  }

  const handleAlterarHe = (
    colaboradorId: string,
    campo: 'horas_extras_60_minutos' | 'horas_extras_100_minutos',
    texto: string,
  ) => {
    setEdicaoHe({ id: colaboradorId, campo, texto })
    const t = texto.trim()
    let minutos = 0
    if (t !== '') {
      const parseado = horaParaMinutos(t)
      if (parseado !== null) {
        minutos = parseado
      } else {
        const dec = Number(t.replace(',', '.'))
        if (!Number.isNaN(dec)) minutos = Math.round(dec * 60)
      }
    }
    handleAlterarItem(colaboradorId, campo, minutos)
  }

  // Recarregar sugestões automáticas sobrescrevendo alterações locais (com confirmação)
  const handleRecalcularSugestoes = async () => {
    if (estaFechado || modoTodas) return
    setCarregando(true)
    try {
      const sugeridos = await gerarItensSugeridos(lojaSelecionadaId, ano, mes)
      setItens(sugeridos)
      toast({
        title: 'Valores atualizados',
        description: 'Valores sugeridos pré-preenchidos a partir das folhas e políticas ativas!',
      })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: 'Erro ao recalcular valores sugeridos.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  // Salvar Rascunho
  const handleSalvarRascunho = async () => {
    if (!lojaSelecionadaId || modoTodas) return
    setSalvando(true)
    try {
      const salvo = await salvarRascunhoResumo({
        id: resumo?.id,
        lojaId: lojaSelecionadaId,
        competenciaAno: ano,
        competenciaMes: mes,
        itens,
      })
      setResumo(salvo)
      toast({
        title: 'Sucesso',
        description: 'Rascunho do resumo contábil salvo com sucesso!',
      })
    } catch (err: any) {
      console.error('Erro ao salvar rascunho:', err)
      toast({
        title: 'Erro',
        description: 'Falha ao salvar rascunho do resumo contábil.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  // Fechar o Resumo Contábil da Competência
  const handleConfirmarFechamento = async () => {
    if (!lojaSelecionadaId || modoTodas || !user) return
    setFechando(true)
    try {
      // Garante que o registro base existe antes de fechar
      let idResumo = resumo?.id
      if (!idResumo) {
        const salvo = await salvarRascunhoResumo({
          lojaId: lojaSelecionadaId,
          competenciaAno: ano,
          competenciaMes: mes,
          itens,
        })
        idResumo = salvo.id
      }

      const fechado = await fecharResumoContabilidade({
        id: idResumo,
        usuarioId: user.id,
        usuarioNome: user.name || user.email || 'Usuário Financeiro/Admin',
        lojaNome: lojaAtual ? `${lojaAtual.codigo} - ${lojaAtual.nome}` : 'Loja',
        competenciaAno: ano,
        competenciaMes: mes,
        itens,
      })

      setResumo(fechado)
      setModalFecharAberto(false)
      toast({
        title: 'Resumo Fechado',
        description: 'Resumo contábil fechado com sucesso! Edição bloqueada.',
      })
    } catch (err: any) {
      console.error('Erro ao fechar resumo:', err)
      toast({
        title: 'Erro',
        description: 'Falha ao fechar o resumo contábil.',
        variant: 'destructive',
      })
    } finally {
      setFechando(false)
    }
  }

  // Reabrir Resumo
  const handleConfirmarReabertura = async () => {
    if (!resumo?.id || !user) return
    try {
      const reaberto = await reabrirResumoContabilidade({
        id: resumo.id,
        usuarioId: user.id,
        usuarioNome: user.name || user.email || 'Usuário Financeiro/Admin',
        justificativa: justificativaReabertura,
      })
      setResumo(reaberto)
      setModalReabrirAberto(false)
      setJustificativaReabertura('')
      toast({
        title: 'Edição Reaberta',
        description: 'Resumo contábil reaberto para edição.',
      })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: 'Falha ao reabrir resumo contábil.',
        variant: 'destructive',
      })
    }
  }

  // Exportar Planilha CSV
  const handleExportar = () => {
    if (!resumo && itens.length === 0) {
      toast({
        title: 'Aviso',
        description: 'Não há dados para exportar.',
      })
      return
    }

    const objResumo: RhResumoContabilidade = resumo || {
      id: '',
      loja_id: modoTodas ? '' : lojaSelecionadaId,
      competencia_ano: ano,
      competencia_mes: mes,
      status: 'Aberto',
    }

    exportarResumoCsv(
      objResumo,
      itens,
      modoTodas ? 'Todas_as_Lojas' : lojaAtual ? `${lojaAtual.codigo}_${lojaAtual.nome}` : 'Loja',
    )
    toast({
      title: 'Download iniciado',
      description: 'Planilha gerada com sucesso!',
    })
  }

  // Abrir Histórico
  const handleAbrirHistorico = async () => {
    setModalHistoricoAberto(true)
    setCarregandoHistorico(true)
    try {
      const hist = await listarHistoricoResumos(modoTodas ? undefined : lojaSelecionadaId)
      setHistorico(hist)
    } catch (_) {
      setHistorico([])
    } finally {
      setCarregandoHistorico(false)
    }
  }

  // Bloqueio de Acesso para Perfis Não Autorizados
  if (!temPermissao) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Acesso Restrito</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          O módulo <strong>Resumo para Contabilidade</strong> é de uso exclusivo dos perfis{' '}
          <strong>Administrador</strong> e <strong>Financeiro</strong>.
        </p>
      </div>
    )
  }

  // Formatação de data em texto linear
  const textoFechamento = modoTodas
    ? 'Consolidação de todas as lojas (somente visualização)'
    : estaFechado && resumo?.fechado_em
      ? `Fechado em ${new Date(resumo.fechado_em).toLocaleDateString('pt-BR')} por ${
          resumo.expand?.fechado_por_id?.name || 'Administrador/Financeiro'
        }`
      : 'Aberto'

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto p-3 md:p-6">
      {/* Cabeçalho */}
      <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-indigo-700" />
            <span>Resumo para Contabilidade</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Apuração mensal por colaborador para fechamento contábil e folha de pagamento
          </p>
        </div>

        {/* Status em texto linear simples sem badges coloridos */}
        <div className="text-xs text-slate-700 font-medium">
          <span className="text-slate-500">Status: </span>
          <strong
            className={
              estaFechado ? 'text-slate-900 font-semibold' : 'text-slate-900 font-semibold'
            }
          >
            {textoFechamento}
          </strong>
        </div>
      </div>

      {/* Barra de Filtros e Ações */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
            <Label className="text-xs font-semibold text-slate-700">Loja:</Label>
            <select
              value={modoTodas ? 'all' : lojaSelecionadaId}
              onChange={(e) => setLojaSelecionadaId(e.target.value)}
              className="h-8 text-xs bg-white border border-slate-300 rounded px-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400 min-w-[180px]"
            >
              <option value="all">Todas as lojas</option>
              {lojasAutorizadas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} - {l.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <Label className="text-xs font-semibold text-slate-700">Competência:</Label>
            <select
              value={mes}
              onChange={(e) => setMes(parseInt(e.target.value, 10))}
              className="h-8 text-xs bg-white border border-slate-300 rounded px-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
            >
              {MESES.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.nome}
                </option>
              ))}
            </select>

            <select
              value={ano}
              onChange={(e) => setAno(parseInt(e.target.value, 10))}
              className="h-8 text-xs bg-white border border-slate-300 rounded px-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
            >
              {[2024, 2025, 2026, 2027].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {!estaFechado && !modoTodas && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleRecalcularSugestoes}
              disabled={carregando}
              className="h-8 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-1"
              title="Recarrega valores sugeridos das políticas salariais e das folhas de ponto"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              <span>Sugerir Valores</span>
            </Button>
          )}
        </div>

        {/* Ações */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleAbrirHistorico}
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-1"
          >
            <History className="w-3.5 h-3.5 text-slate-500" />
            <span>Histórico</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportar}
            className="h-8 text-xs border-indigo-300 text-indigo-800 hover:bg-indigo-50 flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Planilha (CSV)</span>
          </Button>

          {!estaFechado && !modoTodas ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSalvarRascunho}
                disabled={salvando || carregando}
                className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Rascunho</span>
              </Button>

              <Button
                size="sm"
                onClick={() => setModalFecharAberto(true)}
                disabled={fechando || carregando || itens.length === 0}
                className="h-8 text-xs bg-indigo-700 hover:bg-indigo-800 text-white flex items-center gap-1 shadow-sm"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Fechar Competência</span>
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalReabrirAberto(true)}
              className="h-8 text-xs border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Reabrir Edição</span>
            </Button>
          )}
        </div>
      </div>

      {/* Grade com uma linha por funcionário */}
      <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-3 md:p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-bold text-slate-800">
              Detalhamento de Colaboradores —{' '}
              {modoTodas ? 'Todas as lojas' : lojaAtual?.nome || 'Loja'} (
              {MESES.find((m) => m.valor === mes)?.nome}/{ano})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Valores pré-preenchidos das folhas e da política salarial vigente. Lançamento manual
              do mês prevalece.
            </CardDescription>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            {itens.length} colaborador(es) listado(s)
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {carregando ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <Clock className="w-6 h-6 text-indigo-600 animate-spin mx-auto mb-2" />
              Carregando dados contábeis da competência...
            </div>
          ) : itens.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum colaborador ativo encontrado nesta loja. Verifique o cadastro de colaboradores.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-[11px] text-left border-collapse min-w-[1300px]">
                <thead>
                  <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-200 font-semibold text-[11px]">
                    <CabecalhoOrdenavel
                      campo="colaborador_nome"
                      label="Colaborador"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      className="py-2 px-2 sticky left-0 bg-slate-100 z-10 w-[200px]"
                    />
                    <CabecalhoOrdenavel
                      campo="cargo_nome"
                      label="Cargo"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      className="py-2 px-1 w-[120px]"
                    />
                    <CabecalhoOrdenavel
                      campo="loja_registro_nome"
                      label="Loja Reg."
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      className="py-2 px-1 w-[110px]"
                    />
                    <CabecalhoOrdenavel
                      campo="dias_atestado"
                      label="Atestado / Faltas"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[120px]"
                      title="Clique na célula para editar atestados e faltas"
                    />
                    <CabecalhoOrdenavel
                      campo="horas_extras_60_minutos"
                      label="HE 60%"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[75px]"
                      title="Horas extras 60% em HH:mm (clique para ordenar)"
                    />
                    <CabecalhoOrdenavel
                      campo="horas_extras_100_minutos"
                      label="HE 100%"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[75px]"
                      title="Horas extras 100% em HH:mm (clique para ordenar)"
                    />
                    <CabecalhoOrdenavel
                      campo="ferias_inicio"
                      label="Férias (Início - Fim)"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[160px]"
                    />
                    <CabecalhoOrdenavel
                      campo="feriados_no_mes"
                      label="Feriados"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[60px]"
                    />
                    <CabecalhoOrdenavel
                      campo="vr_valor"
                      label="VR (R$)"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="right"
                      className="py-2 px-1 w-[85px]"
                    />
                    <CabecalhoOrdenavel
                      campo="auxilio_combustivel_valor"
                      label="Combust. (R$)"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="right"
                      className="py-2 px-1 w-[85px]"
                    />
                    <CabecalhoOrdenavel
                      campo="vt_valor"
                      label="VT (R$)"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="right"
                      className="py-2 px-1 w-[85px]"
                    />
                    <CabecalhoOrdenavel
                      campo="vt_percentual_desconto"
                      label="% Desc"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="center"
                      className="py-2 px-1 w-[60px]"
                    />
                    <CabecalhoOrdenavel
                      campo="vt_liquido"
                      label="VT Líq. (R$)"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      alinhamento="right"
                      className="py-2 px-1 w-[85px]"
                    />
                    <CabecalhoOrdenavel
                      campo="observacoes"
                      label="Observações"
                      ordenacao={ordenacao}
                      onOrdenar={handleOrdenar}
                      className="py-2 px-2 w-[160px]"
                    />
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {itensOrdenados.map((it, idx) => (
                    <tr
                      key={it.colaborador_id || idx}
                      className={
                        idx % 2 === 0
                          ? 'bg-white hover:bg-slate-50/50'
                          : 'bg-slate-50/30 hover:bg-slate-50'
                      }
                    >
                      {/* Colaborador */}
                      <td className="py-1.5 px-2 sticky left-0 bg-inherit z-10">
                        <div className="font-semibold text-slate-900 truncate max-w-[190px]">
                          {it.colaborador_nome}
                        </div>
                        {it.cpf && (
                          <div className="text-[10px] text-slate-500 font-mono">{it.cpf}</div>
                        )}
                      </td>

                      {/* Cargo */}
                      <td className="py-1.5 px-1 text-slate-700 truncate max-w-[120px]">
                        {it.cargo_nome || '—'}
                      </td>

                      {/* Loja de Registro */}
                      <td className="py-1.5 px-1 text-slate-600 truncate max-w-[110px]">
                        {it.loja_registro_nome || '—'}
                      </td>

                      {/* Atestado/Faltas — célula-resumo clicável */}
                      <td className="py-1.5 px-1 text-center">
                        <PopoverAtestadoFaltas
                          disabled={estaFechado || modoTodas}
                          itens={obterItensAtestadoFaltas(it.colaborador_id)}
                          onChange={(novosItens) =>
                            handleAlterarItensAtestadoFaltas(it.colaborador_id, novosItens)
                          }
                        />
                      </td>

                      {/* Horas Extras 60% (minutos no storage, exibição e digitação em HH:mm) */}
                      <td className="py-1.5 px-1 text-center">
                        <Input
                          type="text"
                          disabled={estaFechado || modoTodas}
                          value={valorHe(
                            it.colaborador_id,
                            'horas_extras_60_minutos',
                            it.horas_extras_60_minutos,
                          )}
                          onChange={(e) =>
                            handleAlterarHe(
                              it.colaborador_id,
                              'horas_extras_60_minutos',
                              e.target.value,
                            )
                          }
                          onBlur={() => setEdicaoHe(null)}
                          className="h-6 w-[68px] text-[11px] font-mono text-center p-1 mx-auto"
                        />
                      </td>

                      {/* Horas Extras 100% (minutos no storage, exibição e digitação em HH:mm) */}
                      <td className="py-1.5 px-1 text-center">
                        <Input
                          type="text"
                          disabled={estaFechado || modoTodas}
                          value={valorHe(
                            it.colaborador_id,
                            'horas_extras_100_minutos',
                            it.horas_extras_100_minutos,
                          )}
                          onChange={(e) =>
                            handleAlterarHe(
                              it.colaborador_id,
                              'horas_extras_100_minutos',
                              e.target.value,
                            )
                          }
                          onBlur={() => setEdicaoHe(null)}
                          className="h-6 w-[68px] text-[11px] font-mono text-center p-1 mx-auto text-indigo-700 font-semibold"
                        />
                      </td>

                      {/* Período de Férias */}
                      <td className="py-1.5 px-1 text-center">
                        <div className="flex items-center gap-1 justify-center">
                          <Input
                            type="date"
                            disabled={estaFechado || modoTodas}
                            value={it.ferias_inicio || ''}
                            onChange={(e) =>
                              handleAlterarItem(it.colaborador_id, 'ferias_inicio', e.target.value)
                            }
                            className="h-6 w-[76px] text-[10px] p-0.5"
                          />
                          <span className="text-slate-400 text-[10px]">-</span>
                          <Input
                            type="date"
                            disabled={estaFechado || modoTodas}
                            value={it.ferias_fim || ''}
                            onChange={(e) =>
                              handleAlterarItem(it.colaborador_id, 'ferias_fim', e.target.value)
                            }
                            className="h-6 w-[76px] text-[10px] p-0.5"
                          />
                        </div>
                      </td>

                      {/* Nº de Feriados no Mês */}
                      <td className="py-1.5 px-1 text-center">
                        <Input
                          type="number"
                          min={0}
                          disabled={estaFechado || modoTodas}
                          value={it.feriados_no_mes ?? 0}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'feriados_no_mes',
                              parseInt(e.target.value, 10) || 0,
                            )
                          }
                          className="h-6 w-[52px] text-[11px] font-mono text-center p-1 mx-auto"
                        />
                      </td>

                      {/* VR */}
                      <td className="py-1.5 px-1 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          disabled={estaFechado || modoTodas}
                          value={it.vr_valor ?? ''}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'vr_valor',
                              e.target.value === '' ? '' : parseFloat(e.target.value),
                            )
                          }
                          className="h-6 w-[78px] text-[11px] font-mono text-right p-1 ml-auto"
                        />
                      </td>

                      {/* Aux. Combustível */}
                      <td className="py-1.5 px-1 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          disabled={estaFechado || modoTodas}
                          value={it.auxilio_combustivel_valor ?? ''}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'auxilio_combustivel_valor',
                              e.target.value === '' ? '' : parseFloat(e.target.value),
                            )
                          }
                          className="h-6 w-[78px] text-[11px] font-mono text-right p-1 ml-auto"
                        />
                      </td>

                      {/* VT Valor */}
                      <td className="py-1.5 px-1 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          disabled={estaFechado || modoTodas}
                          value={it.vt_valor ?? ''}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'vt_valor',
                              e.target.value === '' ? '' : parseFloat(e.target.value),
                            )
                          }
                          className="h-6 w-[78px] text-[11px] font-mono text-right p-1 ml-auto"
                        />
                      </td>

                      {/* % Desconto VT */}
                      <td className="py-1.5 px-1 text-center">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="1"
                          disabled={estaFechado || modoTodas}
                          value={it.vt_percentual_desconto ?? 6}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'vt_percentual_desconto',
                              parseFloat(e.target.value) || 0,
                            )
                          }
                          className="h-6 w-[52px] text-[11px] font-mono text-center p-1 mx-auto"
                        />
                      </td>

                      {/* VT Líquido */}
                      <td className="py-1.5 px-1 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          disabled={estaFechado || modoTodas}
                          value={it.vt_liquido ?? ''}
                          onChange={(e) =>
                            handleAlterarItem(
                              it.colaborador_id,
                              'vt_liquido',
                              e.target.value === '' ? '' : parseFloat(e.target.value),
                            )
                          }
                          className="h-6 w-[78px] text-[11px] font-mono text-right p-1 ml-auto font-bold text-slate-800"
                        />
                      </td>

                      {/* Observações */}
                      <td className="py-1.5 px-2">
                        <Input
                          type="text"
                          disabled={estaFechado || modoTodas}
                          placeholder="Anotações..."
                          value={it.observacoes || ''}
                          onChange={(e) =>
                            handleAlterarItem(it.colaborador_id, 'observacoes', e.target.value)
                          }
                          className="h-6 text-[11px] p-1 w-full"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Diálogo de Confirmação de Fechamento */}
      <Dialog open={modalFecharAberto} onOpenChange={setModalFecharAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-indigo-700" />
              <span>Fechar Resumo Contábil da Competência</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Ao fechar a competência, os dados serão congelados e a edição será bloqueada. Um
              evento oficial de auditoria será registrado com seu usuário.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2 text-xs text-slate-700 bg-slate-50 p-3 rounded border border-slate-200">
            <div>
              Loja:{' '}
              <strong className="text-slate-900">
                {lojaAtual?.codigo} - {lojaAtual?.nome}
              </strong>
            </div>
            <div>
              Competência:{' '}
              <strong className="text-slate-900">
                {MESES.find((m) => m.valor === mes)?.nome}/{ano}
              </strong>
            </div>
            <div>
              Total de colaboradores apurados:{' '}
              <strong className="text-slate-900">{itens.length}</strong>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalFecharAberto(false)}
              className="h-8 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={fechando}
              onClick={handleConfirmarFechamento}
              className="h-8 text-xs bg-indigo-700 hover:bg-indigo-800 text-white"
            >
              {fechando ? 'Fechando...' : 'Confirmar e Fechar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de Reabertura */}
      <Dialog open={modalReabrirAberto} onOpenChange={setModalReabrirAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Unlock className="w-5 h-5 text-amber-600" />
              <span>Reabrir Edição da Competência</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              A reabertura destrava os campos para correções. Forneça uma justificativa obrigatória
              que será registrada na auditoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2 text-xs">
            <Label className="text-xs font-semibold text-slate-700">
              Justificativa da Reabertura:
            </Label>
            <textarea
              rows={3}
              required
              value={justificativaReabertura}
              onChange={(e) => setJustificativaReabertura(e.target.value)}
              placeholder="Ex.: Ajuste de atestado entregue com atraso ou correção de horas extras..."
              className="w-full text-xs border border-slate-300 rounded p-2 focus:outline-none focus:ring-1 focus:ring-slate-400"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalReabrirAberto(false)}
              className="h-8 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!justificativaReabertura.trim()}
              onClick={handleConfirmarReabertura}
              className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white"
            >
              Confirmar Reabertura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de Histórico por Competência com Re-download */}
      <Dialog open={modalHistoricoAberto} onOpenChange={setModalHistoricoAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-700" />
              <span>Histórico de Resumos Contábeis</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Competências salvas e fechadas para consulta e re-download da planilha.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            {carregandoHistorico ? (
              <div className="p-8 text-center text-xs text-slate-500">Carregando histórico...</div>
            ) : historico.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum histórico de resumo contábil encontrado para esta loja.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[350px] overflow-y-auto">
                {historico.map((h) => {
                  const nomeMes =
                    MESES.find((m) => m.valor === h.competencia_mes)?.nome || h.competencia_mes
                  return (
                    <div
                      key={h.id}
                      className="py-2.5 flex items-center justify-between text-xs gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-800">
                          {nomeMes}/{h.competencia_ano} • Status: {h.status}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {h.fechado_em
                            ? `Fechado em ${new Date(h.fechado_em).toLocaleString('pt-BR')} por ${h.expand?.fechado_por_id?.name || 'Administrador'}`
                            : `Criado em ${new Date(h.created || '').toLocaleDateString('pt-BR')}`}
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const itensHist = h.itens || []
                          exportarResumoCsv(
                            h,
                            itensHist,
                            h.expand?.loja_id
                              ? `${h.expand.loja_id.codigo}_${h.expand.loja_id.nome}`
                              : 'Loja',
                          )
                          toast({
                            title: 'Download',
                            description: 'Download da planilha da competência iniciado!',
                          })
                        }}
                        className="h-7 text-xs flex items-center gap-1 border-slate-300"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Baixar Planilha</span>
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalHistoricoAberto(false)}
              className="h-8 text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default ResumoContabilidade
