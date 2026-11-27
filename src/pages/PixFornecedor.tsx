/**
 * Pix Fornecedor (L06 e L11) — controle de pagamentos via PIX por fornecedor.
 * Importação XLSX (aba PIX) com preview antes de gravar, chave única loja+data+
 * fornecedor (importar 2x não duplica), grade com filtros por período/fornecedor/
 * status, totais no cabeçalho e cadastro/edição manual.
 * Evolução 0269: lançamento da loja nasce 'a pagar' (status_pagamento), auditoria
 * do Financeiro, marcar pago (individual/lote por seleção), colunas Status e
 * Auditoria, fechar/reabrir competência e Base de Fornecedores no cabeçalho.
 * Texto linear, sem badges.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import pb from '@/lib/pocketbase/client'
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
  auditarPix,
  desauditarPix,
  marcarPagoPix,
  marcarPagoLotePix,
  verificarCompetenciaFechada,
  fecharCompetencia,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  mesDeDataIso,
  STATUS_PIX,
  type RegistroPixCompleto,
  type LinhaPixImportada,
  type ResultadoImportacaoPix,
} from '@/services/pixFornecedor'
import {
  DESTINOS_AUDITORIA,
  LABELS_DESTINO_AUDITORIA,
  type DestinoAuditoria,
} from '@/services/destinoAuditoria'

interface Props {
  lojaId: string
}

interface LinhaPreview extends LinhaPixImportada {
  linha: number
  erro: string | null
}

export default function PixFornecedor({ lojaId }: Props) {
  const { toast } = useToast()
  const { user, perfil, isAdmin, can } = useAuth()
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const podeAuditar = isFinanceiro || can('pix_fornecedor', 'editar')
  const podeFechar = isFinanceiro

  const [registros, setRegistros] = useState<RegistroPixCompleto[]>([])
  const [fornecedoresBase, setFornecedoresBase] = useState<string[]>([])
  const [carregando, setCarregando] = useState(false)
  const [filtroFornecedor, setFiltroFornecedor] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('')
  const [filtroCompetencia, setFiltroCompetencia] = useState('')
  const [dialogImportar, setDialogImportar] = useState(false)
  const [preview, setPreview] = useState<LinhaPreview[]>([])
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [importando, setImportando] = useState(false)
  const [dialogForm, setDialogForm] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [registroParaAuditar, setRegistroParaAuditar] = useState<RegistroPixCompleto | null>(null)
  const [destinoAuditoria, setDestinoAuditoria] = useState<DestinoAuditoria | ''>('')
  const [auditando, setAuditando] = useState(false)
  const [form, setForm] = useState({
    data: '',
    fornecedor: '',
    chave_pix: '',
    valor: '',
    status: 'Pendente',
    descricao: '',
  })
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [processandoLote, setProcessandoLote] = useState(false)
  const [competenciaFechada, setCompetenciaFechada] = useState(false)
  const [modalBaseAberto, setModalBaseAberto] = useState(false)
  const [modalBaseModoNovo, setModalBaseModoNovo] = useState(false)
  const inputArquivo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    if (!lojaId) return
    setCarregando(true)
    const lista = await listarPix(lojaId, {
      fornecedor: filtroFornecedor && filtroFornecedor !== 'todos' ? filtroFornecedor : undefined,
      status: filtroStatus && filtroStatus !== 'todos' ? filtroStatus : undefined,
      // Competência mensal AAAA-MM organiza o histórico; lançamentos continuam por data diária.
      dataInicio: filtroCompetencia ? `${filtroCompetencia}-01` : undefined,
      dataFim: filtroCompetencia ? `${filtroCompetencia}-31` : undefined,
    })
    setRegistros(lista as RegistroPixCompleto[])
    setCarregando(false)
  }, [lojaId, filtroFornecedor, filtroStatus, filtroCompetencia])

  useEffect(() => {
    carregar()
  }, [carregar])

  useEffect(() => {
    if (!lojaId) return
    listarNomesFornecedoresBase(lojaId).then(setFornecedoresBase)
  }, [lojaId])

  // Competências fechadas da loja (bloqueio criar/editar/excluir/pagar)
  useEffect(() => {
    if (!lojaId) return
    listarCompetenciasFechadas(lojaId, 'pix_fornecedor').then((lista) => {
      setMesesFechados(new Set(lista.map((c) => c.mes)))
    })
  }, [lojaId])

  const [mesesFechados, setMesesFechados] = useState<Set<string>>(new Set())

  const filtrados = useMemo(() => {
    // a busca já vem filtrada do serviço; aqui só garante ordem
    return registros
  }, [registros])

  const totais = useMemo(() => calcularTotaisPix(filtrados), [filtrados])

  const selecionaveis = useMemo(() => {
    // só lançamentos a pagar entram na seleção (pagos não voltam para o lote)
    return filtrados.filter((r) => r.status_pagamento !== 'pago')
  }, [filtrados])

  const todosSelecionados =
    selecionaveis.length > 0 && selecionaveis.every((r) => selecionados.has(r.id))

  const alternarSelecao = (id: string) => {
    setSelecionados((prev) => {
      const novo = new Set(prev)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  const alternarTodos = () => {
    setSelecionados((prev) => {
      if (todosSelecionados) return new Set()
      return new Set(selecionaveis.map((r) => r.id))
    })
  }

  const algumNaoAuditado = useMemo(
    () => Array.from(selecionados).some((id) => !filtrados.find((r) => r.id === id)?.auditado),
    [selecionados, filtrados],
  )

  const avisoNaoAuditados = useMemo(() => {
    const naoAuditados = selecionaveis.filter((r) => selecionados.has(r.id) && !r.auditado)
    if (!naoAuditados.length) return ''
    return `${naoAuditados.length} lançamento(s) selecionado(s) ainda não auditado(s). Audite antes de pagar.`
  }, [selecionaveis, selecionados])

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
    // Bloqueio preventivo: alguma competência das linhas está fechada?
    for (const p of validas) {
      const mes = mesDeDataIso(p.data)
      if (mes && mesesFechados.has(mes)) {
        toast({
          title: 'Competência fechada',
          description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser criados. Solicite a reabertura ao Financeiro.`,
          variant: 'destructive',
        })
        return
      }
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

  const bloqueadoPara = (dataIso: string): boolean => {
    const mes = mesDeDataIso(dataIso)
    return Boolean(mes && mesesFechados.has(mes)) && !isFinanceiro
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

  const abrirEdicao = (r: RegistroPixCompleto) => {
    if (bloqueadoPara(r.data)) {
      const mes = mesDeDataIso(r.data)
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser editados. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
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
    if (bloqueadoPara(form.data)) {
      const mes = mesDeDataIso(form.data)
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser criados. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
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
        if (bloqueadoPara(linha.data)) {
          toast({ title: 'Competência fechada', variant: 'destructive' })
          return
        }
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

  const excluir = async (r: RegistroPixCompleto) => {
    if (bloqueadoPara(r.data)) {
      const mes = mesDeDataIso(r.data)
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser excluídos. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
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

  const auditar = async (r: RegistroPixCompleto) => {
    if (!podeAuditar) {
      toast({ title: 'Somente Financeiro/Admin pode auditar', variant: 'destructive' })
      return
    }
    // Reabrir auditoria não pede destino; auditar abre diálogo com o seletor
    if (r.auditado) {
      try {
        await desauditarPix(r.id)
        toast({ title: 'Auditoria removida' })
        carregar()
      } catch (e: any) {
        toast({
          title: 'Falha na auditoria',
          description: String(e?.message ?? e),
          variant: 'destructive',
        })
      }
      return
    }
    setDestinoAuditoria('')
    setRegistroParaAuditar(r)
  }

  const confirmarAuditoria = async () => {
    const r = registroParaAuditar
    if (!r) return
    setAuditando(true)
    try {
      await auditarPix(r.id, user?.id, false, destinoAuditoria || null)
      toast({ title: 'Lançamento auditado' })
      setRegistroParaAuditar(null)
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha na auditoria',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setAuditando(false)
    }
  }

  const marcarPagoIndividual = async (r: RegistroPixCompleto) => {
    if (bloqueadoPara(r.data)) {
      const mes = mesDeDataIso(r.data)
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser pagos. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    if (!r.auditado) {
      toast({
        title: 'Lançamento não auditado',
        description: 'Não é possível pagar um lançamento não auditado. Audite antes de pagar.',
        variant: 'destructive',
      })
      return
    }
    try {
      await marcarPagoPix(r.id, user?.id)
      toast({ title: 'Lançamento marcado como pago' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao marcar como pago',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const marcarPagoLote = async () => {
    if (!selecionados.size) {
      toast({ title: 'Selecione ao menos um lançamento', variant: 'destructive' })
      return
    }
    const selecionadosReg = filtrados.filter((r) => selecionados.has(r.id))
    const mesFechado = selecionadosReg.find((r) => bloqueadoPara(r.data))
    if (mesFechado) {
      const mes = mesDeDataIso(mesFechado.data)
      toast({
        title: 'Competência fechada',
        description: `Lançamentos de ${mes.split('-')[1]}/${mes.split('-')[0]} desta loja não podem mais ser pagos. Solicite a reabertura ao Financeiro.`,
        variant: 'destructive',
      })
      return
    }
    if (algumNaoAuditado) {
      toast({
        title: 'Há lançamentos não auditados na seleção',
        description: avisoNaoAuditados || 'Audite antes de pagar.',
        variant: 'destructive',
      })
      return
    }
    setProcessandoLote(true)
    try {
      await marcarPagoLotePix(Array.from(selecionados), user?.id)
      toast({
        title: `${selecionados.size} lançamento(s) marcado(s) como pago`,
      })
      setSelecionados(new Set())
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha no pagamento em lote',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setProcessandoLote(false)
    }
  }

  const fecharCompetenciaAtual = async () => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode fechar a competência', variant: 'destructive' })
      return
    }
    // Competência alvo = filtro selecionado (AAAA-MM) ou, sem filtro, o mês corrente.
    const mes = filtroCompetencia || new Date().toISOString().slice(0, 10).slice(0, 7)
    try {
      await fecharCompetencia(lojaId, 'pix_fornecedor', mes, user?.id)
      setMesesFechados((prev) => new Set(prev).add(mes))
      toast({
        title: 'Competência fechada',
        description: `Mês ${mes.split('-')[1]}/${mes.split('-')[0]}: a loja não pode mais criar, editar, excluir ou pagar lançamentos.`,
      })
    } catch (e: any) {
      toast({
        title: 'Falha ao fechar competência',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const reabrirCompetenciaAtual = async (mes: string) => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode reabrir', variant: 'destructive' })
      return
    }
    try {
      await reabrirCompetencia(lojaId, 'pix_fornecedor', mes)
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
          <h2 className="text-lg font-semibold uppercase">Pix Fornecedor</h2>
          <p className="text-sm text-muted-foreground">
            Controle de pagamentos via pix por fornecedor — importação por planilha ou cadastro
            manual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isFinanceiro && (
            <>
              <Button variant="outline" onClick={fecharCompetenciaAtual}>
                Fechar Competência
              </Button>
              {mesesFechados.size > 0 && (
                <Select onValueChange={(mes) => reabrirCompetenciaAtual(mes)}>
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
          <Button
            variant="outline"
            onClick={() => {
              setModalBaseModoNovo(true)
              setModalBaseAberto(true)
            }}
          >
            Novo Fornecedor
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setModalBaseModoNovo(false)
              setModalBaseAberto(true)
            }}
          >
            Base de Fornecedores
          </Button>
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
          <Label htmlFor="filtro-competencia-pix">Competência</Label>
          <Input
            id="filtro-competencia-pix"
            type="month"
            value={filtroCompetencia}
            onChange={(e) => setFiltroCompetencia(e.target.value)}
            aria-label="Competência (mês)"
          />
        </div>
        {(filtroFornecedor && filtroFornecedor !== 'todos') ||
        (filtroStatus && filtroStatus !== 'todos') ||
        filtroCompetencia ? (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltroFornecedor('')
              setFiltroStatus('')
              setFiltroCompetencia('')
            }}
          >
            Limpar Filtros
          </Button>
        ) : null}
      </div>

      {selecionados.size > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={marcarPagoLote} disabled={processandoLote}>
            {processandoLote
              ? 'Marcando...'
              : `Marcar como pago (${selecionados.size} selecionado(s))`}
          </Button>
          {algumNaoAuditado && (
            <p className="text-sm text-destructive">
              {avisoNaoAuditados ||
                'Há lançamentos não auditados na seleção. Audite antes de pagar.'}
            </p>
          )}
          <Button variant="ghost" onClick={() => setSelecionados(new Set())}>
            Limpar seleção
          </Button>
        </div>
      )}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Selecionar todos"
                  checked={selecionaveis.length > 0 && todosSelecionados}
                  disabled={selecionaveis.length === 0}
                  onCheckedChange={alternarTodos}
                />
              </TableHead>
              <TableHead>Data</TableHead>
              <TableHead>Fornecedor</TableHead>
              <TableHead>Chave Pix</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Auditoria</TableHead>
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
            ) : filtrados.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Nenhum lançamento encontrado. Use Importar Planilha ou Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              filtrados.map((r) => {
                const pago = r.status_pagamento === 'pago'
                const bloqueado = bloqueadoPara(r.data)
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={`Selecionar lançamento de ${r.fornecedor_nome} em ${formatarDataBR(r.data)}`}
                        checked={selecionados.has(r.id)}
                        disabled={pago}
                        onCheckedChange={() => alternarSelecao(r.id)}
                      />
                    </TableCell>
                    <TableCell>{formatarDataBR(r.data)}</TableCell>
                    <TableCell>{r.fornecedor_nome}</TableCell>
                    <TableCell>{r.chave_pix}</TableCell>
                    <TableCell>{r.descricao}</TableCell>
                    <TableCell className="text-right">{formatarValorBR(r.valor)}</TableCell>
                    <TableCell>
                      {pago ? `Pago em ${formatarDataBR(r.pago_em || '')}` : 'A pagar'}
                    </TableCell>
                    <TableCell>
                      {r.auditado
                        ? `Auditada em ${formatarDataBR(r.auditado_em || '')}`
                        : 'Pendente'}
                    </TableCell>
                    <TableCell className="text-right">
                      {podeAuditar && (
                        <Button variant="ghost" size="sm" onClick={() => auditar(r)}>
                          {r.auditado ? 'Desauditar' : 'Auditar'}
                        </Button>
                      )}
                      {!pago && (
                        <Button variant="ghost" size="sm" onClick={() => marcarPagoIndividual(r)}>
                          Marcar pago
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => abrirEdicao(r)}
                        disabled={bloqueado}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => excluir(r)}
                        disabled={bloqueado}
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

      {/* Auditoria Financeira — seletor de destino CANAIS/COZINHA (opcional) */}
      <Dialog
        open={Boolean(registroParaAuditar)}
        onOpenChange={(aberto) => !aberto && setRegistroParaAuditar(null)}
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
          {registroParaAuditar && (
            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded border space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fornecedor:</span>
                  <strong className="text-slate-900">{registroParaAuditar.fornecedor_nome}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Valor:</span>
                  <strong className="text-slate-900">
                    {formatarValorBR(registroParaAuditar.valor)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Data:</span>
                  <span className="text-slate-900">{formatarDataBR(registroParaAuditar.data)}</span>
                </div>
              </div>

              <div>
                <Label htmlFor="pix-destino-auditoria" className="text-xs font-semibold">
                  Destino da Auditoria (Opcional)
                </Label>
                <Select
                  value={destinoAuditoria}
                  onValueChange={(v) => setDestinoAuditoria((v || '') as DestinoAuditoria | '')}
                >
                  <SelectTrigger id="pix-destino-auditoria" className="h-8 text-xs mt-1">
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

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRegistroParaAuditar(null)}
                  disabled={auditando}
                >
                  Cancelar
                </Button>
                <Button size="sm" onClick={confirmarAuditoria} disabled={auditando}>
                  {auditando ? 'Auditando...' : 'Confirmar Auditoria'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ModalFornecedoresBase
        lojaId={lojaId}
        aberto={modalBaseAberto}
        modoNovo={modalBaseModoNovo}
        onFechar={() => {
          setModalBaseAberto(false)
          setModalBaseModoNovo(false)
          listarNomesFornecedoresBase(lojaId).then(setFornecedoresBase)
        }}
      />
    </div>
  )
}
