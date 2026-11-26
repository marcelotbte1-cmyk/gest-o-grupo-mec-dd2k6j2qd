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
import ModalFornecedoresBase from '@/components/pixFornecedor/ModalFornecedoresBase'
import {
  listarValoresConsolidados,
  listarFornecedoresBase,
  criarFornecedorBase,
  atualizarFornecedorBase,
  excluirFornecedorBase,
  auditarValorConsolidado,
  desauditarValorConsolidado,
  verificarCompetenciaFechada,
  fecharCompetencia,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  formatarValorBR,
  type RegistroFornecedorValorConsolidado,
  type RegistroFornecedorBase,
} from '@/services/fornecedorBase'

interface Props {
  lojaId: string
}

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export default function FornecedorBase({ lojaId }: Props) {
  const { toast } = useToast()
  const { user, perfil, isAdmin } = useAuth()
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const podeAuditar = isFinanceiro

  const [ano, setAno] = useState(new Date().getFullYear())
  const [valores, setValores] = useState<RegistroFornecedorValorConsolidado[]>([])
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
  const [editandoValor, setEditandoValor] = useState<RegistroFornecedorValorConsolidado | null>(
    null,
  )
  const [formValor, setFormValor] = useState({
    mes: String(new Date().getMonth() + 1).padStart(2, '0'),
    fornecedor_nome: '',
    valor: '',
    auditado: false,
  })
  const [salvandoValor, setSalvandoValor] = useState(false)
  const [processandoAuditoria, setProcessandoAuditoria] = useState<string | null>(null)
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
      listarValoresConsolidados(lojaId, ano),
      listarFornecedoresBase(lojaId),
      listarCompetenciasFechadas(lojaId, 'fornecedores'),
    ])
    setValores(vals)
    setFornecedores(forns)
    setMesesFechados(new Set(fechadas.map((c) => c.mes)))
    setCarregando(false)
  }, [lojaId, ano])

  useEffect(() => {
    carregar()
  }, [carregar])

  const meses = useMemo(() => {
    const atual = new Date().getFullYear()
    const lista: { mes: string; nome: string; fechado: boolean }[] = []
    for (let m = 1; m <= 12; m++) {
      const comp = `${ano}-${String(m).padStart(2, '0')}`
      lista.push({ mes: comp, nome: MESES[m - 1], fechado: mesesFechados.has(comp) })
    }
    return lista
  }, [ano, mesesFechados])

  const totalAno = useMemo(
    () => valores.reduce((acc, v) => acc + (Number(v.valor) || 0), 0),
    [valores],
  )

  const valorDe = (fornId: string, mes: string) =>
    valores.find((v) => v.fornecedor_id === fornId && v.mes === mes)

  const lancamentosDe = (fornId: string) => valores.filter((v) => v.fornecedor_id === fornId)

  const fornecedorBloqueado = (fornId: string) =>
    lancamentosDe(fornId).some((v) => v.mes && mesesFechados.has(v.mes))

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
      mes: `${ano}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
      fornecedor_nome: '',
      valor: '',
      auditado: false,
    })
    setDialogValor(true)
  }

  const abrirEdicaoValor = (v: RegistroFornecedorValorConsolidado) => {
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
      mes: v.mes,
      fornecedor_nome: v.fornecedor_nome,
      valor: String(v.valor ?? ''),
      auditado: v.auditado ?? false,
    })
    setDialogValor(true)
  }

  const salvarValor = async () => {
    if (!formValor.mes || !formValor.fornecedor_nome.trim()) {
      toast({ title: 'Informe mês e fornecedor', variant: 'destructive' })
      return
    }
    if (mesesFechados.has(formValor.mes) && !isFinanceiro) {
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${formValor.mes.split('-')[1]}/${formValor.mes.split('-')[0]} desta loja não podem mais ser criados. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    const valor = Number(String(formValor.valor).replace(/\./g, '').replace(',', '.')) || 0
    setSalvandoValor(true)
    try {
      if (editandoValor) {
        await atualizarValorConsolidado(editandoValor.id, {
          mes: formValor.mes,
          fornecedor_nome: capitalizarTitulo(formValor.fornecedor_nome.trim()),
          valor,
          auditado: formValor.auditado,
          auditado_por: user?.id,
        })
      } else {
        await criarValorConsolidado(lojaId, {
          mes: formValor.mes,
          fornecedor_nome: capitalizarTitulo(formValor.fornecedor_nome.trim()),
          valor,
          auditado: formValor.auditado,
          auditado_por: user?.id,
        })
      }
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

  const excluirValor = async (v: RegistroFornecedorValorConsolidado) => {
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

  const alternarAuditoria = async (v: RegistroFornecedorValorConsolidado) => {
    if (!podeAuditar) {
      toast({ title: 'Somente Financeiro/Admin pode auditar', variant: 'destructive' })
      return
    }
    setProcessandoAuditoria(v.id)
    try {
      if (v.auditado) await desauditarValorConsolidado(v.id)
      else await auditarValorConsolidado(v.id, user?.id)
      toast({ title: v.auditado ? 'Auditoria removida' : 'Lançamento auditado' })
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
            <p className="text-xs uppercase text-muted-foreground">Ano</p>
            <Input
              type="number"
              value={ano}
              min={2000}
              max={2100}
              onChange={(e) => setAno(Number(e.target.value) || new Date().getFullYear())}
              className="w-28"
              aria-label="Ano"
            />
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Total do Ano</p>
            <p className="text-xl font-semibold">{formatarValorBR(totalAno)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Fornecedores</p>
            <p className="text-xl font-semibold">{fornecedores.length}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">Lançamentos</p>
            <p className="text-xl font-semibold">{valores.length}</p>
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
              <TableHead className="text-right">Total do Ano</TableHead>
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
                const lancamentos = lancamentosDe(f.id)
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
            ) : valores.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Nenhum lançamento em {ano}. Use Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              valores.map((v) => {
                const bloqueado = mesesFechados.has(v.mes) && !isFinanceiro
                return (
                  <TableRow key={v.id}>
                    <TableCell>{v.mes}</TableCell>
                    <TableCell>{v.fornecedor_nome}</TableCell>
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
              <Label htmlFor="valor-mes">Mês</Label>
              <Input
                id="valor-mes"
                type="month"
                value={formValor.mes}
                onChange={(e) => setFormValor({ ...formValor, mes: e.target.value })}
              />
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
