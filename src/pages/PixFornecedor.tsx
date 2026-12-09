/**
 * Pix Fornecedor (L06 e L11) — controle de pagamentos via PIX por fornecedor.
 * Grade com cabeçalho ordenável (Data, Fornecedor, Chave Pix, Descrição, Valor,
 * Status), filtros por fornecedor/status/competência/semana, totais no
 * cabeçalho e cadastro/edição manual.
 * Evolução 0269: lançamento da loja nasce 'a pagar' (status_pagamento), auditoria
 * do Financeiro, marcar pago (individual/lote por seleção), colunas Status e
 * Auditoria, fechar/reabrir competência e Base de Fornecedores no cabeçalho.
 * Evolução 0283: marcar como pago NÃO exige auditoria — o Financeiro paga
 * semanalmente e audita no fim do mês, quando chegam os comprovantes.
 * Evolução 0284: filtro de status por Pago/A pagar (status_pagamento), auditoria
 * direta sem diálogo de destino (CMV cai na loja do lançamento) e seletor de
 * loja visível ao Financeiro/Admin (auditar por loja escolhida).
 * Evolução duplicidade: erro de índice único (loja+data+fornecedor) mostra aviso
 * claro 'Já existe um lançamento Pix para este fornecedor nesta data' em vez de
 * 'Falha ao salvar' — o registro anterior não se perdeu; botão Salvar fica
 * desabilitado com spinner durante a gravação (sem duplo clique) e o modal
 * avisa antes de salvar quando fornecedor+data já têm registro na loja.
 * Evolução separação de controles: a tela PIX PERDE o livro e o conceito de
 * saldo — PIX não tem entrada, é somente saída para o Financeiro agendar o PIX
 * semanal. Cabeçalho com quatro cartões de totais (Total Geral, Pago, Pendente,
 * Lançamentos) lidos de pix_fornecedor (calcularTotaisPix), sem coluna de
 * saldo e sem calcularLivroCaixaLoja (o livro fica só na tela Fornecedor).
 * Ganha filtro por SEMANA (domingo–sábado) que filtra a grade e os totais por
 * data, além dos filtros de Fornecedor, Status e Competência.
 * Texto linear, sem badges.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { Loader2 } from 'lucide-react'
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
import { CartoesResumoPix, AvisoPixFornecedor } from '@/components/pixFornecedor/CartoesResumoLivro'
import {
  fecharCompetenciaComCmv,
  listarFornecedoresBase as listarFornecedoresBaseUnico,
} from '@/services/fornecedorBase'
import {
  listarPix,
  upsertPix,
  excluirPix,
  buscarExistentePix,
  normalizarData,
  formatarDataBR,
  formatarValorBR,
  calcularTotaisPix,
  resolverFornecedorId,
  auditarPix,
  desauditarPix,
  marcarPagoPix,
  marcarPagoLotePix,
  fecharCompetencia,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  mesDeDataIso,
  STATUS_PIX,
  type RegistroPixCompleto,
} from '@/services/pixFornecedor'
interface Props {
  lojaId: string
}

export default function PixFornecedor({ lojaId }: Props) {
  const { toast } = useToast()
  const { user, perfil, isAdmin, can, lojaAtiva, lojasAutorizadas } = useAuth()
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const podeAuditar = isFinanceiro || can('pix_fornecedor', 'editar')

  // Seletor interno de loja para quem acessa mais de uma loja (Financeiro/Admin):
  // listagem, importação, lançamento, marcação de pago e fechamento passam a
  // respeitar a loja escolhida. Lista APENAS lojas com o módulo (L06 e L11).
  // Começa na loja ativa do seletor global; a escolha local nunca é revertida
  // (só acompanha o seletor global quando ele muda de valor — padrão 0.0.813).
  const lojasComModulo = useMemo(
    () => lojasAutorizadas.filter((l) => l.modulo_fornecedor === true || l.id === lojaAtiva?.id),
    [lojasAutorizadas, lojaAtiva?.id],
  )
  const [lojaSelecionada, setLojaSelecionada] = useState('')
  const ultimaLojaGlobalRef = useRef(lojaAtiva?.id || '')
  useEffect(() => {
    if (!lojasComModulo.length) return
    if ((lojaAtiva?.id || '') !== ultimaLojaGlobalRef.current) {
      // O seletor global mudou: acompanha (o usuário escolheu outra loja lá).
      ultimaLojaGlobalRef.current = lojaAtiva?.id || ''
      setLojaSelecionada(lojaAtiva?.id || '')
      return
    }
    // Primeira carga ou loja global sem módulo: fixa na ativa se ainda não há escolha.
    setLojaSelecionada((atual) =>
      atual && lojasComModulo.some((l) => l.id === atual)
        ? atual
        : lojaAtiva?.id && lojasComModulo.some((l) => l.id === lojaAtiva.id)
          ? lojaAtiva.id
          : lojasComModulo[0].id,
    )
  }, [lojaAtiva?.id, lojasComModulo])
  const lojaEfetiva = lojaSelecionada || lojaAtiva?.id || lojaId
  const mostrarSeletorLoja = isFinanceiro && lojasComModulo.length > 1

  const [registros, setRegistros] = useState<RegistroPixCompleto[]>([])
  const [fornecedoresBase, setFornecedoresBase] = useState<string[]>([])
  const [carregando, setCarregando] = useState(false)
  // Semana selecionada (domingo–sábado) no formato AAAA-MM-DD do domingo.
  const [filtroSemana, setFiltroSemana] = useState('')
  const [filtroFornecedor, setFiltroFornecedor] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('')
  const [filtroCompetencia, setFiltroCompetencia] = useState('')
  // Competência do livro: filtro selecionado ou, sem filtro, o mês corrente.
  const competenciaEfetiva =
    filtroCompetencia ||
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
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
  // Verificação prévia de duplicidade no modal: enquanto fornecedor e data da
  // nova linha já existirem nesta loja, avisa antes de salvar (o índice único
  // do banco continua sendo a última barreira).
  const [, setChecandoDuplicidade] = useState(false)
  const checagemId = useRef(0)
  useEffect(() => {
    if (editandoId || !dialogForm || !lojaEfetiva || !form.data || !form.fornecedor) {
      setAvisoDuplicidade(false)
      return
    }
    const id = ++checagemId.current
    setChecandoDuplicidade(true)
    const timer = setTimeout(() => {
      buscarExistentePix(
        lojaEfetiva,
        normalizarData(form.data),
        capitalizarTitulo(form.fornecedor.trim()),
      )
        .then((existente) => {
          if (checagemId.current === id) setAvisoDuplicidade(Boolean(existente))
        })
        .catch(() => {
          if (checagemId.current === id) setAvisoDuplicidade(false)
        })
        .finally(() => {
          if (checagemId.current === id) setChecandoDuplicidade(false)
        })
    }, 250)
    return () => clearTimeout(timer)
  }, [editandoId, dialogForm, lojaEfetiva, form.data, form.fornecedor])
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [processandoLote, setProcessandoLote] = useState(false)
  const [modalBaseAberto, setModalBaseAberto] = useState(false)
  const [modalBaseModoNovo, setModalBaseModoNovo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [avisoDuplicidade, setAvisoDuplicidade] = useState(false)
  const [dialogFechamento, setDialogFechamento] = useState(false)
  const [mesFechamento, setMesFechamento] = useState('')
  const [processandoFechamento, setProcessandoFechamento] = useState(false)
  const [mesesFechados, setMesesFechados] = useState<Set<string>>(new Set())

  // Ordenação do cabeçalho da grade: coluna ativa + direção (asc/desc).
  const [ordem, setOrdem] = useState<{ col: ColunaOrdemPix; dir: 'asc' | 'desc' } | null>(null)

  const alternarOrdem = (col: ColunaOrdemPix) => {
    setOrdem((atual) =>
      atual?.col === col
        ? atual.dir === 'asc'
          ? { col, dir: 'desc' }
          : null
        : { col, dir: 'asc' },
    )
  }

  const linhasOrdenadas = useMemo(() => {
    if (!ordem) return filtrados
    const fator = ordem.dir === 'asc' ? 1 : -1
    const copia = [...filtrados]
    copia.sort((a, b) => {
      switch (ordem.col) {
        case 'data':
          return a.data.localeCompare(b.data) * fator
        case 'fornecedor':
          return (a.fornecedor_nome || '').localeCompare(b.fornecedor_nome || '', 'pt-BR') * fator
        case 'chave_pix':
          return (a.chave_pix || '').localeCompare(b.chave_pix || '', 'pt-BR') * fator
        case 'descricao':
          return (a.descricao || '').localeCompare(b.descricao || '', 'pt-BR') * fator
        case 'valor':
          return ((a.valor ?? 0) - (b.valor ?? 0)) * fator
        case 'status':
          return (a.status || '').localeCompare(b.status || '', 'pt-BR') * fator
        default:
          return 0
      }
    })
    return copia
  }, [filtrados, ordem])

  /** Cabeçalho clicável: alterna asc → desc → neutro e mostra o indicador. */
  const cabecalhoOrdenavel = (col: ColunaOrdemPix, label: string, alinharDireita = false) => {
    const ativo = ordem?.col === col
    const Icone = ativo ? (ordem.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <TableHead className={alinharDireita ? 'text-right' : undefined}>
        <button
          type="button"
          onClick={() => alternarOrdem(col)}
          aria-label={`Ordenar por ${label}`}
          className={`inline-flex items-center gap-1 uppercase text-xs font-medium ${
            ativo ? 'text-foreground' : 'text-muted-foreground'
          } hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
        >
          {label}
          <Icone className="h-3 w-3" aria-hidden="true" />
        </button>
      </TableHead>
    )
  }

  const carregar = useCallback(async () => {
    if (!lojaEfetiva) return
    setCarregando(true)
    const lista = await listarPix(lojaEfetiva, {
      fornecedor: filtroFornecedor && filtroFornecedor !== 'todos' ? filtroFornecedor : undefined,
      statusPagamento:
        filtroStatus && filtroStatus !== 'todos'
          ? filtroStatus === 'Pago'
            ? 'pago'
            : 'a_pagar'
          : undefined,
      // Competência mensal AAAA-MM organiza o histórico; lançamentos continuam por data diária.
      dataInicio: filtroCompetencia ? `${filtroCompetencia}-01` : undefined,
      dataFim: filtroCompetencia ? `${filtroCompetencia}-31` : undefined,
    })
    setRegistros(lista as RegistroPixCompleto[])
    setCarregando(false)
  }, [lojaEfetiva, filtroFornecedor, filtroStatus, filtroCompetencia])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Nomes da base ÚNICA de fornecedores (L06+L11, sem filtro de loja) — alimenta
  // o filtro da grade e o select do lançamento. Só ativos entram.
  const recarregarNomesBase = useCallback(async () => {
    const base = await listarFornecedoresBaseUnico(lojaEfetiva)
    const nomes = base
      .filter((f) => f.ativo)
      .map((f) => f.nome)
      .filter(Boolean)
    setFornecedoresBase(Array.from(new Set(nomes)).sort((a, b) => a.localeCompare(b, 'pt-BR')))
  }, [lojaEfetiva])

  useEffect(() => {
    if (!lojaEfetiva) return
    recarregarNomesBase()
  }, [lojaEfetiva, recarregarNomesBase])

  // Competências fechadas da loja efetiva (bloqueio criar/editar/excluir/pagar)
  useEffect(() => {
    if (!lojaEfetiva) return
    listarCompetenciasFechadas(lojaEfetiva, 'pix_fornecedor').then((lista) => {
      setMesesFechados(new Set(lista.map((c) => c.mes)))
    })
  }, [lojaEfetiva])

  // Domingo da semana (AAAA-MM-DD) a que a data pertence — semana de domingo
  // a sábado, base do filtro por semana.
  const domingoDaSemana = (dataIso: string): string => {
    const d = new Date(`${dataIso}T12:00:00`)
    if (Number.isNaN(d.getTime())) return ''
    d.setDate(d.getDate() - d.getDay())
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`
  }

  const filtrados = useMemo(() => {
    // a busca já vem filtrada do serviço; aqui aplica o filtro de semana
    if (!filtroSemana) return registros
    return registros.filter((r) => domingoDaSemana(r.data) === filtroSemana)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registros, filtroSemana])

  const totais = useMemo(() => calcularTotaisPix(filtrados), [filtrados])

  // Semanas disponíveis (domingo–sábado) a partir das datas dos registros.
  const opcoesSemanas = useMemo(() => {
    const semanas = new Set<string>()
    for (const r of registros) {
      const dom = domingoDaSemana(r.data)
      if (dom) semanas.add(dom)
    }
    return Array.from(semanas).sort((a, b) => b.localeCompare(a))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registros])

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
        const existente = await buscarExistentePix(lojaEfetiva, p.data, p.fornecedor)
        const tipo = await upsertPix(lojaEfetiva, p, existente)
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
    recarregarNomesBase()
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
    setSalvando(true)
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
        rec.set('fornecedor_id', await resolverFornecedorId(lojaEfetiva, linha.fornecedor))
        await pb.collection('pix_fornecedor').update(rec.id, rec.export())
      } else {
        const existente = await buscarExistentePix(lojaEfetiva, linha.data, linha.fornecedor)
        if (existente) {
          toast({
            title: 'Já existe lançamento deste fornecedor nesta data',
            variant: 'destructive',
          })
          return
        }
        await upsertPix(lojaEfetiva, linha, null)
      }
      setDialogForm(false)
      toast({ title: 'Lançamento salvo' })
      carregar()
    } catch (e: any) {
      // Índice único loja+data+fornecedor recusou a gravação: o lançamento
      // anterior já existe e NÃO se perdeu — aviso claro, sem 'Falha ao salvar'.
      const status = Number(e?.status ?? e?.response?.status ?? 0)
      const mensagem = String(e?.message ?? e ?? '')
      const eDuplicidade =
        status === 400 && /unique|already exists|duplicate|fornecedor_nome|chave/i.test(mensagem)
      if (!editandoId && eDuplicidade) {
        setAvisoDuplicidade(true)
        toast({
          title: 'Já existe um lançamento Pix para este fornecedor nesta data',
          description:
            'O lançamento anterior continua salvo. Abra-o em Editar se precisar alterar.',
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Falha ao salvar',
          description: mensagem,
          variant: 'destructive',
        })
      }
    } finally {
      setSalvando(false)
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
    // Auditar direto, sem diálogo: o CMV cai na loja do lançamento
    try {
      await auditarPix(r.id, user?.id, false, null)
      toast({ title: 'Lançamento auditado' })
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha na auditoria',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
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

  const fecharCompetenciaAgora = async () => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode fechar a competência', variant: 'destructive' })
      return
    }
    const mes = mesFechamento || competenciaEfetiva
    setProcessandoFechamento(true)
    try {
      // 1) Lançamentos PIX pendentes do mês vão para o CMV da loja (auditoria
      //    com competência fechada; despesa classificada na loja do lançamento).
      const todos = await listarPix(lojaEfetiva)
      const pendentes = todos.filter(
        (r: RegistroPixCompleto) => !r.auditado && mesDeDataIso(r.data) === mes,
      )
      let auditadosPix = 0
      let falhasPix = 0
      for (const r of pendentes) {
        try {
          await auditarPix(r.id, user?.id, true, null)
          auditadosPix += 1
        } catch {
          falhasPix += 1
        }
      }
      // 2) Fechamento com CMV: audita as saídas pendentes do módulo Fornecedor
      //    (lança no CMV da loja) e grava a competência do módulo fornecedores.
      const resultado = await fecharCompetenciaComCmv(lojaEfetiva, mes, user?.id)
      // 3) Trava também o módulo PIX (reabrir/listar usam 'pix_fornecedor').
      await fecharCompetencia(lojaEfetiva, 'pix_fornecedor', mes, user?.id)
      setMesesFechados((prev) => new Set(prev).add(mes))
      setDialogFechamento(false)
      const auditados = auditadosPix + resultado.auditados
      const falhas = falhasPix + resultado.falhas
      toast({
        title: 'Competência fechada',
        description: `Mês ${mes.split('-')[1]}/${mes.split('-')[0]}: ${auditados} lançamento(s) lançado(s) no CMV da loja${
          falhas ? `, ${falhas} com falha` : ''
        }. A loja não pode mais criar, editar, excluir ou pagar lançamentos.`,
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

  const reabrirCompetenciaAtual = async (mes: string) => {
    if (!isFinanceiro) {
      toast({ title: 'Somente Financeiro/Admin pode reabrir', variant: 'destructive' })
      return
    }
    try {
      await reabrirCompetencia(lojaEfetiva, 'pix_fornecedor', mes)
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
            Controle de pagamentos via pix por fornecedor — cadastro manual com filtro por
            competência e semana.
          </p>
          {mostrarSeletorLoja && (
            <div className="mt-2 flex items-center gap-2">
              <Label
                htmlFor="fornecedor-loja-pix"
                className="text-xs uppercase text-muted-foreground"
              >
                Loja
              </Label>
              <Select value={lojaEfetiva} onValueChange={setLojaSelecionada}>
                <SelectTrigger
                  id="fornecedor-loja-pix"
                  className="w-44"
                  aria-label="Selecionar loja"
                >
                  <SelectValue placeholder="Loja" />
                </SelectTrigger>
                <SelectContent>
                  {lojasComModulo.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo}
                      {l.nome ? ` — ${l.nome}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {isFinanceiro && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setMesFechamento(competenciaEfetiva)
                  setDialogFechamento(true)
                }}
              >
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
          <Button onClick={abrirNovo}>Novo Lançamento</Button>
        </div>
      </div>

      <CartoesResumoPix totais={totais} />

      <AvisoPixFornecedor />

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
              <SelectItem value="Pago">Pago</SelectItem>
              <SelectItem value="A pagar">A pagar</SelectItem>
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
        <div className="w-44">
          <Label htmlFor="filtro-semana-pix">Semana</Label>
          <Select
            value={filtroSemana || 'todas'}
            onValueChange={(v) => setFiltroSemana(v === 'todas' ? '' : v)}
          >
            <SelectTrigger id="filtro-semana-pix">
              <SelectValue placeholder="Todas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas</SelectItem>
              {opcoesSemanas.map((dom) => {
                const sab = new Date(`${dom}T12:00:00`)
                sab.setDate(sab.getDate() + 6)
                const sabIso = `${sab.getFullYear()}-${String(sab.getMonth() + 1).padStart(2, '0')}-${String(sab.getDate()).padStart(2, '0')}`
                return (
                  <SelectItem key={dom} value={dom}>
                    {formatarDataBR(dom)} – {formatarDataBR(sabIso)}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </div>
        {(filtroFornecedor && filtroFornecedor !== 'todos') ||
        (filtroStatus && filtroStatus !== 'todos') ||
        filtroCompetencia ||
        filtroSemana ? (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltroFornecedor('')
              setFiltroStatus('')
              setFiltroCompetencia('')
              setFiltroSemana('')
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
              {cabecalhoOrdenavel('data', 'Data')}
              {cabecalhoOrdenavel('fornecedor', 'Fornecedor')}
              {cabecalhoOrdenavel('chave_pix', 'Chave Pix')}
              {cabecalhoOrdenavel('descricao', 'Descrição')}
              {cabecalhoOrdenavel('valor', 'Valor', true)}
              {cabecalhoOrdenavel('status', 'Status')}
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
            ) : linhasOrdenadas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Nenhum lançamento encontrado. Use Novo Lançamento.
                </TableCell>
              </TableRow>
            ) : (
              linhasOrdenadas.map((r) => {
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
            {!editandoId && avisoDuplicidade && (
              <p className="text-sm text-destructive" role="alert">
                Já existe um lançamento Pix para este fornecedor nesta data. Revise a data ou o
                fornecedor antes de salvar.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogForm(false)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={salvarForm} disabled={salvando}>
                {salvando ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:hidden"
                      aria-hidden="true"
                    />
                    Salvando...
                  </>
                ) : (
                  'Salvar'
                )}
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
              <Label htmlFor="pix-fechamento-mes">Mês a fechar</Label>
              <Input
                id="pix-fechamento-mes"
                type="month"
                value={mesFechamento}
                onChange={(e) => setMesFechamento(e.target.value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Os lançamentos PIX ainda não auditados do mês vão para o CMV da loja (despesa do mês
              na DRE) e a loja não poderá criar, editar, excluir nem pagar lançamentos deste mês até
              a reabertura.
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

      {lojaEfetiva && (
        <ModalFornecedoresBase
          lojaId={lojaEfetiva}
          aberto={modalBaseAberto && !!lojaEfetiva}
          modoNovo={modalBaseModoNovo}
          onFechar={() => {
            setModalBaseAberto(false)
            setModalBaseModoNovo(false)
            recarregarNomesBase()
          }}
        />
      )}
    </div>
  )
}
