// Página Salários Mensais — Financeiro/Admin
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatarMoeda } from '@/lib/formatters'
import pb from '@/lib/pocketbase/client'
import type { SalarioMensalItem, StatusPagamentoExibicao, RubricaSalarios } from '@/types/salarios'
import { RUBRICAS_SALARIOS, montarDespesasLinha } from '@/types/salarios'
import {
  atualizarSalarioMensal,
  criarSalarioMensal,
  excluirSalarioMensal,
  importarSalariosMensal,
  listarSalariosMensal,
  type LinhaImportacaoSalarios,
} from '@/services/salariosMensalService'
import {
  calcularPagamento,
  calcularDespesa,
  parsePlanilhaSalarios,
} from '@/services/salariosImportParser'
import { salvarLancamentoDespesa } from '@/services/despesas'
import { LinhaSalario, rubricaLabel } from './salariosMensalLinha'
import {
  competênciaDe,
  últimoDiaDoMês,
  mesAtual,
  normalizarChave,
  rótuloLoja,
  SEM_LOJA,
  type LojaOpcao,
} from './salariosMensalUtil'

const ID_IDEMPOTENTE = 'salarios_mensal'

export default function SalariosMensal() {
  const { toast } = useToast()

  const [mesFiltro, setMesFiltro] = useState<string>(mesAtual())
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [lojas, setLojas] = useState<LojaOpcao[]>([])
  const [itens, setItens] = useState<SalarioMensalItem[]>([])
  const [carregando, setCarregando] = useState(true)
  const [importando, setImportando] = useState(false)
  const [lancando, setLancando] = useState(false)
  const arquivoRef = useRef<HTMLInputElement>(null)

  const carregarLojas = useCallback(async () => {
    try {
      const recs = await pb
        .collection('lojas')
        .getFullList<{ id: string; codigo: string; nome: string }>({
          sort: 'codigo',
        })
      setLojas(recs.map((l) => ({ id: l.id, codigo: l.codigo, nome: l.nome })))
    } catch {
      toast({
        title: 'Erro ao carregar lojas',
        description: 'Não foi possível listar as lojas para os filtros.',
        variant: 'destructive',
      })
    }
  }, [toast])

  const recarregar = useCallback(
    async (mes: string) => {
      setCarregando(true)
      try {
        const lista = await listarSalariosMensal(mes)
        setItens(lista)
      } catch (e: any) {
        toast({
          title: 'Erro ao carregar salários',
          description: e?.message || 'Falha ao consultar a coleção salarios_mensal.',
          variant: 'destructive',
        })
        setItens([])
      } finally {
        setCarregando(false)
      }
    },
    [toast],
  )

  useEffect(() => {
    carregarLojas()
  }, [carregarLojas])

  useEffect(() => {
    recarregar(mesFiltro)
  }, [mesFiltro, recarregar])

  // ===== filtro de loja e agrupamento por loja de REGISTRO =====
  const opçõesLoja = useMemo(() => {
    const mapa = new Map<string, LojaOpcao>()
    itens.forEach((i) => {
      const ch = normalizarChave(i.registro_loja)
      if (ch && !mapa.has(ch)) mapa.set(ch, { id: ch, codigo: i.registro_loja, nome: '' })
    })
    lojas.forEach((l) => {
      const ch = normalizarChave(l.codigo)
      if (ch && mapa.has(ch)) mapa.set(ch, { id: ch, codigo: l.codigo, nome: l.nome })
    })
    return Array.from(mapa.values()).sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'))
  }, [itens, lojas])

  const itensFiltrados = useMemo(
    () =>
      lojaFiltro === 'todas'
        ? itens
        : itens.filter((i) => normalizarChave(i.registro_loja) === lojaFiltro),
    [itens, lojaFiltro],
  )

  const grupos = useMemo(() => {
    const mapa = new Map<string, SalarioMensalItem[]>()
    itensFiltrados.forEach((i) => {
      const ch = normalizarChave(i.registro_loja)
      if (!mapa.has(ch)) mapa.set(ch, [])
      mapa.get(ch)!.push(i)
    })
    return Array.from(mapa.entries()).map(([chave, lista]) => ({
      chave,
      lojaOpcao: opçõesLoja.find((o) => o.id === chave),
      lista,
    }))
  }, [itensFiltrados, opçõesLoja])

  const acumularRubricas = (acc: Record<RubricaSalarios, number>, i: SalarioMensalItem) => {
    acc['Salários'] += i.pagamento || 0
    acc['Vale Transporte'] += i.vale_transporte || 0
    acc['Alimentação'] += (i.cred_pingo || 0) + (i.alimentacao || 0)
    acc['Aux Combustível'] += i.combustivel || 0
    acc['13º Salário'] += i.decimo_terceiro || 0
  }

  const totaisPorRubrica = useMemo(() => {
    const acc: Record<RubricaSalarios, number> = {
      Salários: 0,
      'Vale Transporte': 0,
      Alimentação: 0,
      'Aux Combustível': 0,
      '13º Salário': 0,
    }
    itensFiltrados.forEach((i) => acumularRubricas(acc, i))
    Object.keys(acc).forEach((k) => {
      acc[k as RubricaSalarios] = Number(acc[k as RubricaSalarios].toFixed(2))
    })
    return acc
  }, [itensFiltrados])

  const totalDespesa = useMemo(
    () => Number(itensFiltrados.reduce((s, i) => s + calcularDespesa(i), 0).toFixed(2)),
    [itensFiltrados],
  )

  const lojasRateio = useMemo(() => {
    const lista: { cod: string; num: number }[] = []
    lojas.forEach((l) => {
      const m = /^l\s*(\d{1,2})$/.exec(normalizarChave(l.codigo))
      if (m) lista.push({ cod: l.codigo.trim(), num: Number(m[1]) })
    })
    return lista.sort((a, b) => a.num - b.num).map((x) => x.cod)
  }, [lojas])

  const pendentesLançamento = useMemo(
    () => itensFiltrados.filter((i) => !i.despesa_lancada),
    [itensFiltrados],
  )

  // ===== upload =====
  const aoEscolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportando(true)
    try {
      const buffer = await file.arrayBuffer()
      const { mes, linhas } = parsePlanilhaSalarios(buffer)
      const res = await importarSalariosMensal(linhas as LinhaImportacaoSalarios[])
      toast({
        title: 'Planilha importada',
        description: `Competência ${competênciaDe(mes)}: ${res.criados} novos, ${res.atualizados} atualizados, ${res.removidos} removidos.`,
      })
      if (mes !== mesFiltro) setMesFiltro(mes)
      else await recarregar(mes)
    } catch (err: any) {
      toast({
        title: 'Erro ao importar planilha',
        description: err?.message || 'Falha ao ler o arquivo.',
        variant: 'destructive',
      })
    } finally {
      setImportando(false)
      if (arquivoRef.current) arquivoRef.current.value = ''
    }
  }

  // ===== edição (pagamento / status / rateio) =====
  const aplicarAtualização = (atualizado: SalarioMensalItem) => {
    setItens((prev) => prev.map((i) => (i.id === atualizado.id ? atualizado : i)))
  }

  const salvarPagamento = async (item: SalarioMensalItem, novoPagamento: number) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, {
        pagamento: Number(novoPagamento.toFixed(2)),
      })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar pagamento',
        description: e?.message || 'Não foi possível gravar o pagamento.',
        variant: 'destructive',
      })
    }
  }

  const recalcularPagamento = async (item: SalarioMensalItem) => {
    const calculado = calcularPagamento(item)
    await salvarPagamento(item, calculado)
    toast({
      title: 'Pagamento recalculado',
      description: `Fórmula aplicada: líquido + por fora + comissões − vales = ${formatarMoeda(calculado)}.`,
    })
  }

  const mudarStatus = async (item: SalarioMensalItem, novo: StatusPagamentoExibicao) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { status_pagamento: novo })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao mudar status',
        description: e?.message || 'Não foi possível gravar o status.',
        variant: 'destructive',
      })
    }
  }

  const mudarRateio = async (item: SalarioMensalItem, novo: boolean) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { ratear_retaguarda: novo })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar rateio',
        description: e?.message || 'Não foi possível gravar o rateio.',
        variant: 'destructive',
      })
    }
  }

  const excluir = async (item: SalarioMensalItem) => {
    try {
      await excluirSalarioMensal(item.id)
      setItens((prev) => prev.filter((i) => i.id !== item.id))
      toast({ title: 'Linha excluída', description: `${item.nome} removido do mês.` })
    } catch (e: any) {
      toast({
        title: 'Erro ao excluir',
        description: e?.message || 'Não foi possível excluir a linha.',
        variant: 'destructive',
      })
    }
  }

  // ===== lançamento manual =====
  const [manualAberto, setManualAberto] = useState(false)
  const [manualNome, setManualNome] = useState('')
  const [manualRegistro, setManualRegistro] = useState('')
  const [manualAtuante, setManualAtuante] = useState('')
  const [manualSalvando, setManualSalvando] = useState(false)
  const camposIniciais: Record<string, string> = {
    salario_liquido: '',
    por_fora: '',
    comissoes: '',
    vales: '',
    adiantamento: '',
    decimo_terceiro: '',
    vale_transporte: '',
    cred_pingo: '',
    alimentacao: '',
    combustivel: '',
  }
  const [manualCampos, setManualCampos] = useState(camposIniciais)

  const salvarManual = async () => {
    const num = (s: string) => {
      const n = parseFloat(
        String(s || '')
          .replace(/\./g, '')
          .replace(',', '.'),
      )
      return Number.isFinite(n) ? n : 0
    }
    const c = manualCampos
    const base = {
      mes_pagto: mesFiltro,
      registro_loja: manualRegistro.trim(),
      loja_atuante: manualAtuante.trim() || manualRegistro.trim(),
      nome: manualNome.trim(),
      salario_liquido: num(c.salario_liquido),
      por_fora: num(c.por_fora),
      comissoes: num(c.comissoes),
      vales: num(c.vales),
      adiantamento: num(c.adiantamento),
      decimo_terceiro: num(c.decimo_terceiro),
      vale_transporte: num(c.vale_transporte),
      cred_pingo: num(c.cred_pingo),
      alimentacao: num(c.alimentacao),
      combustivel: num(c.combustivel),
    }
    if (!base.nome) {
      toast({ title: 'Nome obrigatório', description: 'Informe o nome do colaborador.' })
      return
    }
    setManualSalvando(true)
    try {
      const criado = await criarSalarioMensal({
        ...base,
        pagamento: calcularPagamento(base),
        status_pagamento: 'Pendente',
        ratear_retaguarda: false,
        despesa_lancada: false,
      } as any)
      setItens((prev) => [...prev, criado])
      setManualAberto(false)
      toast({
        title: 'Lançamento manual gravado',
        description: `${criado.nome} em ${competênciaDe(mesFiltro)}.`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao gravar',
        description: e?.message || 'Não foi possível gravar o lançamento manual.',
        variant: 'destructive',
      })
    } finally {
      setManualSalvando(false)
    }
  }

  // ===== lançar despesas do mês =====
  const buscarIdGrupoFuncionários = async (): Promise<string | undefined> => {
    try {
      const recs = await pb
        .collection('despesas_grupos')
        .getFullList<{ id: string; nome: string }>()
      const alvo = recs.find((g) => normalizarChave(g.nome) === 'funcionarios')
      return alvo?.id
    } catch {
      return undefined
    }
  }

  const mapaLojasPorCódigo = async (): Promise<Map<string, string>> => {
    const mapa = new Map<string, string>()
    try {
      const recs = await pb
        .collection('lojas')
        .getFullList<{ id: string; codigo: string; apelidos?: string[] }>({ sort: 'codigo' })
      const codigosEsc = ['escritorio', 'esc', 'retaguarda', 'ret', 'matriz']
      recs.forEach((l) => {
        mapa.set(normalizarChave(l.codigo), l.id)
        ;(l.apelidos || []).forEach((a) => mapa.set(normalizarChave(a), l.id))
        if (codigosEsc.includes(normalizarChave(l.codigo))) {
          codigosEsc.forEach((k) => mapa.set(k, l.id))
        }
      })
    } catch {
      /* segue sem mapa completo */
    }
    return mapa
  }

  const localizarLançamento = async (obsIdem: string): Promise<{ id: string } | null> => {
    try {
      const recs = await pb.collection('despesas_lancamentos').getList(1, 1, {
        filter: pb.filter('observacao = {:obs}', { obs: obsIdem }),
      })
      return recs.items.length > 0 ? { id: recs.items[0].id } : null
    } catch {
      return null
    }
  }

  const lancarDespesas = async () => {
    setLancando(true)
    let ok = 0
    let jáLançados = 0
    const erros: string[] = []
    try {
      const [idGrupo, mapaLoja] = await Promise.all([
        buscarIdGrupoFuncionários(),
        mapaLojasPorCódigo(),
      ])
      const dataLanc = últimoDiaDoMês(mesFiltro)
      const usuarioId = pb.authStore.record?.id || pb.authStore.model?.id || ''
      const usuarioNome = (pb.authStore.record as any)?.name || 'Usuário'
      const linhas = new Map<string, number>()
      itensFiltrados.forEach((it) => {
        montarDespesasLinha(it, lojasRateio).forEach((l) => {
          const k = `${l.loja}||${l.rubrica}`
          linhas.set(k, (linhas.get(k) || 0) + l.valor)
        })
      })
      for (const [chave, valor] of linhas) {
        const sep = chave.indexOf('||')
        const lojaCod = chave.slice(0, sep)
        const rubrica = chave.slice(sep + 2)
        if (!valor) continue
        const lojaId = mapaLoja.get(normalizarChave(lojaCod))
        if (!lojaId) {
          erros.push(`Loja "${lojaCod}" não encontrada no cadastro`)
          continue
        }
        const descNome = `Salários ${rubricaLabel(rubrica as RubricaSalarios)} — ${competênciaDe(mesFiltro)}`
        const obsIdem = `${ID_IDEMPOTENTE}|${mesFiltro}|${lojaCod}|${rubrica}`
        try {
          const existente = await localizarLançamento(obsIdem)
          await salvarLancamentoDespesa({
            id: existente?.id,
            tipo: 'despesa',
            classificacao: 'Despesa',
            loja_id: lojaId,
            data: dataLanc,
            competencia: competênciaDe(mesFiltro),
            grupo_id: idGrupo,
            fornecedor_id: undefined,
            fornecedor_nome: descNome,
            valor: Number(valor.toFixed(2)),
            observacao: obsIdem,
            qtd_parcelas: 1,
            usuario_id: usuarioId,
            usuario_nome: usuarioNome,
            motivo_auditoria: existente
              ? 'Reclique — atualização do lançamento de salários'
              : undefined,
          } as any)
          ok++
        } catch (e: any) {
          erros.push(`${lojaCod}/${rubrica}: ${e?.message || 'erro'}`)
        }
      }
      const agoraIso = new Date().toISOString()
      const aMarcar = itensFiltrados.filter((it) => !it.despesa_lancada)
      jáLançados = itensFiltrados.length - aMarcar.length
      await Promise.all(
        aMarcar.map((it) =>
          atualizarSalarioMensal(it.id, {
            despesa_lancada: true,
            despesa_lancada_em: agoraIso,
          } as any).catch(() => undefined),
        ),
      )
      setItens((prev) =>
        prev.map((i) =>
          i.despesa_lancada ? i : { ...i, despesa_lancada: true, despesa_lancada_em: agoraIso },
        ),
      )
      toast({
        title: erros.length ? 'Lançamento com pendências' : 'Despesas do mês lançadas',
        description: `${ok} lançamento(s) gravado(s) em /despesas; ${jáLançados} já constavam como lançados (competência ${competênciaDe(mesFiltro)}).${erros.length ? ` Erros: ${erros.slice(0, 3).join('; ')}` : ''}`,
        variant: erros.length ? 'destructive' : undefined,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao lançar despesas',
        description: e?.message || 'Falha geral no lançamento.',
        variant: 'destructive',
      })
    } finally {
      setLancando(false)
    }
  }

  return (
    <div className="min-h-dvh bg-slate-50 p-4 md:p-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Salários Mensais</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Pagamentos por loja de registro, despesa por loja atuante e lançamento em despesas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="filtro-mes" className="text-xs text-slate-600 whitespace-nowrap">
                Mês
              </Label>
              <Input
                id="filtro-mes"
                type="month"
                value={mesFiltro}
                onChange={(e) => setMesFiltro(e.target.value)}
                className="h-8 w-[150px] text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="filtro-loja" className="text-xs text-slate-600 whitespace-nowrap">
                Loja
              </Label>
              <Select value={lojaFiltro} onValueChange={setLojaFiltro}>
                <SelectTrigger id="filtro-loja" className="h-8 w-[190px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as lojas</SelectItem>
                  {opçõesLoja.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {rótuloLoja(o, o.codigo)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <input
              ref={arquivoRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={aoEscolherArquivo}
              aria-label="Planilha de salários"
            />
            <Button
              size="sm"
              onClick={() => arquivoRef.current?.click()}
              disabled={importando}
              className="h-8 text-xs"
            >
              {importando ? 'Importando…' : 'Importar planilha'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setManualAberto(true)}
              className="h-8 text-xs"
            >
              Lançamento manual
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={lancarDespesas}
              disabled={lancando || itensFiltrados.length === 0}
              className="h-8 text-xs"
            >
              {lancando
                ? 'Lançando…'
                : pendentesLançamento.length > 0
                  ? `Lançar despesas do mês (${pendentesLançamento.length})`
                  : 'Reprocessar despesas do mês'}
            </Button>
          </div>
        </div>

        {carregando ? (
          <p className="text-sm text-slate-500 py-8 text-center">Carregando salários…</p>
        ) : itens.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-slate-500">
              Nenhum lançamento para {competênciaDe(mesFiltro)}. Importe a planilha ou faça um
              lançamento manual.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            {grupos.map((g) => {
              const totaisGrupo: Record<RubricaSalarios, number> = {
                Salários: 0,
                'Vale Transporte': 0,
                Alimentação: 0,
                'Aux Combustível': 0,
                '13º Salário': 0,
              }
              let despesaGrupo = 0
              g.lista.forEach((i) => {
                acumularRubricas(totaisGrupo, i)
                despesaGrupo += calcularDespesa(i)
              })
              return (
                <Card key={g.chave}>
                  <CardContent className="p-0">
                    <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-100/70">
                      <h2 className="text-sm font-bold text-slate-800">
                        {rótuloLoja(g.lojaOpcao, g.chave)}
                      </h2>
                      <p className="text-xs text-slate-600">
                        Despesa do grupo: {formatarMoeda(Number(despesaGrupo.toFixed(2)))}
                      </p>
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">Colaborador</TableHead>
                          <TableHead className="text-xs">Loja atuante</TableHead>
                          <TableHead className="text-xs text-right">Líquido</TableHead>
                          <TableHead className="text-xs text-right">Por fora</TableHead>
                          <TableHead className="text-xs text-right">Comissões</TableHead>
                          <TableHead className="text-xs text-right">Vales</TableHead>
                          <TableHead className="text-xs text-right">13º</TableHead>
                          <TableHead className="text-xs text-right">VT</TableHead>
                          <TableHead className="text-xs text-right">Cred Pingo</TableHead>
                          <TableHead className="text-xs text-right">Alimentação</TableHead>
                          <TableHead className="text-xs text-right">Combustível</TableHead>
                          <TableHead className="text-xs text-right">Pagamento</TableHead>
                          <TableHead className="text-xs">Status</TableHead>
                          <TableHead className="text-xs text-right">Despesa</TableHead>
                          <TableHead className="text-xs">Rateio retaguarda</TableHead>
                          <TableHead className="text-xs text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {g.lista.map((item) => (
                          <LinhaSalario
                            key={item.id}
                            item={item}
                            lojasRateio={lojasRateio}
                            onSalvarPagamento={salvarPagamento}
                            onRecalcular={recalcularPagamento}
                            onMudarStatus={mudarStatus}
                            onMudarRateio={mudarRateio}
                            onExcluir={excluir}
                          />
                        ))}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="bg-slate-100/70">
                          <TableCell className="text-xs font-bold" colSpan={2}>
                            Total {rótuloLoja(g.lojaOpcao, g.chave)}
                          </TableCell>
                          {RUBRICAS_SALARIOS.map((r) => (
                            <TableCell key={r} className="text-xs text-right font-bold">
                              {formatarMoeda(totaisGrupo[r])}
                            </TableCell>
                          ))}
                          <TableCell className="text-xs" />
                          <TableCell className="text-xs text-right font-bold">
                            {formatarMoeda(Number(despesaGrupo.toFixed(2)))}
                          </TableCell>
                          <TableCell className="text-xs" colSpan={2} />
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </CardContent>
                </Card>
              )
            })}

            <Card>
              <CardContent className="p-4">
                <h2 className="text-sm font-bold text-slate-800 mb-2">Totais gerais por rubrica</h2>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                  {RUBRICAS_SALARIOS.map((r) => (
                    <div key={r} className="border rounded p-2 bg-white">
                      <p className="text-slate-500">{rubricaLabel(r)}</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {formatarMoeda(totaisPorRubrica[r])}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-slate-700 mt-3">
                  Despesa total do mês: {formatarMoeda(totalDespesa)}
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <Dialog open={manualAberto} onOpenChange={setManualAberto}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lançamento manual</DialogTitle>
            <DialogDescription>
              Competência {competênciaDe(mesFiltro)}. Pagamento = líquido + por fora + comissões −
              vales.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label htmlFor="manual-nome">Nome</Label>
              <Input
                id="manual-nome"
                value={manualNome}
                onChange={(e) => setManualNome(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="manual-registro">Loja de registro</Label>
              <Input
                id="manual-registro"
                value={manualRegistro}
                onChange={(e) => setManualRegistro(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="manual-atuante">Loja atuante</Label>
              <Input
                id="manual-atuante"
                value={manualAtuante}
                onChange={(e) => setManualAtuante(e.target.value)}
                autoComplete="off"
                placeholder="Se vazio, usa a loja de registro"
              />
            </div>
            {(
              [
                ['salario_liquido', 'Líquido'],
                ['por_fora', 'Por fora'],
                ['comissoes', 'Comissões'],
                ['vales', 'Vales'],
                ['adiantamento', 'Adiantamento'],
                ['decimo_terceiro', '13º Salário'],
                ['vale_transporte', 'Vale Transporte'],
                ['cred_pingo', 'Cred Pingo'],
                ['alimentacao', 'Alimentação'],
                ['combustivel', 'Combustível'],
              ] as const
            ).map(([campo, rótulo]) => (
              <div key={campo} className="space-y-1">
                <Label htmlFor={`manual-${campo}`}>{rótulo}</Label>
                <Input
                  id={`manual-${campo}`}
                  inputMode="decimal"
                  value={manualCampos[campo]}
                  onChange={(e) =>
                    setManualCampos((prev) => ({ ...prev, [campo]: e.target.value }))
                  }
                  autoComplete="off"
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={salvarManual} disabled={manualSalvando}>
              {manualSalvando ? 'Gravando…' : 'Gravar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
