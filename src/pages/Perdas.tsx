import { useState, useRef, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  MOTIVOS_PERDAS,
  contarLinhasEstoquePorAba,
  excluirRegistroPerda,
  exportarRelatorioPerdasXlsx,
  fecharMesPerdas,
  importarCatalogoEstoque,
  listarProdutosCatalogo,
  listarRegistrosPerdas,
  normalizarCodigoLojaPerdas,
  processarPlanilhaEstoqueXlsx,
  reabrirMesPerdas,
  salvarRegistroPerda,
  type LinhaEstoqueImport,
  type LojaPerdasCodigo,
  type ProdutoCatalogoPerdas,
  type RegistroPerda,
} from '@/services/perdas'
import pb from '@/lib/pocketbase/client'
import { formatarMoeda } from '@/lib/formatters'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import ModalCatalogoProdutos from '@/components/perdas/ModalCatalogoProdutos'

interface LojaSimples {
  id: string
  codigo?: string
  nome?: string
}

interface SugestaoProduto {
  id: string
  codigo: string
  descricao: string
  preco_custo: number
  preco_venda: number
}

const lojasPerdas = ['L06', 'L11']

function dataHojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function competenciaAtual(): string {
  return dataHojeIso().slice(0, 7)
}

export default function Perdas() {
  const { user, isAdmin, can } = useAuth()
  const podeGerenciar = isAdmin || can('perdas', 'criar')

  const [lojaCodigo, setLojaCodigo] = useState<LojaPerdasCodigo>('L06')
  const [mapaLojaId, setMapaLojaId] = useState<Record<string, string>>({})
  const [carregandoLojas, setCarregandoLojas] = useState(false)

  const [arquivo, setArquivo] = useState<File | null>(null)
  const [importando, setImportando] = useState(false)

  const [catalogo, setCatalogo] = useState<ProdutoCatalogoPerdas[]>([])
  const [registros, setRegistros] = useState<RegistroPerda[]>([])
  const [carregando, setCarregando] = useState(false)

  const [filtroDe, setFiltroDe] = useState('')
  const [filtroAte, setFiltroAte] = useState('')
  const [filtroMotivo, setFiltroMotivo] = useState('')

  const [data, setData] = useState(dataHojeIso())
  const [buscaProduto, setBuscaProduto] = useState('')
  const [produtoSel, setProdutoSel] = useState<SugestaoProduto | null>(null)
  const [quantidade, setQuantidade] = useState('1')
  const [motivo, setMotivo] = useState(MOTIVOS_PERDAS[0])
  const [observacao, setObservacao] = useState('')
  const [mostrarSugestoesMotivo, setMostrarSugestoesMotivo] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [excluindoId, setExcluindoId] = useState<string | null>(null)
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false)

  const [competenciaFech, setCompetenciaFech] = useState(competenciaAtual())
  const [fechando, setFechando] = useState(false)

  const [dialogReabrir, setDialogReabrir] = useState(false)
  const [justificativaReabrir, setJustificativaReabrir] = useState('')
  const [reabrindo, setReabrindo] = useState(false)

  const [modalCatalogoAberto, setModalCatalogoAberto] = useState(false)

  const inputArquivoRef = useRef<HTMLInputElement>(null)
  const inputBuscaRef = useRef<HTMLInputElement>(null)
  const inputMotivoRef = useRef<HTMLInputElement>(null)

  const sugestoesMotivo = useMemo(() => {
    const termo = motivo.trim().toLowerCase()
    if (!termo) return MOTIVOS_PERDAS
    return MOTIVOS_PERDAS.filter((m) => m.toLowerCase().includes(termo))
  }, [motivo])

  // Motivos disponíveis no filtro: lista fixa + motivos livres já lançados na loja.
  const motivosFiltro = useMemo(() => {
    const conjunto = new Set<string>(MOTIVOS_PERDAS)
    for (const r of registros) {
      const m = capitalizarTitulo((r.motivo || '').trim())
      if (m) conjunto.add(m)
    }
    return Array.from(conjunto).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [registros])

  const lojaId = mapaLojaId[lojaCodigo] || ''

  useEffect(() => {
    let vivo = true
    setCarregandoLojas(true)
    pb.collection('lojas')
      .getFullList<LojaSimples>({ filter: "codigo ~ '06' || codigo ~ '11'" })
      .then((lista) => {
        if (!vivo) return
        const mapa: Record<string, string> = {}
        for (const l of lista) {
          const cod = normalizarCodigoLojaPerdas(l.codigo || '')
          if (cod && !mapa[cod]) mapa[cod] = l.id
        }
        setMapaLojaId(mapa)
      })
      .catch((e) => {
        console.warn('Falha ao carregar lojas L06/L11:', e)
        toast({
          title: 'Erro ao carregar lojas',
          description: 'Não foi possível carregar as lojas L06 e L11.',
          variant: 'destructive',
        })
      })
      .finally(() => {
        if (vivo) setCarregandoLojas(false)
      })
    return () => {
      vivo = false
    }
  }, [])

  const carregarDados = async () => {
    if (!lojaId) return
    setCarregando(true)
    try {
      const [cat, regs] = await Promise.all([
        listarProdutosCatalogo(lojaId),
        listarRegistrosPerdas(
          lojaId,
          filtroDe || undefined,
          filtroAte || undefined,
          filtroMotivo || undefined,
        ),
      ])
      setCatalogo(cat)
      setRegistros(regs)
    } catch (e: any) {
      console.warn('Falha ao carregar dados de Perdas:', e)
      toast({
        title: 'Erro ao carregar dados',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDados()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojaId, filtroDe, filtroAte, filtroMotivo])

  const sugestoes = useMemo(() => {
    const termo = buscaProduto.trim().toLowerCase()
    if (!termo || termo.length < 2) return []
    return catalogo
      .filter(
        (p) =>
          p.descricao.toLowerCase().includes(termo) ||
          (p.codigo && p.codigo.toLowerCase().includes(termo)),
      )
      .slice(0, 8)
  }, [buscaProduto, catalogo])

  const selecionarProduto = (p: ProdutoCatalogoPerdas) => {
    setProdutoSel({
      id: p.id,
      codigo: p.codigo,
      descricao: p.descricao,
      preco_custo: p.preco_custo,
      preco_venda: p.preco_venda,
    })
    setBuscaProduto(p.descricao)
    setMostrarSugestoes(false)
  }

  const excluir = async (r: RegistroPerda) => {
    if (!confirm(`Excluir o lançamento de perda de ${r.data} (${r.produto_descricao})?`)) return
    setExcluindoId(r.id)
    try {
      await excluirRegistroPerda(r.id)
      toast({ title: 'Lançamento excluído' })
      setRegistros((atual) => atual.filter((x) => x.id !== r.id))
      await carregarDados()
    } catch (e: any) {
      toast({
        title: 'Erro ao excluir lançamento',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setExcluindoId(null)
    }
  }

  const salvar = async () => {
    if (!produtoSel) {
      toast({ title: 'Selecione um produto do catálogo', variant: 'destructive' })
      return
    }
    const qtd = Number(quantidade)
    if (!qtd || qtd <= 0) {
      toast({ title: 'Informe uma quantidade válida', variant: 'destructive' })
      return
    }
    const motivoFinal = MOTIVOS_PERDAS.includes(motivo.trim())
      ? motivo.trim()
      : capitalizarTitulo(motivo.trim())
    if (!motivoFinal) {
      toast({ title: 'Informe o motivo da perda', variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      await salvarRegistroPerda({
        loja_id: lojaId,
        data,
        produto_catalogo_id: produtoSel.id,
        produto_descricao: produtoSel.descricao,
        quantidade: qtd,
        preco_custo: produtoSel.preco_custo,
        preco_venda: produtoSel.preco_venda,
        motivo: motivoFinal,
        observacao: observacao.trim(),
      })
      toast({ title: 'Perda lançada' })
      setProdutoSel(null)
      setBuscaProduto('')
      setQuantidade('1')
      setMotivo(MOTIVOS_PERDAS[0])
      setObservacao('')
      setMostrarSugestoes(false)
      await carregarDados()
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar perda',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const importar = async () => {
    if (!arquivo) {
      toast({ title: 'Selecione a planilha de estoque', variant: 'destructive' })
      return
    }
    setImportando(true)
    try {
      const buffer = await arquivo.arrayBuffer()
      const linhas: LinhaEstoqueImport[] = processarPlanilhaEstoqueXlsx(buffer)
      const contagens = contarLinhasEstoquePorAba(linhas)
      if (linhas.length === 0) {
        toast({
          title: 'Nenhuma linha reconhecida',
          description:
            'Verifique se as abas são L06 e L11 e se há cabeçalho Código/Descrição/Preço Custo/Preço Venda.',
          variant: 'destructive',
        })
        return
      }
      const res = await importarCatalogoEstoque(linhas, mapaLojaId)
      toast({
        title: 'Catálogo atualizado',
        description: `${res.inseridos} novo(s), ${res.atualizados} atualizado(s), ${res.ignoradas} ignorada(s).`,
      })
      await carregarDados()
    } catch (e: any) {
      toast({
        title: 'Erro na importação',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setImportando(false)
      if (inputArquivoRef.current) inputArquivoRef.current.value = ''
      setArquivo(null)
    }
  }

  const fecharMes = async () => {
    if (
      !confirm(
        `Fechar o mês ${competenciaFech} da loja ${lojaCodigo}? Os registros ficarão bloqueados para edição e a despesa do grupo Perdas será lançada com o total do custo.`,
      )
    ) {
      return
    }
    setFechando(true)
    try {
      const res = await fecharMesPerdas({
        lojaId,
        competencia: competenciaFech,
        usuarioId: user?.id,
        usuarioNome: user?.name,
      })
      toast({
        title: 'Mês fechado',
        description: res.despesaLancada
          ? `Despesa lançada com total de custo R$ ${res.totalCusto.toFixed(2)}.`
          : 'Sem lançamentos no período ou total zerado; despesa não criada.',
      })
      await carregarDados()
    } catch (e: any) {
      toast({
        title: 'Erro ao fechar mês',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setFechando(false)
    }
  }

  const reabrirMes = async () => {
    const just = justificativaReabrir.trim()
    if (!just) {
      toast({ title: 'Justificativa obrigatória', variant: 'destructive' })
      return
    }
    setReabrindo(true)
    try {
      await reabrirMesPerdas({
        lojaId,
        competencia: competenciaFech,
        justificativa: just,
        usuarioId: user?.id,
        usuarioNome: user?.name,
      })
      toast({ title: 'Mês reaberto' })
      setDialogReabrir(false)
      setJustificativaReabrir('')
      await carregarDados()
    } catch (e: any) {
      toast({
        title: 'Erro ao reabrir mês',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setReabrindo(false)
    }
  }

  const competenciasComRegistros = useMemo(() => {
    const set = new Set<string>()
    for (const r of registros) set.add(r.data.slice(0, 7))
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [registros])

  const mesFechadoDaLoja = useMemo(() => {
    const comps = new Set(competenciasComRegistros)
    return (comp: string) =>
      registros.filter((r) => r.data.slice(0, 7) === comp).some((r) => r.status === 'fechado')
  }, [registros, competenciasComRegistros])

  const totalCustoFiltrado = registros.reduce((acc, r) => acc + (r.total_custo || 0), 0)

  const podeEditarRegistro = (r: RegistroPerda) => r.status !== 'fechado'

  const mapaCodigoProduto = useMemo(() => {
    const mapa: Record<string, string> = {}
    for (const p of catalogo) mapa[p.id] = p.codigo || ''
    return mapa
  }, [catalogo])

  const exportarRelatorio = async () => {
    setExportando(true)
    try {
      // Rebusca com os filtros aplicados para garantir o relatório completo (não paginado)
      const regs = await listarRegistrosPerdas(
        lojaId,
        filtroDe || undefined,
        filtroAte || undefined,
        filtroMotivo || undefined,
      )
      if (regs.length === 0) {
        toast({ title: 'Nenhum lançamento no período filtrado', variant: 'destructive' })
        return
      }
      exportarRelatorioPerdasXlsx(regs, {
        lojaCodigo,
        de: filtroDe || undefined,
        ate: filtroAte || undefined,
        motivo: filtroMotivo || undefined,
        mapaCodigoProduto,
      })
      toast({ title: 'Relatório exportado', description: `${regs.length} lançamento(s).` })
    } catch (e: any) {
      toast({
        title: 'Erro ao exportar relatório',
        description: e?.message || String(e),
        variant: 'destructive',
      })
    } finally {
      setExportando(false)
    }
  }

  return (
    <>
      <div className="space-y-6 p-4 md:p-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Perdas</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Lançamento diário de perdas das lojas L06 e L11, com fechamento mensal e despesa
            automática no grupo Perdas.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Label className="text-sm font-medium">Loja</Label>
          <Select
            value={lojaCodigo}
            onValueChange={(v) => {
              setLojaCodigo(v as LojaPerdasCodigo)
              setProdutoSel(null)
              setBuscaProduto('')
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Loja" />
            </SelectTrigger>
            <SelectContent>
              {lojasPerdas.map((cod) => (
                <SelectItem key={cod} value={cod} disabled={!mapaLojaId[cod]}>
                  {cod} {mapaLojaId[cod] ? '' : '(sem cadastro)'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {carregandoLojas ? (
          <p className="text-sm text-slate-500">Carregando lojas…</p>
        ) : !lojaId ? (
          <p className="text-sm text-slate-500">
            Loja {lojaCodigo} sem cadastro no sistema; ajuste o código da loja em Cadastros.
          </p>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Upload da planilha de estoque (catálogo)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Planilha com uma aba por loja (L06 e L11), colunas Código, Descrição, Preço Custo
                  e Preço Venda. Cabeçalhos repetidos, rodapé 'Emitido em' e marcadores de
                  inventário/baixa são ignorados.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    onClick={() => setModalCatalogoAberto(true)}
                    disabled={!lojaId}
                  >
                    Catálogo de Produtos
                  </Button>
                  <input
                    ref={inputArquivoRef}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) => setArquivo(e.target.files?.[0] || null)}
                    className="text-sm"
                  />
                  <Button onClick={importar} disabled={importando || !arquivo}>
                    {importando ? 'Importando…' : 'Importar catálogo'}
                  </Button>
                  {catalogo.length > 0 && (
                    <span className="text-sm text-slate-500">
                      {catalogo.length} produto(s) no catálogo da loja.
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lançamento diário de perda</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                  <div className="space-y-1">
                    <Label htmlFor="perdas-data">Data</Label>
                    <Input
                      id="perdas-data"
                      type="date"
                      value={data}
                      onChange={(e) => setData(e.target.value)}
                    />
                  </div>
                  <div className="relative space-y-1 md:col-span-2">
                    <Label htmlFor="perdas-produto">Produto</Label>
                    <Input
                      id="perdas-produto"
                      value={buscaProduto}
                      onChange={(e) => {
                        setBuscaProduto(e.target.value)
                        setMostrarSugestoes(true)
                        setProdutoSel(null)
                      }}
                      onFocus={() => setMostrarSugestoes(true)}
                      onBlur={() => setTimeout(() => setMostrarSugestoes(false), 150)}
                      placeholder="Digite para buscar no catálogo"
                      autoComplete="off"
                    />
                    {mostrarSugestoes && sugestoes.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full rounded-md border bg-background shadow-md">
                        {sugestoes.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                            onMouseDown={(e) => {
                              e.preventDefault()
                              selecionarProduto(s)
                            }}
                          >
                            <span className="font-medium">{s.descricao}</span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              {s.codigo ? `Cód. ${s.codigo} · ` : ''}Custo{' '}
                              {formatarMoeda(s.preco_custo)} · Venda {formatarMoeda(s.preco_venda)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="perdas-qtd">Quantidade</Label>
                    <Input
                      id="perdas-qtd"
                      type="number"
                      min="1"
                      value={quantidade}
                      onChange={(e) => setQuantidade(e.target.value)}
                    />
                  </div>
                  <div className="relative space-y-1">
                    <Label htmlFor="perdas-motivo">Motivo</Label>
                    <Input
                      id="perdas-motivo"
                      ref={inputMotivoRef}
                      value={motivo}
                      onChange={(e) => {
                        setMotivo(e.target.value)
                        setMostrarSugestoesMotivo(true)
                      }}
                      onFocus={() => setMostrarSugestoesMotivo(true)}
                      onBlur={() => setTimeout(() => setMostrarSugestoesMotivo(false), 150)}
                      placeholder="Escolha da lista ou digite outro motivo"
                      autoComplete="off"
                    />
                    {mostrarSugestoesMotivo && sugestoesMotivo.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full rounded-md border bg-background shadow-md">
                        {sugestoesMotivo.map((m) => (
                          <button
                            key={m}
                            type="button"
                            className="w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                            onMouseDown={(e) => {
                              e.preventDefault()
                              setMotivo(m)
                              setMostrarSugestoesMotivo(false)
                            }}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="perdas-observacao">Observação (opcional)</Label>
                  <Textarea
                    id="perdas-observacao"
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    placeholder="Observação livre sobre o lançamento (máx. 500 caracteres)"
                    maxLength={500}
                    className="min-h-[60px]"
                  />
                </div>
                {produtoSel && (
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {produtoSel.descricao} — custo {formatarMoeda(produtoSel.preco_custo)} ×{' '}
                    {quantidade} ={' '}
                    <span className="font-semibold">
                      {formatarMoeda(produtoSel.preco_custo * (Number(quantidade) || 0))}
                    </span>
                  </p>
                )}
                <Button onClick={salvar} disabled={salvando || !lojaId}>
                  {salvando ? 'Salvando…' : 'Lançar perda'}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Fechamento do mês</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    type="month"
                    value={competenciaFech}
                    onChange={(e) => setCompetenciaFech(e.target.value)}
                    className="w-44"
                  />
                  {podeGerenciar && (
                    <Button onClick={fecharMes} disabled={fechando || !lojaId}>
                      {fechando ? 'Fechando…' : 'Fechar mês e lançar despesa'}
                    </Button>
                  )}
                  {isAdmin && (
                    <Button variant="outline" onClick={() => setDialogReabrir(true)}>
                      Reabrir mês (Administrador)
                    </Button>
                  )}
                  {mesFechadoDaLoja(competenciaFech) && (
                    <span className="text-sm font-medium text-amber-600">
                      Mês {competenciaFech} está fechado para edição.
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Ao fechar, os registros do período ficam bloqueados e a despesa do grupo Perdas é
                  lançada com o total do custo (idempotente por loja e mês). A reabertura é
                  exclusiva do Administrador, com justificativa obrigatória registrada na auditoria.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lançamentos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="filtro-de">Período de</Label>
                    <Input
                      id="filtro-de"
                      type="date"
                      value={filtroDe}
                      onChange={(e) => setFiltroDe(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="filtro-ate">até</Label>
                    <Input
                      id="filtro-ate"
                      type="date"
                      value={filtroAte}
                      onChange={(e) => setFiltroAte(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-1">
                    <Button
                      variant="outline"
                      onClick={exportarRelatorio}
                      disabled={exportando || !lojaId}
                    >
                      {exportando ? 'Exportando…' : 'Exportar Relatório (XLSX)'}
                    </Button>
                  </div>
                  <div className="space-y-1">
                    <Label>Motivo</Label>
                    <Select
                      value={filtroMotivo || 'todos'}
                      onValueChange={(v) => setFiltroMotivo(v === 'todos' ? '' : v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos os motivos</SelectItem>
                        {motivosFiltro.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="py-2 pr-4 font-semibold">Data</th>
                        <th className="py-2 pr-4 font-semibold">Produto</th>
                        <th className="py-2 pr-4 font-semibold">Qtd.</th>
                        <th className="py-2 pr-4 font-semibold">Custo unit.</th>
                        <th className="py-2 pr-4 font-semibold">Total custo</th>
                        <th className="py-2 pr-4 font-semibold">Motivo</th>
                        <th className="py-2 pr-4 font-semibold">Observação</th>
                        <th className="py-2 pr-4 font-semibold">Status</th>
                        <th className="py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {carregando ? (
                        <tr>
                          <td colSpan={9} className="py-4 text-center text-slate-500">
                            Carregando…
                          </td>
                        </tr>
                      ) : registros.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-4 text-center text-slate-500">
                            Nenhum lançamento no período.
                          </td>
                        </tr>
                      ) : (
                        registros.map((r) => (
                          <tr key={r.id} className="border-b">
                            <td className="py-2 pr-4">{r.data}</td>
                            <td className="py-2 pr-4">{capitalizarTitulo(r.produto_descricao)}</td>
                            <td className="py-2 pr-4">{r.quantidade}</td>
                            <td className="py-2 pr-4">{formatarMoeda(r.preco_custo)}</td>
                            <td className="py-2 pr-4">{formatarMoeda(r.total_custo)}</td>
                            <td className="py-2 pr-4">{capitalizarTitulo(r.motivo)}</td>
                            <td
                              className="max-w-[220px] truncate py-2 pr-4 text-slate-600 dark:text-slate-400"
                              title={r.observacao || ''}
                            >
                              {r.observacao || ''}
                            </td>
                            <td className="py-2 pr-4">
                              {r.status === 'fechado' ? 'Fechado' : 'Rascunho'}
                            </td>
                            <td className="py-2">
                              {podeEditarRegistro(r) && podeGerenciar && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => excluir(r)}
                                  disabled={excluindoId === r.id}
                                >
                                  {excluindoId === r.id ? 'Excluindo…' : 'Excluir'}
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">
                    {registros.length} registro(s)
                    {competenciasComRegistros.length > 0
                      ? ` · competências: ${competenciasComRegistros.join(', ')}`
                      : ''}
                  </span>
                  <span className="font-semibold">
                    Total do custo: {formatarMoeda(totalCustoFiltrado)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <ModalCatalogoProdutos
        lojaId={lojaId}
        aberto={modalCatalogoAberto}
        onFechar={() => setModalCatalogoAberto(false)}
        onAlterado={() => carregarDados()}
      />

      <Dialog open={dialogReabrir} onOpenChange={setDialogReabrir}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Reabrir mês {competenciaFech} da loja {lojaCodigo}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              A reabertura é registrada na auditoria com sua justificativa obrigatória.
            </p>
            <Textarea
              placeholder="Justificativa obrigatória"
              value={justificativaReabrir}
              onChange={(e) => setJustificativaReabrir(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogReabrir(false)}>
              Cancelar
            </Button>
            <Button onClick={reabrirMes} disabled={reabrindo || !justificativaReabrir.trim()}>
              {reabrindo ? 'Reabrindo…' : 'Reabrir mês'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
