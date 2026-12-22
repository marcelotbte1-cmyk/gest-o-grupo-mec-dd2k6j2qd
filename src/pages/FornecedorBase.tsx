/**
 * Fornecedor (dinheiro, L06 e L11) — livro de controle por loja no formato
 * Caixinha: quatro cartões (Saldo Inicial, Entradas, Saídas, Saldo Final) e
 * grade com saldo recalculado linha a linha (calcularLivroCaixaLoja). O saldo
 * inicial do mês é o acumulado dos meses anteriores da MESMA loja (livro sem
 * fim, sem campo persistido). Lançamentos mensais por fornecedor, coleção
 * fornecedor_valores, nascem 'pago'; auditoria e fechamento pelo Financeiro.
 * Fechamento: fecharCompetenciaComCmv — lança no CMV da loja e trava o mês.
 * Banco único L06+L11: a base de fornecedores é compartilhada entre as lojas.
 * Texto linear, sem badges.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, FileText, Pencil, Plus, ShieldCheck, Store, Trash2 } from 'lucide-react'
import { exportarPlanilhaCaixa, parteLojaNoArquivo } from '@/lib/exportacaoCaixa'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import CabecalhoOrdenavel, {
  alternarOrdenacao,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import ModalFornecedoresBase from '@/components/pixFornecedor/ModalFornecedoresBase'
import {
  CartoesResumoLivro,
  AvisoLivroFornecedores,
} from '@/components/pixFornecedor/CartoesResumoLivro'
import {
  calcularLivroCaixaLoja,
  type LivroCaixaLoja,
  type LinhaLivroCaixa,
} from '@/services/fornecedorBase'
import {
  listarValoresConsolidados,
  listarFornecedoresBase,
  salvarValorConsolidado,
  excluirValorConsolidado,
  auditarValorConsolidado,
  desauditarValorConsolidado,
  fecharCompetenciaComCmv,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  formatarValorBR,
  formatarDataBR,
  normalizarValor,
  type RegistroValorCompleto,
  type RegistroFornecedorBase,
  situacaoPagamentoValor,
} from '@/services/fornecedorBase'

interface Props {
  lojaId: string
}

// Colunas ordenáveis do cabeçalho da grade (mesmas da Caixinha).
type ColunaOrdemFornecedor =
  | 'mesRef'
  | 'data'
  | 'fornecedor'
  | 'entrada'
  | 'saida'
  | 'recibo'
  | 'saldo'

/** MÊS REF curto da grade: '2026-12' → '12/26' (formato do livro da Caixinha). */
function mesRefCurto(mes: string): string {
  const [ano, m] = String(mes || '').split('-')
  return m && ano ? `${m}/${ano.slice(2)}` : String(mes || '—')
}

export default function FornecedorBase({ lojaId }: Props) {
  const { toast } = useToast()
  const { user, perfil, isAdmin, lojaAtiva, lojasAutorizadas } = useAuth()
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const podeAuditar = isFinanceiro

  // Seletor interno de loja para quem acessa mais de uma loja (Financeiro/Admin):
  // lista, lançamento, auditoria e fechamento passam a respeitar a loja escolhida.
  // Começa na loja ativa do seletor global; a escolha local nunca é revertida.
  const lojasComModulo = useMemo(
    () =>
      lojasAutorizadas.filter(
        (l) => l.modulo_fornecedor === true || l.id === lojaAtiva?.id || l.id === lojaId,
      ),
    [lojasAutorizadas, lojaAtiva?.id, lojaId],
  )
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState('')
  const ultimaLojaGlobalRef = useRef(lojaAtiva?.id || '')
  useEffect(() => {
    if (!lojasComModulo.length) return
    if ((lojaAtiva?.id || '') !== ultimaLojaGlobalRef.current) {
      // O seletor global mudou: acompanha (o usuário escolheu outra loja lá).
      ultimaLojaGlobalRef.current = lojaAtiva?.id || ''
      setLojaSelecionadaId(lojaAtiva?.id || '')
      return
    }
    // Primeira carga ou loja global sem módulo: fixa na ativa se ainda não há escolha.
    setLojaSelecionadaId((atual) =>
      atual && lojasComModulo.some((l) => l.id === atual)
        ? atual
        : lojaAtiva?.id && lojasComModulo.some((l) => l.id === lojaAtiva.id)
          ? lojaAtiva.id
          : lojasComModulo[0].id,
    )
  }, [lojaAtiva?.id, lojasComModulo])
  const lojaEfetivaId = lojaSelecionadaId || lojaId || lojaAtiva?.id || ''
  const lojaEfetiva = lojasComModulo.find((l) => l.id === lojaEfetivaId) || null
  const mostrarSeletorLoja = isFinanceiro && lojasComModulo.length > 1

  const [competencia, setCompetencia] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
  )
  const [valores, setValores] = useState<RegistroValorCompleto[]>([])
  const [fornecedores, setFornecedores] = useState<RegistroFornecedorBase[]>([])
  const [livro, setLivro] = useState<LivroCaixaLoja | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [modalBaseAberto, setModalBaseAberto] = useState(false)
  const [dialogValor, setDialogValor] = useState(false)
  const [editandoValor, setEditandoValor] = useState<RegistroValorCompleto | null>(null)
  const [formValor, setFormValor] = useState({
    data: new Date().toISOString().slice(0, 10),
    tipo: 'saida' as 'entrada' | 'saida',
    fornecedor_nome: '',
    valor: '',
    observacao: '',
    numero_recibo: '',
  })
  const [salvandoValor, setSalvandoValor] = useState(false)
  const [processandoAuditoria, setProcessandoAuditoria] = useState<string | null>(null)
  const [filtroFornecedor, setFiltroFornecedor] = useState('todos')
  const [mesesFechados, setMesesFechados] = useState<Set<string>>(new Set())
  const [processandoFechamento, setProcessandoFechamento] = useState(false)
  const [dialogFechamento, setDialogFechamento] = useState(false)
  const [mesFechamento, setMesFechamento] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
  )

  // Ordenação pelo cabeçalho, no formato do componente da Caixinha.
  const [ordem, setOrdem] = useState<EstadoOrdenacao<ColunaOrdemFornecedor> | null>(null)

  const alternarOrdem = (col: ColunaOrdemFornecedor) =>
    setOrdem((atual) =>
      atual?.campo === col
        ? atual.direcao === 'asc'
          ? { campo: col, direcao: 'desc' }
          : null
        : { campo: col, direcao: 'asc' },
    )

  /** Cabeçalho clicável: componente da Caixinha (seta discreta, asc/desc). */
  const cabecalhoOrdenavel = (
    col: ColunaOrdemFornecedor,
    label: string,
    alinharDireita = false,
  ) => (
    <CabecalhoOrdenavel
      campo={col}
      label={label}
      ordenacao={ordem}
      onOrdenar={alternarOrdem}
      alinhamento={alinharDireita ? 'right' : 'left'}
    />
  )

  const carregar = useCallback(async () => {
    if (!lojaEfetivaId) return
    setCarregando(true)
    const [vals, forns, fechadas, livroLoja] = await Promise.all([
      listarValoresConsolidados(lojaEfetivaId, {
        mes: competencia,
        fornecedor: filtroFornecedor && filtroFornecedor !== 'todos' ? filtroFornecedor : undefined,
      }),
      listarFornecedoresBase(lojaEfetivaId),
      listarCompetenciasFechadas(lojaEfetivaId, 'fornecedores'),
      calcularLivroCaixaLoja(lojaEfetivaId, competencia),
    ])
    setValores(vals)
    setFornecedores(forns)
    setMesesFechados(new Set(fechadas.map((c) => c.mes)))
    setLivro(livroLoja)
    setCarregando(false)
  }, [lojaEfetivaId, competencia, filtroFornecedor])

  useEffect(() => {
    carregar()
  }, [carregar])

  const valoresCompetencia = useMemo(
    () => valores.filter((v) => v.mes === competencia),
    [valores, competencia],
  )

  // Saldo recalculado linha a linha na MESMA ordem usada na exibição: a grade
  // ordena por DATA (asc por padrão, desempate estável created asc — igual ao
  // sort 'data,created' da Caixinha) e o saldo acompanha exatamente essa ordem,
  // então dois lançamentos na mesma data nunca trocam de saldo entre si.
  // Com filtro de fornecedor, o saldo continua partindo do saldo inicial do
  // livro (os cartões refletem o livro completo).
  const linhasComSaldo = useMemo(() => {
    if (!valoresCompetencia.length) return []
    const campo = ordem?.campo && ordem.campo !== 'saldo' ? ordem.campo : null
    const direcao = ordem?.direcao === 'desc' ? 'desc' : 'asc'
    const fator = direcao === 'asc' ? 1 : -1
    const dataChave = (v: RegistroValorCompleto) => String(v.data || `${v.mes}-01`).slice(0, 10)
    const ordenadas = [...valoresCompetencia].sort((a, b) => {
      if (campo) {
        let cmp = 0
        switch (campo) {
          case 'data':
            cmp = dataChave(a).localeCompare(dataChave(b))
            break
          case 'fornecedor':
            cmp = a.fornecedor.localeCompare(b.fornecedor, 'pt-BR')
            break
          case 'entrada':
            cmp =
              (a.tipo === 'entrada' ? Number(a.valor) || 0 : 0) -
              (b.tipo === 'entrada' ? Number(b.valor) || 0 : 0)
            break
          case 'saida':
            cmp =
              (a.tipo === 'entrada' ? 0 : Number(a.valor) || 0) -
              (b.tipo === 'entrada' ? 0 : Number(b.valor) || 0)
            break
          case 'recibo':
            cmp = String(a.numero_recibo_debito || '').localeCompare(
              String(b.numero_recibo_debito || ''),
              'pt-BR',
              { numeric: true },
            )
            break
          default:
            cmp = 0
        }
        if (cmp !== 0) return cmp * fator
      }
      // Desempate estável idêntico entre cálculo e grade: DATA asc, created asc
      const cmpData = dataChave(a).localeCompare(dataChave(b))
      if (cmpData !== 0) return cmpData
      return (
        String(a.created || '').localeCompare(String(b.created || '')) ||
        String(a.id || '').localeCompare(String(b.id || ''))
      )
    })
    let corrente = livro?.saldoInicial ?? 0
    const montadas = ordenadas.map((v) => {
      corrente =
        Math.round((corrente + (v.tipo === 'entrada' ? 1 : -1) * (Number(v.valor) || 0)) * 100) /
        100
      return { registro: v, saldo: corrente }
    })
    if (ordem?.campo === 'saldo') {
      return montadas.sort((a, b) => fator * (a.saldo - b.saldo))
    }
    return montadas
  }, [valoresCompetencia, livro, ordem])

  const abrirNovoValor = () => {
    setEditandoValor(null)
    setFormValor({
      data: new Date().toISOString().slice(0, 10),
      tipo: 'saida',
      fornecedor_nome: '',
      valor: '',
      observacao: '',
      numero_recibo: '',
    })
    setDialogValor(true)
  }

  const abrirEdicaoValor = (v: RegistroValorCompleto) => {
    if (mesesFechados.has(v.mes) && !isFinanceiro) {
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${v.mes.split('-')[1]}/${v.mes.split('-')[0]} desta loja não podem mais ser editados. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    setEditandoValor(v)
    setFormValor({
      data: v.data ? String(v.data).slice(0, 10) : `${v.mes}-01`,
      tipo: (v.tipo as 'entrada' | 'saida') || 'saida',
      fornecedor_nome: v.fornecedor,
      valor: String(v.valor ?? ''),
      observacao: v.observacao || '',
      numero_recibo: v.numero_recibo_debito || '',
    })
    setDialogValor(true)
  }

  const salvarValor = async () => {
    // Competência = mês da data do lançamento (0277)
    const mesDaData = /^\d{4}-\d{2}/.test(formValor.data) ? formValor.data.slice(0, 7) : ''
    if (!mesDaData || !formValor.fornecedor_nome.trim()) {
      toast({ title: 'Informe data e fornecedor', variant: 'destructive' })
      return
    }
    if (mesesFechados.has(mesDaData) && !isFinanceiro) {
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mesDaData.split('-')[1]}/${mesDaData.split('-')[0]} desta loja não podem mais ser criados. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    // parse central (normalizarValor) — não corromper valores com ponto decimal
    const valor = normalizarValor(formValor.valor)
    setSalvandoValor(true)
    try {
      await salvarValorConsolidado(lojaEfetivaId, editandoValor ? editandoValor.id : null, {
        mes: mesDaData,
        fornecedor: capitalizarTitulo(formValor.fornecedor_nome.trim()),
        categoria: '',
        valor,
        quantidade: 1,
        observacao: formValor.observacao.trim(),
        tipo: formValor.tipo,
        data: formValor.data,
        numero_recibo_debito: formValor.numero_recibo.trim(),
      })
      toast({ title: 'Lançamento salvo (nasce pago)' })
      setDialogValor(false)
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setSalvandoValor(false)
    }
  }

  const excluirValor = async (v: RegistroValorCompleto) => {
    if (mesesFechados.has(v.mes) && !isFinanceiro) {
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${v.mes.split('-')[1]}/${v.mes.split('-')[0]} desta loja não podem mais ser excluídos. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    try {
      await excluirValorConsolidado(v.id)
      toast({ title: 'Lançamento excluído' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao excluir',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const alternarAuditoria = async (v: RegistroValorCompleto) => {
    if (!podeAuditar) {
      toast({ title: 'Somente Financeiro/Admin pode auditar', variant: 'destructive' })
      return
    }
    // Auditoria direta, sem diálogo de destino — o CMV cai na loja do lançamento
    if (v.auditado) {
      setProcessandoAuditoria(v.id)
      try {
        await desauditarValorConsolidado(v.id)
        toast({ title: 'Auditoria removida' })
        carregar()
      } catch (e: any) {
        toast({
          title: 'Falha na auditoria',
          description: String(e?.message ?? e),
          variant: 'destructive',
        })
      } finally {
        setProcessandoAuditoria(null)
      }
      return
    }
    setProcessandoAuditoria(v.id)
    try {
      await auditarValorConsolidado(v.id, user?.id, false, null)
      toast({ title: 'Lançamento auditado' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha na auditoria',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setProcessandoAuditoria(null)
    }
  }

  const fecharCompetenciaAgora = async () => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode fechar a competência', variant: 'destructive' })
      return
    }
    if (!mesFechamento) {
      toast({ title: 'Informe o mês a fechar', variant: 'destructive' })
      return
    }
    setProcessandoFechamento(true)
    try {
      const resultado = await fecharCompetenciaComCmv(lojaEfetivaId, mesFechamento, user?.id)
      setMesesFechados((prev) => new Set(prev).add(mesFechamento))
      setDialogFechamento(false)
      toast({
        title: 'Competência fechada',
        description: `Mês ${mesFechamento.split('-')[1]}/${mesFechamento.split('-')[0]}: ${resultado.auditados} lançamento(s) lançado(s) no CMV da loja${
          resultado.falhas ? `, ${resultado.falhas} com falha` : ''
        }. A loja não pode mais criar, editar ou excluir lançamentos.`,
      })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao fechar competência',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setProcessandoFechamento(false)
    }
  }

  // Exportação XLSX — exatamente as linhas listadas na grade (mesmos filtros de
  // competência + fornecedor + loja), 1 lançamento por linha, totais no rodapé
  // batendo com os cartões Saldo Inicial/Entradas/Saídas/Saldo Final.
  const handleExportarPlanilha = () => {
    const linhas = linhasComSaldo.map(({ registro: v, saldo }) => ({
      data: v.data ? formatarDataBR(String(v.data).slice(0, 10)) : v.mes,
      descricao: v.observacao ? `${v.fornecedor} — ${v.observacao}` : v.fornecedor,
      entrada: v.tipo === 'entrada' ? Number(v.valor) || 0 : null,
      saida: v.tipo === 'entrada' ? null : Number(v.valor) || 0,
      saldo,
      pagamentoAuditoria: (() => {
        const sit = situacaoPagamentoValor(v)
        const pagamento = sit.pago
          ? `Pago em ${sit.pagoEm ? formatarDataBR(sit.pagoEm) : '—'}`
          : 'A pagar'
        return `${pagamento} · ${v.auditado ? 'Auditada' : 'Auditoria pendente'}`
      })(),
      extras: {
        Tipo: v.tipo === 'entrada' ? 'Entrada' : 'Saída',
        Comprovante: 'Sem anexo',
      },
    }))
    const entradas =
      Math.round(
        linhasComSaldo.reduce(
          (s, l) => s + (l.registro.tipo === 'entrada' ? Number(l.registro.valor) || 0 : 0),
          0,
        ) * 100,
      ) / 100
    const saidas =
      Math.round(
        linhasComSaldo.reduce(
          (s, l) => s + (l.registro.tipo === 'entrada' ? 0 : Number(l.registro.valor) || 0),
          0,
        ) * 100,
      ) / 100
    const saldoInicial = Math.round((livro?.saldoInicial ?? 0) * 100) / 100
    exportarPlanilhaCaixa({
      tela: 'fornecedor',
      nomeLoja: parteLojaNoArquivo(lojaEfetiva?.codigo),
      competencia,
      cabecalhos: [
        'Data',
        'Descrição/Fornecedor',
        'Entrada',
        'Saída',
        'Saldo',
        'Pagamento/Auditoria',
        'Tipo',
        'Comprovante',
      ],
      linhas,
      totais: {
        entradas,
        saidas,
        saldo: Math.round((saldoInicial + entradas - saidas) * 100) / 100,
      },
    })
  }

  const reabrirCompetenciaAgora = async (mes: string) => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode reabrir', variant: 'destructive' })
      return
    }
    try {
      await reabrirCompetencia(lojaEfetivaId, 'fornecedores', mes)
      setMesesFechados((prev) => {
        const novo = new Set(prev)
        novo.delete(mes)
        return novo
      })
      toast({
        title: 'Competência reaberta',
        description: `Mês ${mes.split('-')[1]}/${mes.split('-')[0]} voltou a permitir lançamentos.`,
      })
    } catch (e: any) {
      toast({
        title: 'Falha ao reabrir',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-5 max-w-full mx-auto pb-20 px-2 sm:px-4">
      {/* Header Linear sem badges (formato Caixinha) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-amber-600" />
            Livro de Fornecedor — Débito e Crédito por Loja
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            MÊS REF • DATA • DESCRIÇÃO • ENTRADA • SAÍDA • Nº RECIBO DÉBITO • SALDO (recalculado
            linha a linha na ordem exibida)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Loja (igual ao da Caixinha) */}
          {mostrarSeletorLoja && (
            <select
              value={lojaEfetivaId}
              aria-label="Selecionar Loja"
              onChange={(e) => setLojaSelecionadaId(e.target.value)}
              className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-800"
            >
              {lojasComModulo.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          )}

          {isFinanceiro && (
            <Select onValueChange={(mes) => reabrirCompetenciaAgora(mes)}>
              <SelectTrigger className="h-8 w-56 text-xs" aria-label="Reabrir competência">
                <SelectValue placeholder="Reabrir competência" />
              </SelectTrigger>
              <SelectContent>
                {Array.from(mesesFechados)
                  .sort()
                  .map((mes) => (
                    <SelectItem key={mes} value={mes}>
                      Reabrir {mes.split('-')[1]}/{mes.split('-')[0]}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}

          <Button
            variant="outline"
            onClick={handleExportarPlanilha}
            size="sm"
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
            Exportar planilha
          </Button>

          {isFinanceiro && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialogFechamento(true)}
              className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
              Fechar Competência
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setModalBaseAberto(true)}
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
          >
            <Store className="w-3.5 h-3.5 mr-1.5" />
            Base de Fornecedores
          </Button>

          <Button
            onClick={abrirNovoValor}
            size="sm"
            className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Novo Lançamento
          </Button>
        </div>
      </div>

      {/* Cartões de resumo (formato Caixinha) */}
      {livro && <CartoesResumoLivro livro={livro} />}

      <AvisoLivroFornecedores />

      {/* Filtros (formato Caixinha: cartão linear com selects compactos) */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Competência
          </span>
          <Input
            type="month"
            value={competencia}
            onChange={(e) => setCompetencia(e.target.value)}
            className="mt-1 h-8 text-xs font-mono"
            aria-label="Competência (mês)"
          />
          <span className="text-[10px] text-slate-500 font-normal">Mês do livro em exibição</span>
        </Card>
        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Fornecedores
          </span>
          <div className="text-xl font-bold font-mono text-slate-900">{fornecedores.length}</div>
          <span className="text-[10px] text-slate-500 font-normal">
            Banco único compartilhado L06 + L11
          </span>
        </Card>
        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Lançamentos
          </span>
          <div className="text-xl font-bold font-mono text-slate-800">
            {valoresCompetencia.length}
          </div>
          <span className="text-[10px] text-slate-500 font-normal">Na competência selecionada</span>
        </Card>
        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Filtrar Fornecedor
          </span>
          <select
            value={filtroFornecedor}
            onChange={(e) => setFiltroFornecedor(e.target.value)}
            aria-label="Filtrar por fornecedor"
            className="mt-1 h-6 w-full px-1 rounded border border-slate-200 bg-white font-mono text-[11px]"
          >
            <option value="todos">Todos ({valoresCompetencia.length})</option>
            {fornecedores.map((f) => (
              <option key={f.id} value={f.nome}>
                {f.nome}
              </option>
            ))}
          </select>
        </Card>
      </div>

      {/* Tabela Oficial de Fornecedor (formato Caixinha) */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-3 border-b border-slate-200 bg-slate-50/80 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-600" />
            Livro de Fornecedor — {lojaEfetiva?.codigo} ({linhasComSaldo.length}{' '}
            {linhasComSaldo.length === 1 ? 'linha' : 'linhas'})
          </CardTitle>
          {filtroFornecedor !== 'todos' && (
            <span className="text-xs text-slate-600 font-mono">
              Filtro ativo: <strong>{filtroFornecedor}</strong>
            </span>
          )}
        </CardHeader>

        <div className="overflow-x-auto max-h-[650px]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 uppercase tracking-wider text-[10px] sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <CabecalhoOrdenavel
                  campo="mesRef"
                  label="MÊS REF"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-24"
                />
                <CabecalhoOrdenavel
                  campo="data"
                  label="DATA"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-24"
                />
                <CabecalhoOrdenavel
                  campo="fornecedor"
                  label="DESCRIÇÃO"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  className="p-2.5 border-r border-slate-200"
                />
                <CabecalhoOrdenavel
                  campo="entrada"
                  label="ENTRADA"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-28"
                />
                <CabecalhoOrdenavel
                  campo="saida"
                  label="SAÍDA"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-28"
                />
                <CabecalhoOrdenavel
                  campo="recibo"
                  label="Nº RECIBO DÉBITO"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-32"
                />
                <CabecalhoOrdenavel
                  campo="saldo"
                  label="SALDO"
                  ordenacao={ordem}
                  onOrdenar={alternarOrdem}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-32 bg-slate-200/70 font-bold"
                />
                {podeAuditar && <th className="p-2.5 text-center w-20">AUDITORIA</th>}
                <th className="p-2.5 text-center w-16">AÇÕES</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {carregando ? (
                <tr>
                  <td
                    colSpan={8 + (podeAuditar ? 1 : 0)}
                    className="p-8 text-center text-slate-400"
                  >
                    Carregando livro de fornecedores...
                  </td>
                </tr>
              ) : linhasComSaldo.length === 0 ? (
                <tr>
                  <td
                    colSpan={8 + (podeAuditar ? 1 : 0)}
                    className="p-8 text-center text-slate-400"
                  >
                    Nenhum lançamento na competência. Use Novo Lançamento.
                  </td>
                </tr>
              ) : (
                linhasComSaldo.map(({ registro: v, saldo }) => {
                  const bloqueado = mesesFechados.has(v.mes) && !isFinanceiro
                  const entrada = v.tipo === 'entrada' ? Number(v.valor) || 0 : 0
                  const saida = v.tipo === 'entrada' ? 0 : Number(v.valor) || 0
                  return (
                    <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                      {/* MÊS REF */}
                      <td className="p-2 border-r border-slate-200 text-center text-slate-700 font-sans">
                        {mesRefCurto(v.mes)}
                      </td>

                      {/* DATA */}
                      <td className="p-2 border-r border-slate-200 text-center text-slate-800 whitespace-nowrap">
                        {v.data ? formatarDataBR(String(v.data).slice(0, 10)) : v.mes}
                      </td>

                      {/* DESCRIÇÃO (fornecedor + observação) */}
                      <td className="p-2 border-r border-slate-200 text-slate-900 font-sans font-medium">
                        {v.fornecedor}
                        {v.observacao ? (
                          <span className="block text-[10px] font-normal text-slate-500 italic">
                            {v.observacao}
                          </span>
                        ) : null}
                      </td>

                      {/* ENTRADA */}
                      <td className="p-2 border-r border-slate-200 text-right text-emerald-700 font-bold">
                        {entrada ? formatarValorBR(entrada) : ''}
                      </td>

                      {/* SAÍDA */}
                      <td className="p-2 border-r border-slate-200 text-right text-rose-600 font-semibold">
                        {saida ? formatarValorBR(saida) : ''}
                      </td>

                      {/* Nº RECIBO DÉBITO */}
                      <td className="p-2 border-r border-slate-200 text-center text-slate-700">
                        {v.numero_recibo_debito || ''}
                      </td>

                      {/* SALDO CORRENTE RECALCULADO */}
                      <td
                        className={`p-2 border-r border-slate-200 text-right font-bold bg-slate-50/60 ${
                          saldo < 0 ? 'text-rose-600' : 'text-slate-900'
                        }`}
                      >
                        {formatarValorBR(saldo)}
                      </td>

                      {/* AUDITORIA */}
                      {podeAuditar && (
                        <td className="p-2 border-r border-slate-200 text-center">
                          {v.auditado ? (
                            <button
                              type="button"
                              onClick={() => alternarAuditoria(v)}
                              disabled={processandoAuditoria === v.id}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-800"
                              title={`Auditada em ${v.auditado_em ? formatarDataBR(v.auditado_em) : '—'} — clique para desauditar`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Auditado
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => alternarAuditoria(v)}
                              disabled={processandoAuditoria === v.id}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:text-blue-900"
                              title="Auditar e lançar no CMV"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Auditar
                            </button>
                          )}
                        </td>
                      )}

                      {/* AÇÕES */}
                      <td className="p-1.5 text-center">
                        <span className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Editar lançamento de ${v.fornecedor}`}
                            disabled={bloqueado}
                            onClick={() => abrirEdicaoValor(v)}
                            className="p-1 text-slate-400 hover:text-slate-700 transition-colors disabled:opacity-40"
                            title="Editar lançamento"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir lançamento de ${v.fornecedor}`}
                            disabled={bloqueado}
                            onClick={() => excluirValor(v)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors disabled:opacity-40"
                            title="Excluir lançamento"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={dialogValor} onOpenChange={setDialogValor}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoValor ? 'Editar Lançamento' : 'Novo Lançamento'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="valor-data">Data</Label>
              <Input
                id="valor-data"
                type="date"
                value={formValor.data}
                onChange={(e) => setFormValor({ ...formValor, data: e.target.value })}
              />
            </div>
            <div>
              <Label>Tipo de Movimento</Label>
              <div className="flex gap-2">
                {(['entrada', 'saida'] as const).map((t) => (
                  <Button
                    key={t}
                    type="button"
                    variant={formValor.tipo === t ? 'default' : 'outline'}
                    className="flex-1"
                    onClick={() => setFormValor({ ...formValor, tipo: t })}
                  >
                    {t === 'entrada' ? 'Entrada' : 'Saída (Pagamento)'}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="valor-fornecedor">Fornecedor</Label>
              <Select
                value={formValor.fornecedor_nome}
                onValueChange={(v) => setFormValor({ ...formValor, fornecedor_nome: v })}
              >
                <SelectTrigger id="valor-fornecedor">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {fornecedores.map((f) => (
                    <SelectItem key={f.id} value={f.nome}>
                      {f.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="valor-valor">Valor</Label>
              <Input
                id="valor-valor"
                inputMode="decimal"
                value={formValor.valor}
                onChange={(e) => setFormValor({ ...formValor, valor: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="valor-observacao">Observação (Opcional)</Label>
              <Input
                id="valor-observacao"
                type="text"
                placeholder="Ex: pagamento adiantado, ajuste de saldo..."
                value={formValor.observacao}
                onChange={(e) => setFormValor({ ...formValor, observacao: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="valor-recibo">Número do Recibo (débito)</Label>
              <Input
                id="valor-recibo"
                type="text"
                inputMode="numeric"
                placeholder="Ex: 101"
                value={formValor.numero_recibo}
                onChange={(e) => setFormValor({ ...formValor, numero_recibo: e.target.value })}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Lançamentos deste módulo nascem como pago (dinheiro).
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogValor(false)}>
                Cancelar
              </Button>
              <Button onClick={salvarValor} disabled={salvandoValor}>
                {salvandoValor ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogFechamento} onOpenChange={setDialogFechamento}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fechar Competência</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="fechamento-mes">Mês a fechar</Label>
              <Input
                id="fechamento-mes"
                type="month"
                value={mesFechamento}
                onChange={(e) => setMesFechamento(e.target.value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Os lançamentos de saída ainda não auditados entram no CMV da loja (despesa do mês na
              DRE) e a loja não poderá criar, editar nem excluir lançamentos deste mês até a
              reabertura.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogFechamento(false)}>
                Cancelar
              </Button>
              <Button onClick={fecharCompetenciaAgora} disabled={processandoFechamento}>
                {processandoFechamento ? 'Fechando...' : 'Fechar Competência'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {lojaEfetivaId && (
        <ModalFornecedoresBase
          lojaId={lojaEfetivaId}
          aberto={modalBaseAberto && !!lojaEfetivaId}
          onFechar={() => {
            setModalBaseAberto(false)
            carregar()
          }}
        />
      )}
    </div>
  )
}
