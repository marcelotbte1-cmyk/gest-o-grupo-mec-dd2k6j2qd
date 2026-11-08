import React, { useMemo } from 'react'
import { MetaMensal, MetaDistribuicaoDiaria, Loja } from '@/types'
import { FileSpreadsheet, CalendarDays } from 'lucide-react'

export interface LojaMetasAgrupadas {
  loja: Loja
  metasAtual: MetaMensal[]
  metasAnterior: MetaMensal[]
  distribuicaoDiaria: MetaDistribuicaoDiaria[]
}

interface GradeConsolidadaGrupoProps {
  lojasMetas: LojaMetasAgrupadas[]
  anoSelecionado: number
  mesDistribuicao: number
  abaAtiva: 'grade_mensal' | 'distribuicao_diaria' | 'acompanhamento_envios'
  loading?: boolean
}

const MESES = [
  { num: 1, nome: 'Janeiro' },
  { num: 2, nome: 'Fevereiro' },
  { num: 3, nome: 'Março' },
  { num: 4, nome: 'Abril' },
  { num: 5, nome: 'Maio' },
  { num: 6, nome: 'Junho' },
  { num: 7, nome: 'Julho' },
  { num: 8, nome: 'Agosto' },
  { num: 9, nome: 'Setembro' },
  { num: 10, nome: 'Outubro' },
  { num: 11, nome: 'Novembro' },
  { num: 12, nome: 'Dezembro' },
]

const DIAS_SEMANA_NOMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

export const GradeConsolidadaGrupo: React.FC<GradeConsolidadaGrupoProps> = ({
  lojasMetas,
  anoSelecionado,
  mesDistribuicao,
  abaAtiva,
  loading = false,
}) => {
  const formatBRL = (val?: number) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
  }

  const formatNumero = (val?: number, decimais = 0) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: decimais,
      maximumFractionDigits: decimais,
    }).format(val)
  }

  const formatPercent = (val?: number, comSinal = false) => {
    if (val === undefined || val === null || isNaN(val) || !isFinite(val) || val === 0) return '-'
    const sinal = comSinal && val > 0 ? '+' : ''
    return `${sinal}${val.toFixed(1)}%`
  }

  // Consolidação Mensal (12 meses)
  const consolidadoMensal = useMemo(() => {
    return MESES.map((mes) => {
      let metaPrincipal = 0
      let realizadoFat = 0
      let fatAnoAnterior = 0
      let realizadoTickets = 0
      let tksAnoAnterior = 0

      for (const item of lojasMetas) {
        const at = item.metasAtual.find((m) => m.mes === mes.num)
        const ant = item.metasAnterior.find((m) => m.mes === mes.num)

        if (at) {
          const metaLoja = at.meta_1 || at.meta_mec || 0
          metaPrincipal += metaLoja
          realizadoFat += at.realizado_faturamento || 0
          realizadoTickets += at.realizado_tickets || 0
        }

        if (ant) {
          fatAnoAnterior += ant.realizado_faturamento || 0
          tksAnoAnterior += ant.realizado_tickets || 0
        }
      }

      const atingimento = metaPrincipal > 0 ? (realizadoFat / metaPrincipal) * 100 : 0
      const crescVsAnt =
        fatAnoAnterior > 0 ? ((realizadoFat - fatAnoAnterior) / fatAnoAnterior) * 100 : null
      const tmAtual = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0
      const tmAnt = tksAnoAnterior > 0 ? fatAnoAnterior / tksAnoAnterior : 0
      const tmVsAnt = tmAnt > 0 && tmAtual > 0 ? ((tmAtual - tmAnt) / tmAnt) * 100 : null

      return {
        mes: mes.num,
        nomeMes: mes.nome,
        metaPrincipal,
        realizadoFat,
        atingimento,
        fatAnoAnterior,
        crescVsAnt,
        realizadoTickets,
        tksAnoAnterior,
        tmAtual,
        tmAnt,
        tmVsAnt,
      }
    })
  }, [lojasMetas])

  // Total do Grupo Mensal
  const totalGrupoMensal = useMemo(() => {
    let metaPrincipal = 0
    let realizadoFat = 0
    let fatAnoAnterior = 0
    let realizadoTickets = 0
    let tksAnoAnterior = 0

    for (const m of consolidadoMensal) {
      metaPrincipal += m.metaPrincipal
      realizadoFat += m.realizadoFat
      fatAnoAnterior += m.fatAnoAnterior
      realizadoTickets += m.realizadoTickets
      tksAnoAnterior += m.tksAnoAnterior
    }

    const atingimento = metaPrincipal > 0 ? (realizadoFat / metaPrincipal) * 100 : 0
    const crescVsAnt =
      fatAnoAnterior > 0 ? ((realizadoFat - fatAnoAnterior) / fatAnoAnterior) * 100 : null
    const tmAtual = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0
    const tmAnt = tksAnoAnterior > 0 ? fatAnoAnterior / tksAnoAnterior : 0
    const tmVsAnt = tmAnt > 0 && tmAtual > 0 ? ((tmAtual - tmAnt) / tmAnt) * 100 : null

    return {
      metaPrincipal,
      realizadoFat,
      atingimento,
      fatAnoAnterior,
      crescVsAnt,
      realizadoTickets,
      tksAnoAnterior,
      tmAtual,
      tmAnt,
      tmVsAnt,
    }
  }, [consolidadoMensal])

  // Consolidação Diária do mês selecionado
  const consolidadoDiario = useMemo(() => {
    const mapaDias = new Map<
      string,
      {
        data: string
        dia: number
        diaSemana: number
        metaDia: number
        realizadoFat: number
        metaTickets: number
        realizadoTickets: number
      }
    >()

    const diasNoMes = new Date(anoSelecionado, mesDistribuicao, 0).getDate()
    for (let d = 1; d <= diasNoMes; d++) {
      const dataStr = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const dateObj = new Date(`${dataStr}T00:00:00`)
      mapaDias.set(dataStr, {
        data: dataStr,
        dia: d,
        diaSemana: dateObj.getDay(),
        metaDia: 0,
        realizadoFat: 0,
        metaTickets: 0,
        realizadoTickets: 0,
      })
    }

    for (const item of lojasMetas) {
      for (const reg of item.distribuicaoDiaria) {
        if (!reg.data) continue
        const dataKey = reg.data.substring(0, 10)
        const diaAgregado = mapaDias.get(dataKey)
        if (diaAgregado) {
          const metaItem =
            reg.meta_faturamento_dia || reg.meta_mec_dia || reg.meta_1_dia || reg.meta_pe_dia || 0
          diaAgregado.metaDia += metaItem
          diaAgregado.realizadoFat += reg.realizado_faturamento_dia || 0
          diaAgregado.metaTickets += reg.meta_tickets_dia || 0
          diaAgregado.realizadoTickets += reg.realizado_tickets_dia || 0
        }
      }
    }

    const lista = Array.from(mapaDias.values()).sort((a, b) => a.dia - b.dia)
    return lista.map((d) => {
      const atingimento = d.metaDia > 0 ? (d.realizadoFat / d.metaDia) * 100 : 0
      const tmAgregado = d.realizadoTickets > 0 ? d.realizadoFat / d.realizadoTickets : 0
      return {
        ...d,
        atingimento,
        tmAgregado,
      }
    })
  }, [lojasMetas, anoSelecionado, mesDistribuicao])

  // Total do Grupo Diário
  const totalGrupoDiario = useMemo(() => {
    let metaDia = 0
    let realizadoFat = 0
    let metaTickets = 0
    let realizadoTickets = 0

    for (const d of consolidadoDiario) {
      metaDia += d.metaDia
      realizadoFat += d.realizadoFat
      metaTickets += d.metaTickets
      realizadoTickets += d.realizadoTickets
    }

    const atingimento = metaDia > 0 ? (realizadoFat / metaDia) * 100 : 0
    const tmAgregado = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0

    return {
      metaDia,
      realizadoFat,
      metaTickets,
      realizadoTickets,
      atingimento,
      tmAgregado,
    }
  }, [consolidadoDiario])

  if (loading) {
    return (
      <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
        Carregando consolidação do grupo...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Resumo do Grupo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Meta Total do Grupo ({anoSelecionado})
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatBRL(totalGrupoMensal.metaPrincipal)}
          </strong>
          <span className="text-[10px] text-slate-500 block">
            {lojasMetas.length} loja(s) consolidadas
          </span>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Realizado Total do Grupo
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatBRL(totalGrupoMensal.realizadoFat)}
          </strong>
          <span className="text-[10px] text-slate-500 block">Faturamento acumulado</span>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Atingimento do Grupo
          </span>
          <strong
            className={`text-sm font-bold ${
              totalGrupoMensal.atingimento >= 100 ? 'text-emerald-700' : 'text-slate-800'
            }`}
          >
            {formatPercent(totalGrupoMensal.atingimento)}
          </strong>
          <span className="text-[10px] text-slate-500 block">vs Meta consolidada</span>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Tickets Consolidados
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatNumero(totalGrupoMensal.realizadoTickets)}
          </strong>
          <span className="text-[10px] text-slate-500 block">
            Ant: {formatNumero(totalGrupoMensal.tksAnoAnterior)}
          </span>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            TM Consolidado do Grupo
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatBRL(totalGrupoMensal.tmAtual)}
          </strong>
          <span className="text-[10px] text-slate-500 block">Faturamento / Tickets</span>
        </div>
      </div>

      {/* ABA 1: GRADE MENSAL CONSOLIDADA */}
      {abaAtiva === 'grade_mensal' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3 border-b flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <FileSpreadsheet className="w-4 h-4 text-slate-600" />
              Consolidação de Metas do Grupo — Grade Mensal ({anoSelecionado})
            </div>
            <div className="text-xs text-slate-500">
              Modo consolidado (edição individual desabilitada)
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-28">
                    Mês / Ano
                  </th>
                  <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                    Meta Consolidada
                  </th>
                  <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                    Realizado Fat.
                  </th>
                  <th className="p-2.5 text-center border-r border-slate-200">% Ating.</th>
                  <th className="p-2.5 text-right border-r border-slate-200">
                    Fat. {anoSelecionado - 1}
                  </th>
                  <th className="p-2.5 text-center border-r border-slate-200">% vs Ant.</th>
                  <th className="p-2.5 text-right border-r border-slate-200">Tickets</th>
                  <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                    Tks {anoSelecionado - 1}
                  </th>
                  <th className="p-2.5 text-right border-r border-slate-200">TM (R$)</th>
                  <th className="p-2.5 text-center border-slate-200">TM vs Ant.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {consolidadoMensal.map((m) => (
                  <tr key={m.mes} className="hover:bg-slate-50 transition-colors">
                    <td className="p-2.5 font-medium border-r border-slate-200 sticky left-0 bg-white z-10">
                      {m.nomeMes} / {anoSelecionado}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 font-semibold text-slate-900">
                      {formatBRL(m.metaPrincipal)}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 font-semibold text-slate-900">
                      {formatBRL(m.realizadoFat)}
                    </td>
                    <td
                      className={`p-2.5 text-center border-r border-slate-200 font-bold ${
                        m.atingimento >= 100
                          ? 'text-emerald-700 bg-emerald-50/50'
                          : m.atingimento > 0
                            ? 'text-slate-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {formatPercent(m.atingimento)}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                      {formatBRL(m.fatAnoAnterior)}
                    </td>
                    <td
                      className={`p-2.5 text-center border-r border-slate-200 font-medium ${
                        m.crescVsAnt === null
                          ? 'text-slate-400'
                          : m.crescVsAnt >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                      }`}
                    >
                      {m.crescVsAnt !== null ? formatPercent(m.crescVsAnt, true) : '-'}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                      {formatNumero(m.realizadoTickets)}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                      {formatNumero(m.tksAnoAnterior)}
                    </td>
                    <td className="p-2.5 text-right border-r border-slate-200 font-semibold text-slate-900">
                      {formatBRL(m.tmAtual)}
                    </td>
                    <td
                      className={`p-2.5 text-center font-medium ${
                        m.tmVsAnt === null
                          ? 'text-slate-400'
                          : m.tmVsAnt >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                      }`}
                    >
                      {m.tmVsAnt !== null ? formatPercent(m.tmVsAnt, true) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800">
                <tr>
                  <td className="p-2.5 border-r border-slate-200 text-slate-900 font-bold sticky left-0 bg-slate-100 z-10">
                    TOTAL DO GRUPO
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-bold text-slate-900">
                    {formatBRL(totalGrupoMensal.metaPrincipal)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-bold text-slate-900">
                    {formatBRL(totalGrupoMensal.realizadoFat)}
                  </td>
                  <td
                    className={`p-2.5 text-center border-r border-slate-200 font-bold ${
                      totalGrupoMensal.atingimento >= 100 ? 'text-emerald-700' : 'text-slate-800'
                    }`}
                  >
                    {formatPercent(totalGrupoMensal.atingimento)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 text-slate-600">
                    {formatBRL(totalGrupoMensal.fatAnoAnterior)}
                  </td>
                  <td
                    className={`p-2.5 text-center border-r border-slate-200 ${
                      totalGrupoMensal.crescVsAnt === null
                        ? 'text-slate-400'
                        : totalGrupoMensal.crescVsAnt >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                    }`}
                  >
                    {totalGrupoMensal.crescVsAnt !== null
                      ? formatPercent(totalGrupoMensal.crescVsAnt, true)
                      : '-'}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                    {formatNumero(totalGrupoMensal.realizadoTickets)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                    {formatNumero(totalGrupoMensal.tksAnoAnterior)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-bold text-slate-900">
                    {formatBRL(totalGrupoMensal.tmAtual)}
                  </td>
                  <td
                    className={`p-2.5 text-center ${
                      totalGrupoMensal.tmVsAnt === null
                        ? 'text-slate-400'
                        : totalGrupoMensal.tmVsAnt >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                    }`}
                  >
                    {totalGrupoMensal.tmVsAnt !== null
                      ? formatPercent(totalGrupoMensal.tmVsAnt, true)
                      : '-'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ABA 2: DISTRIBUIÇÃO DIÁRIA CONSOLIDADA */}
      {abaAtiva === 'distribuicao_diaria' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3 border-b flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <CalendarDays className="w-4 h-4 text-slate-600" />
              Consolidação de Metas do Grupo — Distribuição Diária ({mesDistribuicao}/
              {anoSelecionado})
            </div>
            <div className="text-xs text-slate-500">
              Modo consolidado (edição individual desabilitada)
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-2 border-r border-slate-200 w-12 text-center">Dia</th>
                  <th className="p-2 border-r border-slate-200 w-14 text-center">Semana</th>
                  <th className="p-2 text-right border-r border-slate-200 font-bold">
                    Meta Consolidada
                  </th>
                  <th className="p-2 text-right border-r border-slate-200 font-bold">
                    Realizado Fat.
                  </th>
                  <th className="p-2 text-center border-r border-slate-200">% Ating.</th>
                  <th className="p-2 text-right border-r border-slate-200">Tickets Previstos</th>
                  <th className="p-2 text-right border-r border-slate-200">Tickets Realizados</th>
                  <th className="p-2 text-right border-slate-200">TM Consolidado (R$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {consolidadoDiario.map((d) => {
                  const ehFimDeSemana = d.diaSemana === 0 || d.diaSemana === 6
                  return (
                    <tr
                      key={d.data}
                      className={`hover:bg-slate-50 transition-colors ${
                        ehFimDeSemana ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="p-2 text-center font-bold border-r border-slate-200">
                        {String(d.dia).padStart(2, '0')}
                      </td>
                      <td className="p-2 text-center text-slate-500 border-r border-slate-200">
                        {DIAS_SEMANA_NOMES[d.diaSemana]}
                      </td>
                      <td className="p-2 text-right border-r border-slate-200 font-semibold text-slate-900">
                        {formatBRL(d.metaDia)}
                      </td>
                      <td className="p-2 text-right border-r border-slate-200 font-semibold text-slate-900">
                        {formatBRL(d.realizadoFat)}
                      </td>
                      <td
                        className={`p-2 text-center border-r border-slate-200 font-bold ${
                          d.atingimento >= 100
                            ? 'text-emerald-700 bg-emerald-50/50'
                            : d.atingimento > 0
                              ? 'text-slate-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatPercent(d.atingimento)}
                      </td>
                      <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                        {formatNumero(d.metaTickets)}
                      </td>
                      <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                        {formatNumero(d.realizadoTickets)}
                      </td>
                      <td className="p-2 text-right font-semibold text-slate-900">
                        {formatBRL(d.tmAgregado)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800">
                <tr>
                  <td
                    className="p-2 border-r border-slate-200 text-slate-900 font-bold"
                    colSpan={2}
                  >
                    TOTAL DO GRUPO
                  </td>
                  <td className="p-2 text-right border-r border-slate-200 font-bold text-slate-900">
                    {formatBRL(totalGrupoDiario.metaDia)}
                  </td>
                  <td className="p-2 text-right border-r border-slate-200 font-bold text-slate-900">
                    {formatBRL(totalGrupoDiario.realizadoFat)}
                  </td>
                  <td
                    className={`p-2 text-center border-r border-slate-200 font-bold ${
                      totalGrupoDiario.atingimento >= 100 ? 'text-emerald-700' : 'text-slate-800'
                    }`}
                  >
                    {formatPercent(totalGrupoDiario.atingimento)}
                  </td>
                  <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                    {formatNumero(totalGrupoDiario.metaTickets)}
                  </td>
                  <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                    {formatNumero(totalGrupoDiario.realizadoTickets)}
                  </td>
                  <td className="p-2 text-right font-bold text-slate-900">
                    {formatBRL(totalGrupoDiario.tmAgregado)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
