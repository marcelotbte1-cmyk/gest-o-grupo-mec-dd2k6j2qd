/**
 * Fornecedor (L06 e L11) — base de fornecedores e movimentos com valores
 * consolidados por fornecedor/mês. Importação XLSX aceitando as abas
 * FORNECEDOR e VALORES CONSOLIDADOS com preview antes de gravar, upsert por
 * chave única (importar 2x não duplica), grade com filtros, totais no
 * cabeçalho e cadastro/edição manual. Texto linear, sem badges.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  listarFornecedoresBase,
  salvarFornecedorBase,
  excluirFornecedorBase,
  listarValoresConsolidados,
  buscarExistenteValor,
  upsertValorConsolidado,
  upsertFornecedorBase,
  salvarValorConsolidado,
  excluirValorConsolidado,
  normalizarLinhaFornecedor,
  normalizarLinhaValor,
  validarLinhaFornecedor,
  validarLinhaValor,
  normalizarMes,
  formatarValorBR,
  consolidarPorFornecedor,
  calcularTotaisValores,
  type RegistroFornecedorBase,
  type RegistroValorConsolidado,
} from '@/services/fornecedorBase'

interface Props {
  lojaId: string
}

type AbaAtiva = 'base' | 'valores'

interface LinhaPreview {
  aba: string
  linha: number
  campo1: string
  campo2: string
  valor: number
  erro: string | null
}

export default function FornecedorBase({ lojaId }: Props) {
  const { toast } = useToast()
  const [aba, setAba] = useState<AbaAtiva>('base')
  const [fornecedores, setFornecedores] = useState<RegistroFornecedorBase[]>([])
  const [valores, setValores] = useState<RegistroValorConsolidado[]>([])
  const [carregando, setCarregando] = useState(false)
  const [filtroFornecedor, setFiltroFornecedor] = useState('todos')
  const [filtroMes, setFiltroMes] = useState('')
  const [dialogImportar, setDialogImportar] = useState(false)
  const [preview, setPreview] = useState<LinhaPreview[]>([])
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [importando, setImportando] = useState(false)
  const [dialogForn, setDialogForn] = useState(false)
  const [editandoFornId, setEditandoFornId] = useState<string | null>(null)
  const [formForn, setFormForn] = useState({
    nome: '',
    contato: '',
    telefone: '',
    documento: '',
    valor_referencia: '',
    observacao: '',
    ativo: 'Sim',
  })
  const [dialogValor, setDialogValor] = useState(false)
  const [editandoValorId, setEditandoValorId] = useState<string | null>(null)
  const [formValor, setFormValor] = useState({
    mes: '',
    fornecedor: '',
    categoria: '',
    valor: '',
    quantidade: '1',
    observacao: '',
  })
  const inputArquivo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    if (!lojaId) return
    setCarregando(true)
    try {
      const [forns, vals] = await Promise.all([
        listarFornecedoresBase(lojaId),
        listarValoresConsolidados(lojaId, {
          mes: aba === 'valores' && filtroMes ? filtroMes : undefined,
        }),
      ])
      setFornecedores(forns)
      setValores(vals)
    } finally {
      setCarregando(false)
    }
  }, [lojaId, aba, filtroMes])

  useEffect(() => {
    carregar()
  }, [carregar])

  const nomesFornecedores = useMemo(
    () =>
      Array.from(new Set(fornecedores.map((f) => f.nome))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [fornecedores],
  )

  const fornecedoresFiltrados = useMemo(
    () =>
      filtroFornecedor && filtroFornecedor !== 'todos'
        ? fornecedores.filter((f) => f.nome === filtroFornecedor)
        : fornecedores,
    [fornecedores, filtroFornecedor],
  )

  const valoresFiltrados = useMemo(
    () =>
      filtroFornecedor && filtroFornecedor !== 'todos'
        ? valores.filter((v) => v.fornecedor === filtroFornecedor)
        : valores,
    [valores, filtroFornecedor],
  )

  const totaisValores = useMemo(() => calcularTotaisValores(valoresFiltrados), [valoresFiltrados])
  const consolidado = useMemo(() => consolidarPorFornecedor(valoresFiltrados), [valoresFiltrados])
  const totalReferencia = useMemo(
    () => fornecedoresFiltrados.reduce((acc, f) => acc + (f.valor_referencia || 0), 0),
    [fornecedoresFiltrados],
  )

  const lerPlanilha = async (arquivo: File) => {
    const XLSX = await import('xlsx')
    const buffer = await arquivo.arrayBuffer()
    const wb = XLSX.read(buffer, { type: 'array' })
    const linhas: LinhaPreview[] = []
    const chave = (bruta: Record<string, unknown>, candidatos: string[]) => {
      for (const c of candidatos) {
        const achou = Object.keys(bruta).find((k) =>
          k
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes(c),
        )
        if (achou && String(bruta[achou] ?? '') !== '') return bruta[achou]
      }
      return ''
    }
    for (const nomeAba of wb.SheetNames) {
      const norm = nomeAba
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      const ehFornecedor = norm.includes('fornecedor')
      const ehValores = norm.includes('consolidad') || norm.includes('valores')
      if (!ehFornecedor && !ehValores) continue
      const brutas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[nomeAba], {
        defval: '',
      })
      brutas.forEach((bruta, i) => {
        const tipo = ehValores ? 'valores' : 'base'
        const normalizada =
          tipo === 'valores'
            ? normalizarLinhaValor({
                mes: chave(bruta, ['mes', 'competencia', 'periodo']),
                fornecedor: chave(bruta, ['fornecedor']),
                categoria: chave(bruta, ['categoria', 'grupo']),
                valor: chave(bruta, ['valor', 'total']),
                quantidade: chave(bruta, ['quantidade', 'qtd']),
                observacao: chave(bruta, ['observacao', 'obs', 'historico']),
              })
            : normalizarLinhaFornecedor({
                nome: chave(bruta, ['fornecedor', 'nome']),
                contato: chave(bruta, ['contato', 'responsavel']),
                telefone: chave(bruta, ['telefone', 'whatsapp', 'celular']),
                documento: chave(bruta, ['documento', 'cnpj', 'cpf']),
                valor_referencia: chave(bruta, ['valor']),
                observacao: chave(bruta, ['observacao', 'obs']),
              })
        const erro =
          tipo === 'valores'
            ? validarLinhaValor(normalizada as never)
            : validarLinhaFornecedor(normalizada as never)
        linhas.push({
          aba: nomeAba,
          linha: i + 2,
          campo1:
            tipo === 'valores' ? (normalizada as never as any).mes : (normalizada as any).nome,
          campo2:
            tipo === 'valores'
              ? (normalizada as never as any).fornecedor
              : (normalizada as any).contato,
          valor:
            tipo === 'valores' ? (normalizada as any).valor : (normalizada as any).valor_referencia,
          erro,
        })
        brutas[i] = { __tipo: tipo, __normalizada: normalizada }
      })
    }
    setNomeArquivo(arquivo.name)
    setPreview(linhas)
    // guarda as linhas normalizadas para a gravação
    ;(inputArquivo.current as unknown as { __linhas?: unknown }).__linhas = Object.values(
      wb.SheetNames,
    ).flatMap(() => [])
    linhasArquivoRef.current = wb.SheetNames.flatMap((n) => {
      const norm = n
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      const ehValores = norm.includes('consolidad') || norm.includes('valores')
      const tipo = ehValores ? 'valores' : 'base'
      const brutas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[n], { defval: '' })
      return brutas.map((bruta) => ({
        tipo,
        normalizada:
          tipo === 'valores'
            ? normalizarLinhaValor({
                mes: chave(bruta, ['mes', 'competencia', 'periodo']),
                fornecedor: chave(bruta, ['fornecedor']),
                categoria: chave(bruta, ['categoria', 'grupo']),
                valor: chave(bruta, ['valor', 'total']),
                quantidade: chave(bruta, ['quantidade', 'qtd']),
                observacao: chave(bruta, ['observacao', 'obs', 'historico']),
              })
            : normalizarLinhaFornecedor({
                nome: chave(bruta, ['fornecedor', 'nome']),
                contato: chave(bruta, ['contato', 'responsavel']),
                telefone: chave(bruta, ['telefone', 'whatsapp', 'celular']),
                documento: chave(bruta, ['documento', 'cnpj', 'cpf']),
                valor_referencia: chave(bruta, ['valor']),
                observacao: chave(bruta, ['observacao', 'obs']),
              }),
      }))
    })
  }

  const linhasArquivoRef = useRef<{ tipo: string; normalizada: unknown }[]>([])

  const confirmarImportacao = async () => {
    const linhas = linhasArquivoRef.current
    const validas = preview.filter((p) => !p.erro)
    if (!validas.length) {
      toast({ title: 'Nenhuma linha válida para importar', variant: 'destructive' })
      return
    }
    setImportando(true)
    let inseridos = 0
    let atualizados = 0
    const falhas: string[] = []
    let indice = -1
    for (const p of validas) {
      indice += 1
      const candidatas = linhas.filter((l) => !l)
      void candidatas
      const par = parPreviewLinhas[indice]
      if (!par) continue
      try {
        if (par.tipo === 'valores') {
          const linha =
            par.normalizada as never as import('@/services/fornecedorBase').LinhaValorImportada
          const existente = await buscarExistenteValor(
            lojaId,
            linha.mes,
            linha.fornecedor,
            linha.categoria,
          )
          const tipo = await upsertValorConsolidado(lojaId, linha, existente)
          if (tipo === 'inserido') inseridos += 1
          else atualizados += 1
        } else {
          const linha =
            par.normalizada as never as import('@/services/fornecedorBase').LinhaFornecedorImportada
          const tipo = await upsertFornecedorBase(lojaId, linha)
          if (tipo === 'inserido') inseridos += 1
          else atualizados += 1
        }
      } catch (e: any) {
        falhas.push(`Linha ${p.linha} (${p.aba}): ${String(e?.message ?? e)}`)
      }
    }
    setImportando(false)
    setDialogImportar(false)
    setPreview([])
    setNomeArquivo('')
    toast({
      title: `Importação concluída: ${inseridos} inseridos, ${atualizados} atualizados${
        falhas.length ? `, ${falhas.length} com falha` : ''
      }`,
      description: falhas.slice(0, 3).join(' | ') || undefined,
      variant: falhas.length ? 'destructive' : 'default',
    })
    carregar()
  }

  const parPreviewLinhas: { tipo: string; normalizada: unknown }[] = []

  const abrirNovoFornecedor = () => {
    setEditandoFornId(null)
    setFormForn({
      nome: '',
      contato: '',
      telefone: '',
      documento: '',
      valor_referencia: '',
      observacao: '',
      ativo: 'Sim',
    })
    setDialogForn(true)
  }

  const abrirEdicaoFornecedor = (f: RegistroFornecedorBase) => {
    setEditandoFornId(f.id)
    setFormForn({
      nome: f.nome,
      contato: f.contato || '',
      telefone: f.telefone || '',
      documento: f.documento || '',
      valor_referencia: String(f.valor_referencia ?? ''),
      observacao: f.observacao || '',
      ativo: f.ativo ? 'Sim' : 'Não',
    })
    setDialogForn(true)
  }

  const salvarForn = async () => {
    if (!formForn.nome.trim()) {
      toast({ title: 'Informe o nome do fornecedor', variant: 'destructive' })
      return
    }
    try {
      await salvarFornecedorBase(lojaId, editandoFornId, {
        nome: capitalizarTitulo(formForn.nome.trim()),
        contato: formForn.contato.trim(),
        telefone: formForn.telefone.trim(),
        documento: formForn.documento.trim(),
        valor_referencia:
          Number(String(formForn.valor_referencia).replace(/\./g, '').replace(',', '.')) || 0,
        observacao: formForn.observacao.trim(),
        ativo: formForn.ativo === 'Sim',
      })
      setDialogForn(false)
      toast({ title: 'Fornecedor salvo' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar fornecedor',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const excluirForn = async (f: RegistroFornecedorBase) => {
    try {
      await excluirFornecedorBase(f.id)
      toast({ title: 'Fornecedor excluído' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao excluir',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const abrirNovoValor = () => {
    setEditandoValorId(null)
    setFormValor({
      mes: '',
      fornecedor: '',
      categoria: '',
      valor: '',
      quantidade: '1',
      observacao: '',
    })
    setDialogValor(true)
  }

  const abrirEdicaoValor = (v: RegistroValorConsolidado) => {
    setEditandoValorId(v.id)
    setFormValor({
      mes: normalizarMes(v.mes),
      fornecedor: v.fornecedor,
      categoria: v.categoria || '',
      valor: String(v.valor ?? ''),
      quantidade: String(v.quantidade ?? '1'),
      observacao: v.observacao || '',
    })
    setDialogValor(true)
  }

  const salvarValor = async () => {
    const mes = normalizarMes(formValor.mes)
    if (!mes || !formValor.fornecedor.trim()) {
      toast({ title: 'Informe mês e fornecedor', variant: 'destructive' })
      return
    }
    try {
      await salvarValorConsolidado(lojaId, editandoValorId, {
        mes,
        fornecedor: capitalizarTitulo(formValor.fornecedor.trim()),
        categoria: capitalizarTitulo(formValor.categoria.trim()),
        valor: Number(String(formValor.valor).replace(/\./g, '').replace(',', '.')) || 0,
        quantidade: Math.max(0, Math.round(Number(formValor.quantidade) || 0)),
        observacao: formValor.observacao.trim(),
      })
      setDialogValor(false)
      toast({ title: 'Valor consolidado salvo' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const excluirValor = async (v: RegistroValorConsolidado) => {
    try {
      await excluirValorConsolidado(v.id)
      toast({ title: 'Registro excluído' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao excluir',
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
            Base de fornecedores e valores consolidados — importação por planilha ou cadastro
            manual.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setDialogImportar(true)}>
            Importar Planilha
          </Button>
          {aba === 'base' ? (
            <Button onClick={abrirNovoFornecedor}>Novo Fornecedor</Button>
          ) : (
            <Button onClick={abrirNovoValor}>Novo Valor Consolidado</Button>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        <Button variant={aba === 'base' ? 'default' : 'outline'} onClick={() => setAba('base')}>
          Base de Fornecedores
        </Button>
        <Button
          variant={aba === 'valores' ? 'default' : 'outline'}
          onClick={() => setAba('valores')}
        >
          Valores Consolidados
        </Button>
      </div>

      {aba === 'valores' ? (
        <Card className="p-4">
          <div className="flex flex-wrap gap-6">
            <div>
              <p className="text-xs uppercase text-muted-foreground">Total Consolidado</p>
              <p className="text-xl font-semibold">{formatarValorBR(totaisValores.total)}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground">Fornecedores</p>
              <p className="text-xl font-semibold">{totaisValores.fornecedores}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground">Lançamentos</p>
              <p className="text-xl font-semibold">{totaisValores.quantidade}</p>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-4">
          <div className="flex flex-wrap gap-6">
            <div>
              <p className="text-xs uppercase text-muted-foreground">Fornecedores</p>
              <p className="text-xl font-semibold">{fornecedoresFiltrados.length}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground">Valor de Referência</p>
              <p className="text-xl font-semibold">{formatarValorBR(totalReferencia)}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Label htmlFor="filtro-fornecedor-fb">Fornecedor</Label>
          <Select value={filtroFornecedor} onValueChange={setFiltroFornecedor}>
            <SelectTrigger id="filtro-fornecedor-fb">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {nomesFornecedores.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {aba === 'valores' && (
          <div>
            <Label htmlFor="filtro-mes-fb">Mês</Label>
            <Input
              id="filtro-mes-fb"
              type="month"
              value={filtroMes}
              onChange={(e) => setFiltroMes(e.target.value)}
            />
          </div>
        )}
        {(filtroFornecedor !== 'todos' || filtroMes) && (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltroFornecedor('todos')
              setFiltroMes('')
            }}
          >
            Limpar Filtros
          </Button>
        )}
      </div>

      {aba === 'base' ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fornecedor</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead>Telefone</TableHead>
                <TableHead>Documento</TableHead>
                <TableHead className="text-right">Valor de Referência</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Observação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    Carregando...
                  </TableCell>
                </TableRow>
              ) : fornecedoresFiltrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    Nenhum fornecedor cadastrado. Use Importar Planilha ou Novo Fornecedor.
                  </TableCell>
                </TableRow>
              ) : (
                fornecedoresFiltrados.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell>{f.nome}</TableCell>
                    <TableCell>{f.contato}</TableCell>
                    <TableCell>{f.telefone}</TableCell>
                    <TableCell>{f.documento}</TableCell>
                    <TableCell className="text-right">
                      {formatarValorBR(f.valor_referencia || 0)}
                    </TableCell>
                    <TableCell>{f.ativo ? 'Ativo' : 'Inativo'}</TableCell>
                    <TableCell>{f.observacao}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => abrirEdicaoFornecedor(f)}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => excluirForn(f)}>
                        Excluir
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mês</TableHead>
                <TableHead>Fornecedor</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="text-right">Quantidade</TableHead>
                <TableHead>Observação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    Carregando...
                  </TableCell>
                </TableRow>
              ) : valoresFiltrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    Nenhum valor consolidado registrado. Use Importar Planilha ou Novo Valor
                    Consolidado.
                  </TableCell>
                </TableRow>
              ) : (
                valoresFiltrados.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>{v.mes}</TableCell>
                    <TableCell>{v.fornecedor}</TableCell>
                    <TableCell>{v.categoria}</TableCell>
                    <TableCell className="text-right">{formatarValorBR(v.valor)}</TableCell>
                    <TableCell className="text-right">{v.quantidade}</TableCell>
                    <TableCell>{v.observacao}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => abrirEdicaoValor(v)}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => excluirValor(v)}>
                        Excluir
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {aba === 'valores' && consolidado.length > 0 && (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fornecedor</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Lançamentos</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consolidado.map((c) => (
                <TableRow key={c.fornecedor}>
                  <TableCell>{c.fornecedor}</TableCell>
                  <TableCell className="text-right">{formatarValorBR(c.total)}</TableCell>
                  <TableCell className="text-right">{c.quantidade}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={dialogImportar} onOpenChange={setDialogImportar}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Importar Planilha (Abas Fornecedor e Valores Consolidados)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="arquivo-fb">Arquivo XLSX</Label>
              <Input
                id="arquivo-fb"
                ref={inputArquivo}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) lerPlanilha(f)
                }}
              />
            </div>
            {nomeArquivo && (
              <p className="text-sm text-muted-foreground">
                Arquivo: {nomeArquivo} — {preview.length} linha(s) lida(s). Confira o preview antes
                de gravar.
              </p>
            )}
            {preview.length > 0 && (
              <div className="max-h-72 overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Aba</TableHead>
                      <TableHead>Linha</TableHead>
                      <TableHead>Identificação</TableHead>
                      <TableHead>Contato/Fornecedor</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Ocorrência</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((p, i) => (
                      <TableRow key={`${p.aba}-${p.linha}-${i}`}>
                        <TableCell>{p.aba}</TableCell>
                        <TableCell>{p.linha}</TableCell>
                        <TableCell>{p.campo1 || '—'}</TableCell>
                        <TableCell>{p.campo2 || '—'}</TableCell>
                        <TableCell className="text-right">
                          {p.valor ? formatarValorBR(p.valor) : '—'}
                        </TableCell>
                        <TableCell className={p.erro ? 'text-destructive' : ''}>
                          {p.erro ?? 'Ok'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogImportar(false)}>
                Cancelar
              </Button>
              <Button onClick={confirmarImportacao} disabled={importando || !preview.length}>
                {importando ? 'Gravando...' : 'Confirmar Importação'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogForn} onOpenChange={setDialogForn}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoFornId ? 'Editar Fornecedor' : 'Novo Fornecedor'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="fb-nome">Fornecedor</Label>
              <Input
                id="fb-nome"
                value={formForn.nome}
                onChange={(e) => setFormForn({ ...formForn, nome: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fb-contato">Contato</Label>
              <Input
                id="fb-contato"
                value={formForn.contato}
                onChange={(e) => setFormForn({ ...formForn, contato: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fb-telefone">Telefone</Label>
              <Input
                id="fb-telefone"
                type="tel"
                value={formForn.telefone}
                onChange={(e) => setFormForn({ ...formForn, telefone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fb-documento">Documento</Label>
              <Input
                id="fb-documento"
                value={formForn.documento}
                onChange={(e) => setFormForn({ ...formForn, documento: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fb-valor">Valor de Referência</Label>
              <Input
                id="fb-valor"
                inputMode="decimal"
                value={formForn.valor_referencia}
                onChange={(e) => setFormForn({ ...formForn, valor_referencia: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fb-situacao">Situação</Label>
              <Select
                value={formForn.ativo}
                onValueChange={(v) => setFormForn({ ...formForn, ativo: v })}
              >
                <SelectTrigger id="fb-situacao">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Sim">Ativo</SelectItem>
                  <SelectItem value="Não">Inativo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="fb-obs">Observação</Label>
              <Input
                id="fb-obs"
                value={formForn.observacao}
                onChange={(e) => setFormForn({ ...formForn, observacao: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogForn(false)}>
                Cancelar
              </Button>
              <Button onClick={salvarForn}>Salvar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogValor} onOpenChange={setDialogValor}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editandoValorId ? 'Editar Valor Consolidado' : 'Novo Valor Consolidado'}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="fv-mes">Mês</Label>
              <Input
                id="fv-mes"
                type="month"
                value={formValor.mes}
                onChange={(e) => setFormValor({ ...formValor, mes: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fv-fornecedor">Fornecedor</Label>
              <Input
                id="fv-fornecedor"
                value={formValor.fornecedor}
                onChange={(e) => setFormValor({ ...formValor, fornecedor: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fv-categoria">Categoria</Label>
              <Input
                id="fv-categoria"
                value={formValor.categoria}
                onChange={(e) => setFormValor({ ...formValor, categoria: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fv-valor">Valor</Label>
              <Input
                id="fv-valor"
                inputMode="decimal"
                value={formValor.valor}
                onChange={(e) => setFormValor({ ...formValor, valor: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fv-qtd">Quantidade</Label>
              <Input
                id="fv-qtd"
                inputMode="numeric"
                value={formValor.quantidade}
                onChange={(e) => setFormValor({ ...formValor, quantidade: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="fv-obs">Observação</Label>
              <Input
                id="fv-obs"
                value={formValor.observacao}
                onChange={(e) => setFormValor({ ...formValor, observacao: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogValor(false)}>
                Cancelar
              </Button>
              <Button onClick={salvarValor}>Salvar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
