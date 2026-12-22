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
import { FileSpreadsheet, FileText, Pencil, ShieldCheck, Trash2 } from 'lucide-react'
import { exportarPlanilhaCaixa, parteLojaNoArquivo } from '@/lib/exportacaoCaixa'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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
import CabecalhoOrdenavel, { type EstadoOrdenacao } from '@/components/CabecalhoOrdenavel'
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

  // Saldo recalculado linha a linha: entra a partir do saldo inicial do mês e
  // acompanha cada lançamento (entrada soma, saída subtrai). Com filtro de
  // fornecedor, o saldo do livro de referência é usado para as linhas não
  // filtradas (o cartão continua refletindo o livro completo).
  const linhasComSaldo = useMemo(() => {
    const porId = new Map((livro?.linhas ?? []).map((l) => [l.id, l]))
    let corrente = livro?.saldoInicial ?? 0
    const montadas = valoresCompetencia.map((v) => {
      const doLivro = porId.get(v.id)
      if (!filtroFornecedor || filtroFornecedor === 'todos') {
        if (doLivro) corrente = doLivro.saldo
        return { registro: v, saldo: doLivro?.saldo ?? corrente }
      }
      corrente += (v.tipo === 'entrada' ? 1 : -1) * (Number(v.valor) || 0)
      return { registro: v, saldo: corrente }
    })
    if (!ordem) return montadas
    const fator = ordem.direcao === 'asc' ? 1 : -1
    const copia = [...montadas]
    copia.sort((a, b) => {
      const va = a.registro
      const vb = b.registro
      switch (ordem.campo) {
        case 'data':
          return (
            fator *
            String(va.data || va.mes || '').localeCompare(String(vb.data || vb.mes || ''), 'pt-BR')
          )
        case 'fornecedor':
          return fator * va.fornecedor.localeCompare(vb.fornecedor, 'pt-BR')
        case 'entrada':
          return (
            fator *
            ((va.tipo === 'entrada' ? Number(va.valor) || 0 : 0) -
              (vb.tipo === 'entrada' ? Number(vb.valor) || 0 : 0))
          )
        case 'saida':
          return (
            fator *
            ((va.tipo === 'entrada' ? 0 : Number(va.valor) || 0) -
              (vb.tipo === 'entrada' ? 0 : Number(vb.valor) || 0))
          )
        case 'saldo':
          return fator * (a.saldo - b.saldo)
        case 'recibo':
          return (
            fator *
            String(va.numero_recibo_debito || '').localeCompare(
              String(vb.numero_recibo_debito || ''),
              'pt-BR',
              { numeric: true },
            )
          )
        default:
          return 0
      }
    })
    return copia
  }, [valoresCompetencia, livro, filtroFornecedor, ordem])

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold uppercase">Fornecedor</h2>
          <p className="text-sm text-muted-foreground">
            Livro de fornecedores por loja — entradas somam, saídas subtraem, saldo recalculado
            linha a linha; auditoria e fechamento de competência pelo Financeiro.
          </p>
          {mostrarSeletorLoja && (
            <div className="mt-2 flex items-center gap-2">
              <Label htmlFor="fornecedor-loja" className="text-xs uppercase text-muted-foreground">
                Loja
              </Label>
              <Select value={lojaEfetivaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger id="fornecedor-loja" className="w-44" aria-label="Selecionar loja">
                  <SelectValue placeholder="Loja" />
                </SelectTrigger>
                <SelectContent>
                  {lojasComModulo.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.nome || l.codigo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExportarPlanilha}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4" aria-hidden="true" /> Exportar planilha
          </Button>
          {isFinanceiro && (
            <>
              <Button variant="outline" onClick={() => setDialogFechamento(true)}>
                Fechar Competência
              </Button>
              {mesesFechados.size > 0 && (
                <Select onValueChange={(mes) => reabrirCompetenciaAgora(mes)}>
                  <SelectTrigger className="w-56" aria-label="Reabrir competência">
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
            </>
          )}
          <Button variant="outline" onClick={() => setModalBaseAberto(true)}>
            Base de Fornecedores
          </Button>
          <Button onClick={abrirNovoValor}>Novo Lançamento</Button>
        </div>
      </div>

      {livro && <CartoesResumoLivro livro={livro} />}

      <AvisoLivroFornecedores />

      <Card className="p-4">
        <div className="flex flex-wrap gap-6">
          <div>
            <p className="text-xs uppercase text-muted-foreground">Competência</p>
            <Input
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              className="w-44"
              aria-label="Competência (mês)"
            />
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Fornecedor</p>
            <Select value={filtroFornecedor} onValueChange={setFiltroFornecedor}>
              <SelectTrigger className="w-56" aria-label="Filtrar por fornecedor">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {fornecedores.map((f) => (
                  <SelectItem key={f.id} value={f.nome}>
                    {f.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Fornecedores</p>
            <p className="text-xl font-semibold">{fornecedores.length}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Lançamentos</p>
            <p className="text-xl font-semibold">{valoresCompetencia.length}</p>
          </div>
        </div>
      </Card>

      <div className="overflow-hidden rounded-md border">
        <div className="flex items-center gap-2 bg-slate-800 px-4 py-2.5 text-white">
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span className="text-sm font-semibold uppercase tracking-wide">
            Livro de Fornecedor — {competencia.split('-')[1]}/{competencia.split('-')[0].slice(2)} (
            {linhasComSaldo.length} {linhasComSaldo.length === 1 ? 'linha' : 'linhas'})
          </span>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              {cabecalhoOrdenavel('mesRef', 'Mês Ref')}
              {cabecalhoOrdenavel('data', 'Data')}
              {cabecalhoOrdenavel('fornecedor', 'Descrição')}
              {cabecalhoOrdenavel('entrada', 'Entrada/Crédito', true)}
              {cabecalhoOrdenavel('saida', 'Saída/Débito', true)}
              {cabecalhoOrdenavel('recibo', 'Nº Recibo Débito')}
              {cabecalhoOrdenavel('saldo', 'Saldo', true)}
              <TableHead className="text-center">Auditoria</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregando ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Carregando...
                </TableCell>
              </TableRow>
            ) : linhasComSaldo.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Nenhum lançamento na competência. Use Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              linhasComSaldo.map(({ registro: v, saldo }) => {
                const bloqueado = mesesFechados.has(v.mes) && !isFinanceiro
                const entrada = v.tipo === 'entrada' ? Number(v.valor) || 0 : 0
                const saida = v.tipo === 'entrada' ? 0 : Number(v.valor) || 0
                return (
                  <TableRow key={v.id}>
                    <TableCell className="text-center">{mesRefCurto(v.mes)}</TableCell>
                    <TableCell>
                      {v.data ? formatarDataBR(String(v.data).slice(0, 10)) : v.mes}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{v.fornecedor}</span>
                      {v.observacao ? (
                        <span className="block text-xs text-muted-foreground italic">
                          {v.observacao}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right text-emerald-700">
                      {entrada ? formatarValorBR(entrada) : ''}
                    </TableCell>
                    <TableCell className="text-right text-rose-600">
                      {saida ? formatarValorBR(saida) : ''}
                    </TableCell>
                    <TableCell className="text-center text-slate-500">
                      {v.numero_recibo_debito || ''}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold ${
                        saldo < 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {saldo < 0 ? `-${formatarValorBR(Math.abs(saldo))}` : formatarValorBR(saldo)}
                    </TableCell>
                    <TableCell className="text-center">
                      {podeAuditar ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-auto gap-1 px-2 py-1 text-blue-600 hover:text-blue-700"
                          disabled={processandoAuditoria === v.id}
                          onClick={() => alternarAuditoria(v)}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {v.auditado ? 'Desauditar' : 'Auditar'}
                        </Button>
                      ) : v.auditado ? (
                        `Auditada em ${v.auditado_em ? formatarDataBR(v.auditado_em) : '—'}`
                      ) : (
                        'Pendente'
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar lançamento de ${v.fornecedor}`}
                        disabled={bloqueado}
                        onClick={() => abrirEdicaoValor(v)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Excluir lançamento de ${v.fornecedor}`}
                        disabled={bloqueado}
                        onClick={() => excluirValor(v)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" aria-hidden="true" />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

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
