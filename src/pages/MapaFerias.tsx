import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  Palmtree,
  Calendar,
  Building,
  User,
  CheckCircle2,
  Clock,
  Briefcase,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import type { Cargo, FeriasEvento, FeriasPeriodo, Loja } from '@/types'
import { listAllFeriasPeriodos, listCargos, listFeriasEventos } from '@/services/rh'

export const MapaFerias: React.FC = () => {
  const { toast } = useToast()

  const [eventos, setEventos] = useState<FeriasEvento[]>([])
  const [periodos, setPeriodos] = useState<FeriasPeriodo[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [loading, setLoading] = useState(true)

  // Controle de Mês/Ano do Mapa
  const hoje = new Date()
  const [mesAtual, setMesAtual] = useState<number>(hoje.getMonth()) // 0 a 11
  const [anoAtual, setAnoAtual] = useState<number>(hoje.getFullYear())

  // Filtros
  const [filtroLoja, setFiltroLoja] = useState<string>('all')
  const [filtroCargo, setFiltroCargo] = useState<string>('all')
  const [filtroTipoEvento, setFiltroTipoEvento] = useState<string>('all') // 'all', 'planejado', 'realizado'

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
      const [allEventos, allPeriodos, listaLojas, listaCargos] = await Promise.all([
        listFeriasEventos(),
        listAllFeriasPeriodos(),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listCargos(),
      ])
      setEventos(allEventos)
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
  const primeiroDiaSemana = new Date(anoAtual, mesAtual, 1).getDay() // 0 = Dom, 1 = Seg...

  // Obter dias de início e fim do mês
  const inicioMesStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-01`
  const fimMesStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`

  // Filtrar eventos que se sobrepõem ao mês atual
  const eventosNoMes = eventos.filter((ev) => {
    const colab = ev.expand?.periodo_id?.expand?.colaborador_id
    if (filtroLoja !== 'all' && colab?.loja_atuante_id !== filtroLoja) {
      return false
    }
    if (filtroCargo !== 'all' && colab?.cargo_id !== filtroCargo) {
      return false
    }

    const planIni = ev.inicio_planejado?.split('T')[0]
    const planFim = ev.fim_planejado?.split('T')[0]
    const realIni = ev.inicio_realizado?.split('T')[0]
    const realFim = ev.fim_realizado?.split('T')[0]

    const temRealizado = realIni && realIni <= fimMesStr && (!realFim || realFim >= inicioMesStr)
    const temPlanejado = planIni && planIni <= fimMesStr && (!planFim || planFim >= inicioMesStr)

    if (filtroTipoEvento === 'realizado' && !temRealizado) return false
    if (filtroTipoEvento === 'planejado' && !temPlanejado) return false

    return temRealizado || temPlanejado
  })

  // Mapear eventos por colaborador para visualização de linha do tempo no mês
  const eventosPorColaborador = new Map<string, { colab: any; items: FeriasEvento[] }>()
  for (const ev of eventosNoMes) {
    const colab = ev.expand?.periodo_id?.expand?.colaborador_id
    if (!colab) continue
    if (!eventosPorColaborador.has(colab.id)) {
      eventosPorColaborador.set(colab.id, { colab, items: [] })
    }
    eventosPorColaborador.get(colab.id)!.items.push(ev)
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const [ano, mes, dia] = d.split('T')[0].split('-')
      if (ano && mes && dia) return `${dia}/${mes}/${ano}`
      return new Date(d).toLocaleDateString('pt-BR')
    } catch (_) {
      return d
    }
  }

  // Gera array de dias do mês 1..diasNoMes
  const diasArray = Array.from({ length: diasNoMes }, (_, i) => i + 1)

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-amber-600" />
            Mapa de Férias do Grupo MeC
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Calendário visual mensal distinguindo períodos planejados × efetivamente realizados por
            loja e função.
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
            <div className="flex items-center gap-4 text-xs">
              <span className="font-semibold text-slate-700">Legenda:</span>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                <span className="text-slate-600">Férias Realizadas / Gozadas</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-400 inline-block" />
                <span className="text-slate-600">Férias Planejadas / Agendadas</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-blue-400 inline-block" />
                <span className="text-slate-600">Abono Pecuniário (Venda de dias)</span>
              </div>
            </div>

            <div className="text-xs text-slate-500">
              Total de colaboradores em férias no mês:{' '}
              <strong className="text-slate-900 font-mono">{eventosPorColaborador.size}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Filtrar por Loja</Label>
              <Select value={filtroLoja} onValueChange={setFiltroLoja}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as Lojas</SelectItem>
                  {lojas.map((l) => (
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

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Situação do Evento</Label>
              <Select value={filtroTipoEvento} onValueChange={setFiltroTipoEvento}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todos os Tipos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Planejadas e Realizadas</SelectItem>
                  <SelectItem value="planejado">Apenas Planejadas</SelectItem>
                  <SelectItem value="realizado">Apenas Realizadas</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grade Visual / Linha do Tempo do Mês */}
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
          ) : eventosPorColaborador.size === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs space-y-2">
              <Palmtree className="w-8 h-8 text-slate-300 mx-auto" />
              <p>
                Nenhuma programação de férias encontrada para {nomesMeses[mesAtual]} de {anoAtual}{' '}
                com os filtros atuais.
              </p>
              <Link to="/rh/ferias">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs mt-2 border-amber-300 text-amber-800"
                >
                  Cadastrar ou Agendar Férias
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
                {Array.from(eventosPorColaborador.values()).map(({ colab, items }) => (
                  <tr key={colab.id} className="hover:bg-slate-50/50">
                    <td className="p-2 font-medium text-slate-900 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <Link
                        to={`/rh/colaboradores/${colab.id}`}
                        className="hover:text-amber-600 hover:underline block truncate max-w-[210px]"
                        title={colab.nome_completo}
                      >
                        {colab.nome_completo}
                      </Link>
                      <span className="text-[10px] text-slate-400 block truncate max-w-[210px]">
                        {colab.expand?.cargo_id?.nome || 'Geral'}
                      </span>
                    </td>
                    <td className="p-2 text-slate-600 font-mono border-r border-slate-200">
                      {colab.expand?.loja_atuante_id?.codigo || '-'}
                    </td>

                    {/* Células de cada dia do mês */}
                    {diasArray.map((dia) => {
                      const dataDiaStr = `${anoAtual}-${String(mesAtual + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

                      // Verificar status de cada evento
                      let estaRealizado = false
                      let estaPlanejado = false
                      let temAbono = false

                      for (const ev of items) {
                        const rIni = ev.inicio_realizado?.split('T')[0]
                        const rFim = ev.fim_realizado?.split('T')[0]
                        if (rIni && rFim && dataDiaStr >= rIni && dataDiaStr <= rFim) {
                          estaRealizado = true
                        }

                        const pIni = ev.inicio_planejado?.split('T')[0]
                        const pFim = ev.fim_planejado?.split('T')[0]
                        if (pIni && pFim && dataDiaStr >= pIni && dataDiaStr <= pFim) {
                          estaPlanejado = true
                        }

                        if ((ev.venda_abono_dias || 0) > 0) {
                          temAbono = true
                        }
                      }

                      let cellColor = ''
                      let titleTip = ''

                      if (estaRealizado) {
                        cellColor = 'bg-emerald-500 text-white font-bold'
                        titleTip = 'Férias gozadas (Realizado)'
                      } else if (estaPlanejado) {
                        cellColor = 'bg-amber-400 text-amber-950 font-bold'
                        titleTip = 'Férias programadas (Planejado)'
                      }

                      return (
                        <td
                          key={dia}
                          className={`p-0 text-center border-r border-slate-100 ${cellColor}`}
                          title={titleTip ? `${dia}/${mesAtual + 1}: ${titleTip}` : undefined}
                        >
                          {estaRealizado ? '✓' : estaPlanejado ? '•' : ''}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Lista Resumo dos Eventos Filtrados no Mês */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Detalhamento dos Eventos do Mês
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Cargo</th>
                <th className="p-3">Loja</th>
                <th className="p-3">Planejado (Início - Fim)</th>
                <th className="p-3 text-center">Dias Plan.</th>
                <th className="p-3">Realizado (Início - Fim)</th>
                <th className="p-3 text-center">Dias Real.</th>
                <th className="p-3 text-center">Abono Pecuniário</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {eventosNoMes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Nenhum evento registrado para o período selecionado.
                  </td>
                </tr>
              ) : (
                eventosNoMes.map((ev) => {
                  const colab = ev.expand?.periodo_id?.expand?.colaborador_id
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-900">
                        <Link
                          to={`/rh/colaboradores/${colab?.id}`}
                          className="hover:text-amber-600 hover:underline"
                        >
                          {colab?.nome_completo || 'Colaborador'}
                        </Link>
                      </td>
                      <td className="p-3 text-slate-600">{colab?.expand?.cargo_id?.nome || '-'}</td>
                      <td className="p-3 text-slate-600 font-mono">
                        {colab?.expand?.loja_atuante_id?.codigo || '-'}
                      </td>
                      <td className="p-3 font-mono text-amber-800">
                        {ev.inicio_planejado
                          ? `${formatarData(ev.inicio_planejado)} até ${formatarData(ev.fim_planejado)}`
                          : '-'}
                      </td>
                      <td className="p-3 text-center font-bold text-amber-700 font-mono">
                        {ev.dias_planejados ? `${ev.dias_planejados}d` : '-'}
                      </td>
                      <td className="p-3 font-mono text-emerald-800 font-semibold">
                        {ev.inicio_realizado
                          ? `${formatarData(ev.inicio_realizado)} até ${formatarData(ev.fim_realizado)}`
                          : '-'}
                      </td>
                      <td className="p-3 text-center font-bold text-emerald-700 font-mono">
                        {ev.dias_realizados ? `${ev.dias_realizados}d` : '-'}
                      </td>
                      <td className="p-3 text-center font-mono">
                        {ev.venda_abono_dias ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-blue-50 text-blue-700 border-blue-200"
                          >
                            {ev.venda_abono_dias} dias vendidos
                          </Badge>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default MapaFerias
