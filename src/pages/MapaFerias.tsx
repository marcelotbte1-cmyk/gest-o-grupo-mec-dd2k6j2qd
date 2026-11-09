import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Palmtree, AlertTriangle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Cargo, FeriasPeriodo, Loja } from '@/types'
import { listAllFeriasPeriodos, listCargos } from '@/services/rh'

interface ItemFeriasMapa {
  periodoId: string
  numeroPeriodo: number // 1, 2 ou 3
  inicio: string
  fim: string
  dias: number
  necessitaRevisaoManual?: boolean
  historicoMigracao?: string
  abonoDias?: number
  abonoData?: string
}

import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'

export const MapaFerias: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, lojasAutorizadas, can, isAdmin } = useAuth()
  const { toast } = useToast()

  const [periodos, setPeriodos] = useState<FeriasPeriodo[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [loading, setLoading] = useState(true)

  // Controle de Mês/Ano do Mapa
  const hoje = new Date()
  const [mesAtual, setMesAtual] = useFiltroPersistente<number>(
    'rh_mapa_ferias',
    'mes',
    hoje.getMonth(),
  )
  const [anoAtual, setAnoAtual] = useFiltroPersistente<number>(
    'rh_mapa_ferias',
    'ano',
    hoje.getFullYear(),
  )

  // Filtros
  const [filtroLoja, setFiltroLoja] = useFiltroPersistente<string>(
    'rh_mapa_ferias',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || 'all',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && filtroLoja === 'all') {
      setFiltroLoja(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, filtroLoja, setFiltroLoja])
  const [filtroCargo, setFiltroCargo] = useFiltroPersistente<string>(
    'rh_mapa_ferias',
    'cargo',
    'all',
  )

  const nomesMeses = [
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

  const carregarDados = async () => {
    try {
      setLoading(true)
      const [allPeriodos, listaLojas, listaCargos] = await Promise.all([
        listAllFeriasPeriodos(),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listCargos(),
      ])
      setPeriodos(allPeriodos)
      setLojas(listaLojas)
      setCargos(listaCargos)
    } catch (err: any) {
      console.error('Erro ao carregar mapa de férias:', err)
      toast({
        title: 'Erro ao carregar mapa de férias',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  const retrocederMes = () => {
    if (mesAtual === 0) {
      setMesAtual(11)
      setAnoAtual(anoAtual - 1)
    } else {
      setMesAtual(mesAtual - 1)
    }
  }

  const avancarMes = () => {
    if (mesAtual === 11) {
      setMesAtual(0)
      setAnoAtual(anoAtual + 1)
    } else {
      setMesAtual(mesAtual + 1)
    }
  }

  // Dias do mês selecionado
  const diasNoMes = new Date(anoAtual, mesAtual + 1, 0).getDate()

  // Obter dias de início e fim do mês
  const inicioMesStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-01`
  const fimMesStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`

  // Extrair todos os períodos (1, 2 e 3) de cada período aquisitivo que se sobrepõem ao mês
  const periodosMapeadosPorColaborador = new Map<
    string,
    { colab: any; items: ItemFeriasMapa[]; temRevisaoManual: boolean }
  >()

  for (const p of periodos) {
    const colab = p.expand?.colaborador_id
    if (!colab) continue

    if (filtroLoja !== 'all' && colab.loja_atuante_id !== filtroLoja) {
      continue
    }
    if (filtroCargo !== 'all' && colab.cargo_id !== filtroCargo) {
      continue
    }

    const checarEAdicionar = (inicio?: string, fim?: string, dias?: number, num: number = 1) => {
      if (!inicio || !fim) return
      const iStr = inicio.split('T')[0].split(' ')[0]
      const fStr = fim.split('T')[0].split(' ')[0]

      if (iStr <= fimMesStr && fStr >= inicioMesStr) {
        if (!periodosMapeadosPorColaborador.has(colab.id)) {
          periodosMapeadosPorColaborador.set(colab.id, {
            colab,
            items: [],
            temRevisaoManual: !!p.necessita_revisao_manual,
          })
        }
        const entry = periodosMapeadosPorColaborador.get(colab.id)!
        if (p.necessita_revisao_manual) {
          entry.temRevisaoManual = true
        }
        entry.items.push({
          periodoId: p.id,
          numeroPeriodo: num,
          inicio: iStr,
          fim: fStr,
          dias: dias || 0,
          necessitaRevisaoManual: p.necessita_revisao_manual,
          historicoMigracao: p.historico_migracao,
          abonoDias: p.abono_pecuniario_dias,
          abonoData: p.abono_pecuniario_data,
        })
      }
    }

    checarEAdicionar(p.periodo1_inicio, p.periodo1_fim, p.periodo1_dias, 1)
    checarEAdicionar(p.periodo2_inicio, p.periodo2_fim, p.periodo2_dias, 2)
    checarEAdicionar(p.periodo3_inicio, p.periodo3_fim, p.periodo3_dias, 3)
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const soData = d.split('T')[0].split(' ')[0]
      const [ano, mes, dia] = soData.split('-')
      if (ano && mes && dia) return `${dia}/${mes}/${ano}`
      return new Date(d).toLocaleDateString('pt-BR')
    } catch (_) {
      return d
    }
  }

  const diasArray = Array.from({ length: diasNoMes }, (_, i) => i + 1)

  const temPermissaoMapa = isAdmin || can('mapa_ferias', 'visualizar')

  if (!temPermissaoMapa) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-slate-300" />
        <h2 className="text-lg font-bold text-slate-800">Acesso Restrito</h2>
        <p className="text-sm text-slate-500 max-w-md">
          Você não possui permissão para visualizar o Mapa de Férias.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-amber-600" />
            Mapa de Férias — Grupo MeC
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Calendário visual dos até 3 períodos de férias por período aquisitivo, com sinalização
            de registros que necessitam de revisão manual.
          </p>
        </div>

        {/* Seletor de Mês e Ano */}
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={retrocederMes} className="h-8 w-8">
            <ChevronLeft className="w-4 h-4" />
          </Button>

          <div className="px-3 py-1 bg-amber-50 border border-amber-300 rounded-md font-semibold text-xs text-amber-900 min-w-[140px] text-center">
            {nomesMeses[mesAtual]} / {anoAtual}
          </div>

          <Button variant="outline" size="icon" onClick={avancarMes} className="h-8 w-8">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Legenda e Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-4 text-xs flex-wrap">
              <span className="font-semibold text-slate-700">Legenda de Períodos:</span>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-600 inline-block" />
                <span className="text-slate-600">1º Período de Férias</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-sky-500 inline-block" />
                <span className="text-slate-600">2º Período de Férias</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-500 inline-block" />
                <span className="text-slate-600">3º Período de Férias</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-red-500 inline-block" />
                <span className="text-red-700 font-semibold">Necessita Revisão Manual</span>
              </div>
            </div>

            <div className="text-xs text-slate-500">
              Colaboradores com férias no mês:{' '}
              <strong className="text-slate-900 font-mono">
                {periodosMapeadosPorColaborador.size}
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Filtrar por Loja</Label>
              <Select value={filtroLoja} onValueChange={setFiltroLoja}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="all">Todas as Lojas</SelectItem>}
                  {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Filtrar por Cargo</Label>
              <Select value={filtroCargo} onValueChange={setFiltroCargo}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todos os Cargos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Cargos</SelectItem>
                  {cargos.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grade Visual / Calendário do Mês */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Escala Mensal de Férias — {nomesMeses[mesAtual]} {anoAtual}
          </CardTitle>
          <span className="text-[11px] text-slate-500">{diasNoMes} dias no mês</span>
        </CardHeader>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              Carregando calendário de férias...
            </div>
          ) : periodosMapeadosPorColaborador.size === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs space-y-2">
              <Palmtree className="w-8 h-8 text-slate-300 mx-auto" />
              <p>
                Nenhum período de férias registrado para {nomesMeses[mesAtual]} de {anoAtual} com os
                filtros atuais.
              </p>
              <Link to="/rh/ferias">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs mt-2 border-amber-300 text-amber-800"
                >
                  Cadastrar ou Editar Férias
                </Button>
              </Link>
            </div>
          ) : (
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="p-2 text-left w-56 sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                    Colaborador / Cargo
                  </th>
                  <th className="p-2 text-left w-20 border-r border-slate-200">Loja</th>
                  {diasArray.map((dia) => {
                    const dataDia = new Date(anoAtual, mesAtual, dia)
                    const diaSemana = dataDia.getDay() // 0 = Domingo
                    const isFimDeSemana = diaSemana === 0 || diaSemana === 6
                    return (
                      <th
                        key={dia}
                        className={`p-1 text-center min-w-[24px] font-mono text-[10px] ${
                          isFimDeSemana ? 'bg-slate-100 text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {dia}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Array.from(periodosMapeadosPorColaborador.values()).map(
                  ({ colab, items, temRevisaoManual }) => (
                    <tr key={colab.id} className="hover:bg-slate-50/50">
                      <td className="p-2 font-medium text-slate-900 sticky left-0 bg-white z-10 border-r border-slate-200">
                        <Link
                          to={`/rh/colaboradores/${colab.id}`}
                          className="hover:text-amber-600 hover:underline block truncate max-w-[210px]"
                          title={colab.nome_completo}
                        >
                          {colab.nome_completo}
                        </Link>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                            {colab.expand?.cargo_id?.nome || 'Geral'}
                          </span>
                          {temRevisaoManual && (
                            <span
                              className="text-[10px] text-red-600 font-medium"
                              title="Período migrado que necessita revisão manual"
                            >
                              (Revisão)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2 text-slate-600 font-mono border-r border-slate-200">
                        {colab.expand?.loja_atuante_id?.codigo || '-'}
                      </td>

                      {/* Células de cada dia do mês */}
                      {diasArray.map((dia) => {
                        const dataDiaStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

                        let numP = 0
                        let revManual = false

                        for (const it of items) {
                          if (dataDiaStr >= it.inicio && dataDiaStr <= it.fim) {
                            numP = it.numeroPeriodo
                            if (it.necessitaRevisaoManual) revManual = true
                            break
                          }
                        }

                        let cellClass = ''
                        let char = ''
                        let titleTip = ''

                        if (numP === 1) {
                          cellClass = revManual
                            ? 'bg-red-500 text-white font-bold'
                            : 'bg-emerald-600 text-white font-bold'
                          char = 'P1'
                          titleTip = `1º Período de férias ${revManual ? '(Necessita revisão)' : ''}`
                        } else if (numP === 2) {
                          cellClass = revManual
                            ? 'bg-red-500 text-white font-bold'
                            : 'bg-sky-500 text-white font-bold'
                          char = 'P2'
                          titleTip = `2º Período de férias ${revManual ? '(Necessita revisão)' : ''}`
                        } else if (numP === 3) {
                          cellClass = revManual
                            ? 'bg-red-500 text-white font-bold'
                            : 'bg-amber-500 text-white font-bold'
                          char = 'P3'
                          titleTip = `3º Período de férias ${revManual ? '(Necessita revisão)' : ''}`
                        }

                        return (
                          <td
                            key={dia}
                            className={`p-0 text-center border-r border-slate-100 text-[9px] font-mono ${cellClass}`}
                            title={titleTip ? `${dia}/${mesAtual + 1}: ${titleTip}` : undefined}
                          >
                            {char}
                          </td>
                        )
                      })}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Lista Resumo dos Períodos com Presença no Mês */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Detalhamento dos Períodos de Férias no Mês
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Cargo</th>
                <th className="p-3">Loja</th>
                <th className="p-3">Período de Gozo</th>
                <th className="p-3 text-center">Dias do Período</th>
                <th className="p-3 text-center">Abono Vendido</th>
                <th className="p-3 text-center">Status / Revisão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Array.from(periodosMapeadosPorColaborador.values()).flatMap(({ colab, items }) =>
                items.map((it) => (
                  <tr
                    key={`${colab.id}-${it.numeroPeriodo}-${it.inicio}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="p-3 font-semibold text-slate-900">
                      <Link
                        to={`/rh/colaboradores/${colab.id}`}
                        className="hover:text-amber-600 hover:underline"
                      >
                        {colab.nome_completo}
                      </Link>
                    </td>
                    <td className="p-3 text-slate-600">{colab.expand?.cargo_id?.nome || '-'}</td>
                    <td className="p-3 text-slate-600 font-mono">
                      {colab.expand?.loja_atuante_id?.codigo || '-'}
                    </td>
                    <td className="p-3 font-mono">
                      <span className="font-semibold text-slate-800 mr-2">
                        {it.numeroPeriodo}º Período:
                      </span>
                      {formatarData(it.inicio)} até {formatarData(it.fim)}
                    </td>
                    <td className="p-3 text-center font-bold font-mono text-slate-800">
                      {it.dias} dias
                    </td>
                    <td className="p-3 text-center font-mono">
                      {it.abonoDias ? (
                        <span className="text-[11px] text-purple-700 font-medium">
                          {it.abonoDias}d vendidos
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {it.necessitaRevisaoManual ? (
                        <span className="text-[11px] text-red-600 font-medium">
                          Necessita Revisão
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-700">Regular</span>
                      )}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default MapaFerias
