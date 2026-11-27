/**
 * Fornecedor (dinheiro, L06 e L11) — lançamentos mensais por fornecedor,
 * consolidados de pix_fornecedor + manuais, coleção fornecedor_valores.
 * Evolução 0269: lançamento nasce 'pago' (status_pagamento), colunas Status e
 * Auditoria com ação de auditar (só Financeiro/Admin), chave_pix no formulário
 * de fornecedor e fechamento/reabertura de competência (coleção
 * competencias_fechadas, hook pix_fechamento_competencia.js bloqueia no
 * servidor). Texto linear, sem badges.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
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
import ModalFornecedoresBase from '@/components/pixFornecedor/ModalFornecedoresBase'
import {
  listarValoresConsolidados,
  listarFornecedoresBase,
  excluirFornecedorBase,
  salvarValorConsolidado,
  excluirValorConsolidado,
  auditarValorConsolidado,
  desauditarValorConsolidado,
  fecharCompetencia,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  formatarValorBR,
  formatarDataBR,
  type RegistroValorCompleto,
  type RegistroFornecedorBase,
} from '@/services/fornecedorBase'
import {
  DESTINOS_AUDITORIA,
  LABELS_DESTINO_AUDITORIA,
  type DestinoAuditoria,
} from '@/services/destinoAuditoria'
// Incluir/editar fornecedor da base (com chave_pix) — mesma coleção fornecedor_base.
import { atualizarFornecedorBase, criarFornecedorBase } from '@/services/pixFornecedor'

interface Props {
  lojaId: string
}

export default function FornecedorBase({ lojaId }: Props) {
  const { toast } = useToast()
  const { user, perfil, isAdmin } = useAuth()
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const podeAuditar = isFinanceiro

  const [competencia, setCompetencia] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
  )
  const [valores, setValores] = useState<RegistroValorCompleto[]>([])
  const [fornecedores, setFornecedores] = useState<RegistroFornecedorBase[]>([])
  const [carregando, setCarregando] = useState(false)
  const [dialogForm, setDialogForm] = useState(false)
  const [modalBaseAberto, setModalBaseAberto] = useState(false)
  const [editandoForn, setEditandoForn] = useState<RegistroFornecedorBase | null>(null)
  const [formForn, setFormForn] = useState({
    nome: '',
    contato: '',
    telefone: '',
    documento: '',
    chave_pix: '',
    observacao: '',
    ativo: true,
  })
  const [salvandoForn, setSalvandoForn] = useState(false)
  const [dialogValor, setDialogValor] = useState(false)
  const [editandoValor, setEditandoValor] = useState<RegistroValorCompleto | null>(null)
  const [formValor, setFormValor] = useState({
    data: new Date().toISOString().slice(0, 10),
    tipo: 'saida' as 'entrada' | 'saida',
    fornecedor_nome: '',
    valor: '',
  })
  const [salvandoValor, setSalvandoValor] = useState(false)
  const [processandoAuditoria, setProcessandoAuditoria] = useState<string | null>(null)
  const [valorParaAuditar, setValorParaAuditar] = useState<RegistroValorCompleto | null>(null)
  const [destinoAuditoria, setDestinoAuditoria] = useState<DestinoAuditoria | ''>('')
  const [mesesFechados, setMesesFechados] = useState<Set<string>>(new Set())
  const [processandoFechamento, setProcessandoFechamento] = useState(false)
  const [dialogFechamento, setDialogFechamento] = useState(false)
  const [mesFechamento, setMesFechamento] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
  )

  const carregar = useCallback(async () => {
    if (!lojaId) return
    setCarregando(true)
    const [vals, forns, fechadas] = await Promise.all([
      listarValoresConsolidados(lojaId),
      listarFornecedoresBase(lojaId),
      listarCompetenciasFechadas(lojaId, 'fornecedores'),
    ])
    setValores(vals)
    setFornecedores(forns)
    setMesesFechados(new Set(fechadas.map((c) => c.mes)))
    setCarregando(false)
  }, [lojaId])

  useEffect(() => {
    carregar()
  }, [carregar])

  const valoresCompetencia = useMemo(
    () => valores.filter((v) => v.mes === competencia),
    [valores, competencia],
  )

  const totalCompetencia = useMemo(
    () => valoresCompetencia.reduce((acc, v) => acc + (Number(v.valor) || 0), 0),
    [valoresCompetencia],
  )

  const lancamentosDe = (fornNome: string) => valores.filter((v) => v.fornecedor === fornNome)

  const fornecedorBloqueado = (fornNome: string) =>
    lancamentosDe(fornNome).some((v) => v.mes && mesesFechados.has(v.mes))

  const abrirNovoForn = () => {
    setEditandoForn(null)
    setFormForn({
      nome: '',
      contato: '',
      telefone: '',
      documento: '',
      chave_pix: '',
      observacao: '',
      ativo: true,
    })
    setDialogForm(true)
  }

  const abrirEdicaoForn = (f: RegistroFornecedorBase) => {
    if (fornecedorBloqueado(f.id)) {
      toast({
        title: 'Competência fechada',
        description:
          'Este fornecedor possui lançamentos em competência fechada. Solicite a reabertura ao Financeiro.',
        variant: 'destructive',
      })
      return
    }
    setEditandoForn(f)
    setFormForn({
      nome: f.nome,
      contato: f.contato || '',
      telefone: f.telefone || '',
      documento: f.documento || '',
      chave_pix: (f as any).chave_pix || '',
      observacao: f.observacao || '',
      ativo: f.ativo,
    })
    setDialogForm(true)
  }

  const salvarForn = async () => {
    if (!formForn.nome.trim()) {
      toast({ title: 'Informe o nome do fornecedor', variant: 'destructive' })
      return
    }
    setSalvandoForn(true)
    try {
      const dados = {
        nome: capitalizarTitulo(formForn.nome.trim()),
        contato: formForn.contato.trim(),
        telefone: formForn.telefone.trim(),
        documento: formForn.documento.trim(),
        chave_pix: formForn.chave_pix.trim(),
        observacao: formForn.observacao.trim(),
        ativo: formForn.ativo,
      }
      if (editandoForn) await atualizarFornecedorBase(editandoForn.id, dados)
      else await criarFornecedorBase(lojaId, dados)
      toast({ title: 'Fornecedor salvo' })
      setDialogForm(false)
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setSalvandoForn(false)
    }
  }

  const excluirForn = async (f: RegistroFornecedorBase) => {
    if (fornecedorBloqueado(f.id)) {
      toast({
        title: 'Competência fechada',
        description:
          'Este fornecedor possui lançamentos em competência fechada. Solicite a reabertura ao Financeiro.',
        variant: 'destructive',
      })
      return
    }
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
    setEditandoValor(null)
    setFormValor({
      data: new Date().toISOString().slice(0, 10),
      tipo: 'saida',
      fornecedor_nome: '',
      valor: '',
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
    const valor = Number(String(formValor.valor).replace(/\./g, '').replace(',', '.')) || 0
    setSalvandoValor(true)
    try {
      await salvarValorConsolidado(lojaId, editandoValor ? editandoValor.id : null, {
        mes: mesDaData,
        fornecedor: capitalizarTitulo(formValor.fornecedor_nome.trim()),
        categoria: '',
        valor,
        quantidade: 1,
        observacao: '',
        tipo: formValor.tipo,
        data: formValor.data,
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
    // Reabrir auditoria não pede destino; auditar abre diálogo com o seletor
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
    setDestinoAuditoria('')
    setValorParaAuditar(v)
  }

  const confirmarAuditoria = async () => {
    const v = valorParaAuditar
    if (!v) return
    setProcessandoAuditoria(v.id)
    try {
      await auditarValorConsolidado(v.id, user?.id, false, destinoAuditoria || null)
      toast({ title: 'Lançamento auditado' })
      setValorParaAuditar(null)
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
      await fecharCompetencia(lojaId, 'fornecedores', mesFechamento, user?.id)
      setMesesFechados((prev) => new Set(prev).add(mesFechamento))
      setDialogFechamento(false)
      toast({
        title: 'Competência fechada',
        description: `Mês ${mesFechamento.split('-')[1]}/${mesFechamento.split('-')[0]}: a loja não pode mais criar, editar ou excluir lançamentos.`,
      })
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

  const reabrirCompetenciaAgora = async (mes: string) => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode reabrir', variant: 'destructive' })
      return
    }
    try {
      await reabrirCompetencia(lojaId, 'fornecedores', mes)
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
            Lançamentos mensais por fornecedor, pagos em dinheiro — nascem como pago; auditoria e
            fechamento de competência pelo Financeiro.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
          <Button onClick={abrirNovoForn}>Novo Fornecedor</Button>
          <Button onClick={abrirNovoValor}>Novo Lançamento</Button>
        </div>
      </div>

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
            <p className="text-xs uppercase text-muted-foreground">Total da Competência</p>
            <p className="text-xl font-semibold">{formatarValorBR(totalCompetencia)}</p>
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

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fornecedor</TableHead>
              <TableHead>Contato</TableHead>
              <TableHead>Telefone</TableHead>
              <TableHead>Chave Pix</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Auditoria</TableHead>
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
            ) : fornecedores.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Nenhum fornecedor na base. Use Novo Fornecedor ou a Base de Fornecedores.
                </TableCell>
              </TableRow>
            ) : (
              fornecedores.map((f) => {
                const lancamentos = lancamentosDe(f.nome)
                const totalForn = lancamentos.reduce((acc, v) => acc + (Number(v.valor) || 0), 0)
                const naoAuditados = lancamentos.filter((v) => !v.auditado).length
                return (
                  <TableRow key={f.id}>
                    <TableCell>{f.nome}</TableCell>
                    <TableCell>{f.contato || '—'}</TableCell>
                    <TableCell>{f.telefone || '—'}</TableCell>
                    <TableCell>{(f as any).chave_pix || '—'}</TableCell>
                    <TableCell className="text-right">{formatarValorBR(totalForn)}</TableCell>
                    <TableCell>{lancamentos.length ? 'Pago' : 'Sem lançamentos'}</TableCell>
                    <TableCell>
                      {lancamentos.length
                        ? naoAuditados === 0
                          ? 'Auditada'
                          : `${naoAuditados} pendente(s)`
                        : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => abrirEdicaoForn(f)}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => excluirForn(f)}>
                        Excluir
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mês</TableHead>
              <TableHead>Fornecedor</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Auditoria</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregando ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Carregando...
                </TableCell>
              </TableRow>
            ) : valoresCompetencia.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Nenhum lançamento na competência. Use Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              valoresCompetencia.map((v) => {
                const bloqueado = mesesFechados.has(v.mes) && !isFinanceiro
                return (
                  <TableRow key={v.id}>
                    <TableCell>{v.mes}</TableCell>
                    <TableCell>{v.fornecedor}</TableCell>
                    <TableCell className="text-right">{formatarValorBR(v.valor)}</TableCell>
                    <TableCell>Pago</TableCell>
                    <TableCell>
                      {v.auditado
                        ? `Auditada em ${v.auditado_em ? formatarDataBR(v.auditado_em) : '—'}`
                        : 'Pendente'}
                    </TableCell>
                    <TableCell className="text-right">
                      {podeAuditar && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={processandoAuditoria === v.id}
                          onClick={() => alternarAuditoria(v)}
                        >
                          {v.auditado ? 'Desauditar' : 'Auditar'}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={bloqueado}
                        onClick={() => abrirEdicaoValor(v)}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={bloqueado}
                        onClick={() => excluirValor(v)}
                      >
                        Excluir
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogForm} onOpenChange={setDialogForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoForn ? 'Editar Fornecedor' : 'Novo Fornecedor'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="forn-nome">Nome</Label>
              <Input
                id="forn-nome"
                value={formForn.nome}
                onChange={(e) => setFormForn({ ...formForn, nome: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="forn-contato">Contato</Label>
              <Input
                id="forn-contato"
                value={formForn.contato}
                onChange={(e) => setFormForn({ ...formForn, contato: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="forn-telefone">Telefone</Label>
              <Input
                id="forn-telefone"
                type="tel"
                value={formForn.telefone}
                onChange={(e) => setFormForn({ ...formForn, telefone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="forn-documento">Documento (CNPJ/CPF)</Label>
              <Input
                id="forn-documento"
                value={formForn.documento}
                onChange={(e) => setFormForn({ ...formForn, documento: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="forn-chave-pix">Chave Pix</Label>
              <Input
                id="forn-chave-pix"
                value={formForn.chave_pix}
                onChange={(e) => setFormForn({ ...formForn, chave_pix: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="forn-observacao">Observação</Label>
              <Input
                id="forn-observacao"
                value={formForn.observacao}
                onChange={(e) => setFormForn({ ...formForn, observacao: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="forn-ativo"
                checked={formForn.ativo}
                onCheckedChange={(v) => setFormForn({ ...formForn, ativo: v === true })}
              />
              <Label htmlFor="forn-ativo">Fornecedor ativo</Label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogForm(false)}>
                Cancelar
              </Button>
              <Button onClick={salvarForn} disabled={salvandoForn}>
                {salvandoForn ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
              A loja não poderá criar, editar nem excluir lançamentos deste mês até a reabertura.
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

      {/* Auditoria Financeira — seletor de destino CANAIS/COZINHA (opcional) */}
      <Dialog
        open={Boolean(valorParaAuditar)}
        onOpenChange={(aberto) => !aberto && setValorParaAuditar(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Auditoria Financeira
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Confirme a auditoria do lançamento e, se quiser, escolha um destino fixo com rateio
              pronto.
            </DialogDescription>
          </DialogHeader>
          {valorParaAuditar && (
            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded border space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fornecedor:</span>
                  <strong className="text-slate-900">{valorParaAuditar.fornecedor}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Valor:</span>
                  <strong className="text-slate-900">
                    {formatarValorBR(valorParaAuditar.valor)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Data:</span>
                  <span className="text-slate-900">
                    {valorParaAuditar.data
                      ? formatarDataBR(valorParaAuditar.data)
                      : valorParaAuditar.mes}
                  </span>
                </div>
              </div>

              <div>
                <Label htmlFor="forn-destino-auditoria" className="text-xs font-semibold">
                  Destino da Auditoria (Opcional)
                </Label>
                <Select
                  value={destinoAuditoria}
                  onValueChange={(v) => setDestinoAuditoria((v || '') as DestinoAuditoria | '')}
                >
                  <SelectTrigger id="forn-destino-auditoria" className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Sem destino fixo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={'' as string} className="text-xs">
                      Sem destino fixo — usa a loja do lançamento
                    </SelectItem>
                    {DESTINOS_AUDITORIA.map((d) => (
                      <SelectItem key={d} value={d} className="text-xs">
                        {LABELS_DESTINO_AUDITORIA[d]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {destinoAuditoria && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {destinoAuditoria === 'CANAIS'
                      ? '100% do valor para a L02 (Canais).'
                      : '70% do valor para a L06 e 30% para a L11 (Cozinha).'}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setValorParaAuditar(null)}
                  disabled={Boolean(processandoAuditoria)}
                >
                  Cancelar
                </Button>
                <Button onClick={confirmarAuditoria} disabled={Boolean(processandoAuditoria)}>
                  {processandoAuditoria ? 'Auditando...' : 'Confirmar Auditoria'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ModalFornecedoresBase
        lojaId={lojaId}
        aberto={modalBaseAberto}
        onFechar={() => {
          setModalBaseAberto(false)
          carregar()
        }}
      />
    </div>
  )
}
