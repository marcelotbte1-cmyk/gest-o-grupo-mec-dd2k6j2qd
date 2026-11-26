/**
 * Pix Fornecedor (L06 e L11) — controle de pagamentos via PIX por fornecedor.
 * Importação XLSX (aba PIX) com preview antes de gravar, chave única loja+data+
 * fornecedor (importar 2x não duplica), grade com filtros por período/fornecedor/
 * status, totais no cabeçalho e cadastro/edição manual. Texto linear, sem badges.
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
  listarPix,
  upsertPix,
  excluirPix,
  buscarExistentePix,
  listarNomesFornecedoresBase,
  normalizarLinhaPix,
  validarLinhaPix,
  normalizarData,
  formatarDataBR,
  formatarValorBR,
  calcularTotaisPix,
  resolverFornecedorId,
  STATUS_PIX,
  type RegistroPixFornecedor,
  type LinhaPixImportada,
  type ResultadoImportacaoPix,
} from '@/services/pixFornecedor'

interface Props {
  lojaId: string
}

interface LinhaPreview extends LinhaPixImportada {
  linha: number
  erro: string | null
}

export default function PixFornecedor({ lojaId }: Props) {
  const { toast } = useToast()
  const [registros, setRegistros] = useState<RegistroPixFornecedor[]>([])
  const [fornecedoresBase, setFornecedoresBase] = useState<string[]>([])
  const [carregando, setCarregando] = useState(false)
  const [filtroFornecedor, setFiltroFornecedor] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('')
  const [filtroInicio, setFiltroInicio] = useState('')
  const [filtroFim, setFiltroFim] = useState('')
  const [dialogImportar, setDialogImportar] = useState(false)
  const [preview, setPreview] = useState<LinhaPreview[]>([])
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [importando, setImportando] = useState(false)
  const [dialogForm, setDialogForm] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState({
    data: '',
    fornecedor: '',
    chave_pix: '',
    valor: '',
    status: 'Pendente',
    descricao: '',
  })
  const inputArquivo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    if (!lojaId) return
    setCarregando(true)
    const lista = await listarPix(lojaId, {
      fornecedor: filtroFornecedor || undefined,
      status: filtroStatus || undefined,
      dataInicio: filtroInicio || undefined,
      dataFim: filtroFim || undefined,
    })
    setRegistros(lista)
    setCarregando(false)
  }, [lojaId, filtroFornecedor, filtroStatus, filtroInicio, filtroFim])

  useEffect(() => {
    carregar()
  }, [carregar])

  useEffect(() => {
    if (!lojaId) return
    listarNomesFornecedoresBase(lojaId).then(setFornecedoresBase)
  }, [lojaId])

  const filtrados = useMemo(() => {
    // a busca já vem filtrada do serviço; aqui só garante ordem
    return registros
  }, [registros])

  const totais = useMemo(() => calcularTotaisPix(filtrados), [filtrados])

  const lerPlanilha = async (arquivo: File) => {
    const XLSX = await import('xlsx')
    const buffer = await arquivo.arrayBuffer()
    // cellDates: true + raw: false — datas chegam como texto formatado (ou Date),
    // nunca como número de série do Excel (padrão do parser do Fornecedor).
    const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
    const aba = wb.Sheets[wb.SheetNames[0]]
    const brutas = XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, {
      defval: '',
      raw: false,
    })
    const linhas: LinhaPreview[] = []
    brutas.forEach((bruta, i) => {
      const chave = (candidatos: string[]) => {
        for (const c of candidatos) {
          const achou = Object.keys(bruta).find((k) =>
            k
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .includes(c),
          )
          if (achou && String(bruta[achou] ?? '').toString() !== '') return bruta[achou]
        }
        return ''
      }
      const normalizada = normalizarLinhaPix({
        data: chave(['data', 'vencimento', 'pagamento']),
        fornecedor: chave(['fornecedor']),
        chave_pix: chave(['chave', 'pix']),
        valor: chave(['valor', 'total']),
        status: chave(['status', 'situacao']),
        descricao: chave(['descricao', 'historico', 'obs']),
      })
      linhas.push({ ...normalizada, linha: i + 2, erro: validarLinhaPix(normalizada) })
    })
    setNomeArquivo(arquivo.name)
    setPreview(linhas)
  }

  const confirmarImportacao = async () => {
    const validas = preview.filter((p) => !p.erro)
    if (!validas.length) {
      toast({ title: 'Nenhuma linha válida para importar', variant: 'destructive' })
      return
    }
    setImportando(true)
    const resultado: ResultadoImportacaoPix = { inseridos: 0, atualizados: 0, falhas: [] }
    for (const p of validas) {
      try {
        const existente = await buscarExistentePix(lojaId, p.data, p.fornecedor)
        const tipo = await upsertPix(lojaId, p, existente)
        if (tipo === 'inserido') resultado.inseridos += 1
        else resultado.atualizados += 1
      } catch (e: any) {
        resultado.falhas.push({ linha: p.linha, motivo: String(e?.message ?? e) })
      }
    }
    setImportando(false)
    setDialogImportar(false)
    setPreview([])
    setNomeArquivo('')
    toast({
      title: `Importação concluída: ${resultado.inseridos} inseridos, ${resultado.atualizados} atualizados${
        resultado.falhas.length ? `, ${resultado.falhas.length} com falha` : ''
      }`,
      variant: resultado.falhas.length ? 'destructive' : 'default',
    })
    carregar()
    listarNomesFornecedoresBase(lojaId).then(setFornecedoresBase)
  }

  const abrirNovo = () => {
    setEditandoId(null)
    setForm({
      data: '',
      fornecedor: '',
      chave_pix: '',
      valor: '',
      status: 'Pendente',
      descricao: '',
    })
    setDialogForm(true)
  }

  const abrirEdicao = (r: RegistroPixFornecedor) => {
    setEditandoId(r.id)
    setForm({
      data: normalizarData(r.data),
      fornecedor: r.fornecedor_nome,
      chave_pix: r.chave_pix || '',
      valor: String(r.valor ?? ''),
      status: r.status || 'Pendente',
      descricao: r.descricao || '',
    })
    setDialogForm(true)
  }

  const salvarForm = async () => {
    if (!form.data || !form.fornecedor) {
      toast({ title: 'Informe data e fornecedor', variant: 'destructive' })
      return
    }
    const valor = Number(String(form.valor).replace(/\./g, '').replace(',', '.')) || 0
    try {
      const linha: LinhaPixImportada = {
        data: normalizarData(form.data),
        fornecedor: capitalizarTitulo(form.fornecedor.trim()),
        chave_pix: form.chave_pix.trim(),
        valor,
        status: form.status,
        descricao: form.descricao.trim(),
      }
      if (editandoId) {
        const rec = await pb.collection('pix_fornecedor').getOne(editandoId)
        rec.set('data', linha.data)
        rec.set('fornecedor_nome', linha.fornecedor)
        rec.set('chave_pix', linha.chave_pix)
        rec.set('valor', linha.valor)
        rec.set('status', linha.status)
        rec.set('descricao', linha.descricao)
        rec.set('fornecedor_id', await resolverFornecedorId(lojaId, linha.fornecedor))
        await pb.collection('pix_fornecedor').update(rec.id, rec.export())
      } else {
        const existente = await buscarExistentePix(lojaId, linha.data, linha.fornecedor)
        if (existente) {
          toast({
            title: 'Já existe lançamento deste fornecedor nesta data',
            variant: 'destructive',
          })
          return
        }
        await upsertPix(lojaId, linha, null)
      }
      setDialogForm(false)
      toast({ title: 'Lançamento salvo' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const excluir = async (r: RegistroPixFornecedor) => {
    try {
      await excluirPix(r.id)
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold uppercase">Pix Fornecedor</h2>
          <p className="text-sm text-muted-foreground">
            Controle de pagamentos via pix por fornecedor — importação por planilha ou cadastro
            manual.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setDialogImportar(true)}>
            Importar Planilha
          </Button>
          <Button onClick={abrirNovo}>Novo Lançamento</Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-6">
          <div>
            <p className="text-xs uppercase text-muted-foreground">Total Geral</p>
            <p className="text-xl font-semibold">{formatarValorBR(totais.total)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Pago</p>
            <p className="text-xl font-semibold">{formatarValorBR(totais.pagos)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Pendente</p>
            <p className="text-xl font-semibold">{formatarValorBR(totais.pendentes)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Lançamentos</p>
            <p className="text-xl font-semibold">{totais.quantidade}</p>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Label htmlFor="filtro-fornecedor-pix">Fornecedor</Label>
          <Select value={filtroFornecedor} onValueChange={setFiltroFornecedor}>
            <SelectTrigger id="filtro-fornecedor-pix">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {(fornecedoresBase.length
                ? fornecedoresBase
                : Array.from(new Set(registros.map((r) => r.fornecedor_nome))).sort()
              ).map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label htmlFor="filtro-status-pix">Status</Label>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger id="filtro-status-pix">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {STATUS_PIX.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="filtro-inicio-pix">Data Início</Label>
          <Input
            id="filtro-inicio-pix"
            type="date"
            value={filtroInicio}
            onChange={(e) => setFiltroInicio(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="filtro-fim-pix">Data Fim</Label>
          <Input
            id="filtro-fim-pix"
            type="date"
            value={filtroFim}
            onChange={(e) => setFiltroFim(e.target.value)}
          />
        </div>
        {(filtroFornecedor && filtroFornecedor !== 'todos') ||
        (filtroStatus && filtroStatus !== 'todos') ||
        filtroInicio ||
        filtroFim ? (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltroFornecedor('')
              setFiltroStatus('')
              setFiltroInicio('')
              setFiltroFim('')
            }}
          >
            Limpar Filtros
          </Button>
        ) : null}
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Fornecedor</TableHead>
              <TableHead>Chave Pix</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Status</TableHead>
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
            ) : filtrados.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">
                  Nenhum lançamento encontrado. Use Importar Planilha ou Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              filtrados.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{formatarDataBR(r.data)}</TableCell>
                  <TableCell>{r.fornecedor_nome}</TableCell>
                  <TableCell>{r.chave_pix}</TableCell>
                  <TableCell>{r.descricao}</TableCell>
                  <TableCell className="text-right">{formatarValorBR(r.valor)}</TableCell>
                  <TableCell>{r.status}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => abrirEdicao(r)}>
                      Editar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => excluir(r)}>
                      Excluir
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogImportar} onOpenChange={setDialogImportar}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Importar Planilha (Aba Pix)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="arquivo-pix">Arquivo XLSX</Label>
              <Input
                id="arquivo-pix"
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
                      <TableHead>Linha</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Fornecedor</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Chave Pix</TableHead>
                      <TableHead>Ocorrência</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((p) => (
                      <TableRow key={p.linha}>
                        <TableCell>{p.linha}</TableCell>
                        <TableCell>{p.data ? formatarDataBR(p.data) : '—'}</TableCell>
                        <TableCell>{p.fornecedor || '—'}</TableCell>
                        <TableCell className="text-right">
                          {p.valor ? formatarValorBR(p.valor) : '—'}
                        </TableCell>
                        <TableCell>{p.status}</TableCell>
                        <TableCell>{p.chave_pix || '—'}</TableCell>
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

      <Dialog open={dialogForm} onOpenChange={setDialogForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoId ? 'Editar Lançamento' : 'Novo Lançamento Pix'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="pix-data">Data</Label>
              <Input
                id="pix-data"
                type="date"
                value={form.data}
                onChange={(e) => setForm({ ...form, data: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pix-fornecedor">Fornecedor (Base de Fornecedores)</Label>
              <Select
                value={form.fornecedor}
                onValueChange={(v) => setForm({ ...form, fornecedor: v })}
              >
                <SelectTrigger id="pix-fornecedor">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {fornecedoresBase.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="pix-chave">Chave Pix</Label>
              <Input
                id="pix-chave"
                value={form.chave_pix}
                onChange={(e) => setForm({ ...form, chave_pix: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pix-valor">Valor</Label>
              <Input
                id="pix-valor"
                inputMode="decimal"
                value={form.valor}
                onChange={(e) => setForm({ ...form, valor: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pix-status">Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger id="pix-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_PIX.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="pix-descricao">Descrição</Label>
              <Input
                id="pix-descricao"
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogForm(false)}>
                Cancelar
              </Button>
              <Button onClick={salvarForm}>Salvar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
