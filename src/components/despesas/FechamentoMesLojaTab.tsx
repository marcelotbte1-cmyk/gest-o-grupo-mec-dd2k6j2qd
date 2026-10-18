import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Loja, DespesaParcela } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RefreshCw, Download } from 'lucide-react'

export interface FechamentoMesLojaTabProps {
  lojas: Loja[]
  formatBRL: (v: number) => string
}

export interface CelulaMatrizLojaMes {
  despesas: number
  boletos: number
  total: number
}

// Ordem canônica das lojas L1 a L11 do Grupo MeC
export const LOJAS_ORDEM_CANONICA = [
  { numero: 1, rotulo: 'L1', codigoPadrao: 'Loja 01', nomePadrao: 'Cacau Show Taubaté Shopping' },
  { numero: 2, rotulo: 'L2', codigoPadrao: 'Loja 02', nomePadrao: 'Cacau Show Centro I' },
  { numero: 3, rotulo: 'L3', codigoPadrao: 'Loja 03', nomePadrao: 'Under Down' },
  { numero: 4, rotulo: 'L4', codigoPadrao: 'Loja 04', nomePadrao: 'Havaianas Taubaté Shopping' },
  { numero: 5, rotulo: 'L5', codigoPadrao: 'Loja 05', nomePadrao: 'Cacau Show Patio Pinda' },
  { numero: 6, rotulo: 'L6', codigoPadrao: 'Loja 06', nomePadrao: 'Pingo Doce Taubate Shopping' },
  { numero: 7, rotulo: 'L7', codigoPadrao: 'Loja 07', nomePadrao: 'Cacau Show Centro II' },
  { numero: 8, rotulo: 'L8', codigoPadrao: 'Loja 08', nomePadrao: 'Cacau Show Santa Teresinha' },
  { numero: 9, rotulo: 'L9', codigoPadrao: 'Loja 09', nomePadrao: 'Havaianas Taubaté Centro' },
  { numero: 10, rotulo: 'L10', codigoPadrao: 'Loja 10', nomePadrao: 'Havaianas Patio Pinda' },
  { numero: 11, rotulo: 'L11', codigoPadrao: 'Loja 11', nomePadrao: 'Pingo Doce Taubaté Centro' },
]

export const MESES_LABEL: Record<string, string> = {
  '01': 'Jan',
  '02': 'Fev',
  '03': 'Mar',
  '04': 'Abr',
  '05': 'Mai',
  '06': 'Jun',
  '07': 'Jul',
  '08': 'Ago',
  '09': 'Set',
  '10': 'Out',
  '11': 'Nov',
  '12': 'Dez',
}

export const FechamentoMesLojaTab: React.FC<FechamentoMesLojaTabProps> = ({ lojas, formatBRL }) => {
  const anoAtual = new Date().getFullYear()
  const [anoFiltro, setAnoFiltro] = useState<number>(anoAtual >= 2026 ? anoAtual : 2026)
  const [carregando, setCarregando] = useState<boolean>(true)
  const [parcelasPagas, setParcelasPagas] = useState<DespesaParcela[]>([])

  // Visão de exibição: 'consolidado' (Despesas + Boletos) | 'lado_a_lado' (Despesas | Boletos)
  const [visao, setVisao] = useState<'consolidado' | 'lado_a_lado'>('consolidado')

  // Mapear cada loja L1..L11 ao objeto real cadastrado no sistema
  const lojasMapeadas = useMemo(() => {
    return LOJAS_ORDEM_CANONICA.map((item) => {
      const match = lojas.find((l) => {
        const num = parseInt(l.codigo.replace(/\D/g, ''), 10)
        if (num === item.numero) return true
        if (Array.isArray(l.apelidos)) {
          return l.apelidos.some((a) => {
            const norm = String(a).toUpperCase().trim()
            return norm === item.rotulo || norm === `L0${item.numero}` || norm === `L${item.numero}`
          })
        }
        return false
      })
      return {
        ...item,
        lojaId: match?.id,
        lojaNomeReal: match?.nome || item.nomePadrao,
        lojaCodigoReal: match?.codigo || item.codigoPadrao,
      }
    })
  }, [lojas])

  // Busca todas as parcelas pagas no backend a partir de 2026
  const carregarParcelas = async () => {
    setCarregando(true)
    try {
      const res = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
        filter: "status = 'Paga' || data_pagamento != ''",
        sort: 'data_pagamento,data_vencimento',
      })
      setParcelasPagas(res)
    } catch (err) {
      console.error('Erro ao carregar parcelas para fechamento mês × loja:', err)
      setParcelasPagas([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarParcelas()
  }, [])

  // Lista dos 12 meses do ano selecionado: "2026-01", "2026-02", ...
  const mesesCompetencia = useMemo(() => {
    const list: { key: string; label: string; mesNum: string }[] = []
    for (let m = 1; m <= 12; m++) {
      const mesNum = String(m).padStart(2, '0')
      const key = `${anoFiltro}-${mesNum}`
      list.push({
        key,
        label: `${MESES_LABEL[mesNum]}/${String(anoFiltro).slice(-2)}`,
        mesNum,
      })
    }
    return list
  }, [anoFiltro])

  // Matriz de dados: mapa [lojaNumero_mesKey] -> { despesas, boletos, total }
  const matrizDados = useMemo(() => {
    const mapa = new Map<string, CelulaMatrizLojaMes>()

    // Helper para mapear lojaId para número da loja 1..11
    const lojaIdParaNumero = new Map<string, number>()
    for (const lj of lojas) {
      const num = parseInt(lj.codigo.replace(/\D/g, ''), 10)
      if (!isNaN(num) && num >= 1 && num <= 11) {
        lojaIdParaNumero.set(lj.id, num)
      }
    }

    for (const p of parcelasPagas) {
      // Regime de caixa: data da baixa (data_pagamento), fallback data_vencimento
      const dataBaixa = (p.data_pagamento || p.data_vencimento || '').slice(0, 10)
      if (!dataBaixa || !dataBaixa.startsWith(String(anoFiltro))) {
        continue
      }

      const mesKey = dataBaixa.slice(0, 7) // "YYYY-MM"
      const lojaNum = lojaIdParaNumero.get(p.loja_id)
      if (!lojaNum) continue

      const chaveMatriz = `${lojaNum}_${mesKey}`
      const celula = mapa.get(chaveMatriz) || { despesas: 0, boletos: 0, total: 0 }

      const val = p.valor || 0
      // Classificação: se tipo for fornecedor ou se observação/descrição/tipo indicar boleto
      const ehBoleto =
        p.tipo === 'fornecedor' ||
        Boolean(p.fornecedor_id) ||
        (p.observacao && p.observacao.toLowerCase().includes('boleto'))

      if (ehBoleto) {
        celula.boletos += val
      } else {
        celula.despesas += val
      }
      celula.total += val
      mapa.set(chaveMatriz, celula)
    }

    return mapa
  }, [parcelasPagas, anoFiltro, lojas])

  // Totais por loja (linhas) e totais por mês (colunas)
  const totaisCalculados = useMemo(() => {
    const totalPorLoja = new Map<number, CelulaMatrizLojaMes>()
    const totalPorMes = new Map<string, CelulaMatrizLojaMes>()
    const totalGeral: CelulaMatrizLojaMes = { despesas: 0, boletos: 0, total: 0 }

    for (const item of LOJAS_ORDEM_CANONICA) {
      totalPorLoja.set(item.numero, { despesas: 0, boletos: 0, total: 0 })
    }
    for (const m of mesesCompetencia) {
      totalPorMes.set(m.key, { despesas: 0, boletos: 0, total: 0 })
    }

    for (const item of LOJAS_ORDEM_CANONICA) {
      for (const m of mesesCompetencia) {
        const cel = matrizDados.get(`${item.numero}_${m.key}`) || {
          despesas: 0,
          boletos: 0,
          total: 0,
        }

        const tLj = totalPorLoja.get(item.numero)!
        tLj.despesas += cel.despesas
        tLj.boletos += cel.boletos
        tLj.total += cel.total

        const tMes = totalPorMes.get(m.key)!
        tMes.despesas += cel.despesas
        tMes.boletos += cel.boletos
        tMes.total += cel.total

        totalGeral.despesas += cel.despesas
        totalGeral.boletos += cel.boletos
        totalGeral.total += cel.total
      }
    }

    return { totalPorLoja, totalPorMes, totalGeral }
  }, [matrizDados, mesesCompetencia])

  // Exportação simples em CSV
  const handleExportarCsv = () => {
    const headers = ['Loja', 'Nome', ...mesesCompetencia.map((m) => m.label), 'Total da Loja (R$)']
    const rows: string[][] = [headers]

    for (const item of lojasMapeadas) {
      const row = [item.rotulo, `"${item.lojaNomeReal}"`]
      for (const m of mesesCompetencia) {
        const cel = matrizDados.get(`${item.numero}_${m.key}`) || { total: 0 }
        row.push(cel.total.toFixed(2).replace('.', ','))
      }
      const tLj = totaisCalculados.totalPorLoja.get(item.numero)?.total || 0
      row.push(tLj.toFixed(2).replace('.', ','))
      rows.push(row)
    }

    // Linha de total
    const rowTotal = ['TOTAL GERAL', '']
    for (const m of mesesCompetencia) {
      const tMes = totaisCalculados.totalPorMes.get(m.key)?.total || 0
      rowTotal.push(tMes.toFixed(2).replace('.', ','))
    }
    rowTotal.push(totaisCalculados.totalGeral.total.toFixed(2).replace('.', ','))
    rows.push(rowTotal)

    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Fechamento_Despesas_Boletos_${anoFiltro}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {/* Barra de controle linear (sem badges) */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-bold text-slate-900 uppercase tracking-wide">
            Total por Mês × Loja — Fechamento Consolidado (Regime de Caixa)
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Matriz linear das lojas L1 a L11 com total de despesas e boletos pagos (data da baixa).
            Texto linear sem badges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Ano (>= 2026) */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium text-xs">Ano:</span>
            <Select value={String(anoFiltro)} onValueChange={(v) => setAnoFiltro(parseInt(v, 10))}>
              <SelectTrigger className="h-8 w-24 text-xs bg-white font-mono">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2026" className="text-xs font-mono">
                  2026
                </SelectItem>
                <SelectItem value="2027" className="text-xs font-mono">
                  2027
                </SelectItem>
                <SelectItem value="2028" className="text-xs font-mono">
                  2028
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Alternância de visão: Consolidado | Lado a Lado */}
          <div className="border border-slate-200 rounded p-0.5 bg-slate-50 flex items-center">
            <button
              type="button"
              onClick={() => setVisao('consolidado')}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                visao === 'consolidado'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Total Consolidado
            </button>
            <button
              type="button"
              onClick={() => setVisao('lado_a_lado')}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                visao === 'lado_a_lado'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Despesas | Boletos
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={carregarParcelas}
            disabled={carregando}
            className="h-8 text-xs gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportarCsv}
            className="h-8 text-xs gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </Button>
        </div>
      </div>

      {/* Resumo linear rápido dos totais */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Total Despesas Pagas ({anoFiltro})</div>
          <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
            {formatBRL(totaisCalculados.totalGeral.despesas)}
          </div>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Total Boletos Pagos ({anoFiltro})</div>
          <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
            {formatBRL(totaisCalculados.totalGeral.boletos)}
          </div>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">
            Total Geral (Despesas + Boletos) ({anoFiltro})
          </div>
          <div className="text-base font-bold text-amber-900 font-mono mt-0.5">
            {formatBRL(totaisCalculados.totalGeral.total)}
          </div>
        </div>
      </div>

      {/* CASO 1: VISÃO CONSOLIDADA TOTAL (DESPESAS + BOLETOS) */}
      {visao === 'consolidado' && (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="font-bold text-slate-900 text-xs uppercase tracking-wide">
              Matriz Consolidada — Despesas + Boletos Pagos (R$)
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              Eixo: 11 Lojas (Linhas) × 12 Meses (Colunas)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="p-2 font-semibold sticky left-0 bg-slate-100 z-10 w-16">Loja</th>
                  <th className="p-2 font-semibold sticky left-16 bg-slate-100 z-10 w-44">
                    Identificação
                  </th>
                  {mesesCompetencia.map((m) => (
                    <th key={m.key} className="p-2 font-semibold text-right min-w-[90px]">
                      {m.label}
                    </th>
                  ))}
                  <th className="p-2 font-semibold text-right min-w-[110px] bg-slate-200/70">
                    Total Loja
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lojasMapeadas.map((lj) => {
                  const tLoja = totaisCalculados.totalPorLoja.get(lj.numero)?.total || 0
                  return (
                    <tr key={lj.numero} className="hover:bg-slate-50">
                      <td className="p-2 font-bold font-mono text-slate-900 sticky left-0 bg-white hover:bg-slate-50">
                        {lj.rotulo}
                      </td>
                      <td className="p-2 text-slate-700 truncate max-w-[180px] sticky left-16 bg-white hover:bg-slate-50">
                        {lj.lojaNomeReal}
                      </td>
                      {mesesCompetencia.map((m) => {
                        const cel = matrizDados.get(`${lj.numero}_${m.key}`)
                        const v = cel?.total || 0
                        return (
                          <td
                            key={m.key}
                            className={`p-2 text-right font-mono whitespace-nowrap ${
                              v > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                            }`}
                          >
                            {v > 0 ? formatBRL(v) : '—'}
                          </td>
                        )
                      })}
                      <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap bg-slate-50">
                        {tLoja > 0 ? formatBRL(tLoja) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                <tr>
                  <td className="p-2 sticky left-0 bg-slate-100 z-10 font-mono">TOTAL</td>
                  <td className="p-2 sticky left-16 bg-slate-100 z-10">Total Mensal</td>
                  {mesesCompetencia.map((m) => {
                    const tMes = totaisCalculados.totalPorMes.get(m.key)?.total || 0
                    return (
                      <td key={m.key} className="p-2 text-right font-mono whitespace-nowrap">
                        {tMes > 0 ? formatBRL(tMes) : '—'}
                      </td>
                    )
                  })}
                  <td className="p-2 text-right font-mono whitespace-nowrap text-amber-950 bg-slate-200">
                    {formatBRL(totaisCalculados.totalGeral.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* CASO 2: VISÃO LADO A LADO (DOIS BLOCOS COM OS MESMOS EIXOS: DESPESAS | BOLETOS) */}
      {visao === 'lado_a_lado' && (
        <div className="space-y-4">
          {/* BLOCO 1: DESPESAS */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                Bloco 1 — Despesas Pagas (DRE / Estrutura Matricial)
              </span>
              <span className="text-[11px] font-mono text-slate-600">
                Total Ano: {formatBRL(totaisCalculados.totalGeral.despesas)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="p-2 font-semibold sticky left-0 bg-slate-100 z-10 w-16">Loja</th>
                    <th className="p-2 font-semibold sticky left-16 bg-slate-100 z-10 w-44">
                      Identificação
                    </th>
                    {mesesCompetencia.map((m) => (
                      <th key={m.key} className="p-2 font-semibold text-right min-w-[90px]">
                        {m.label}
                      </th>
                    ))}
                    <th className="p-2 font-semibold text-right min-w-[110px] bg-slate-200/70">
                      Total Despesas
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lojasMapeadas.map((lj) => {
                    const tLoja = totaisCalculados.totalPorLoja.get(lj.numero)?.despesas || 0
                    return (
                      <tr key={lj.numero} className="hover:bg-slate-50">
                        <td className="p-2 font-bold font-mono text-slate-900 sticky left-0 bg-white">
                          {lj.rotulo}
                        </td>
                        <td className="p-2 text-slate-700 truncate max-w-[180px] sticky left-16 bg-white">
                          {lj.lojaNomeReal}
                        </td>
                        {mesesCompetencia.map((m) => {
                          const cel = matrizDados.get(`${lj.numero}_${m.key}`)
                          const v = cel?.despesas || 0
                          return (
                            <td
                              key={m.key}
                              className={`p-2 text-right font-mono whitespace-nowrap ${
                                v > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                              }`}
                            >
                              {v > 0 ? formatBRL(v) : '—'}
                            </td>
                          )
                        })}
                        <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap bg-slate-50">
                          {tLoja > 0 ? formatBRL(tLoja) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <tr>
                    <td className="p-2 sticky left-0 bg-slate-100 z-10 font-mono">TOTAL</td>
                    <td className="p-2 sticky left-16 bg-slate-100 z-10">Total Despesas</td>
                    {mesesCompetencia.map((m) => {
                      const tMes = totaisCalculados.totalPorMes.get(m.key)?.despesas || 0
                      return (
                        <td key={m.key} className="p-2 text-right font-mono whitespace-nowrap">
                          {tMes > 0 ? formatBRL(tMes) : '—'}
                        </td>
                      )
                    })}
                    <td className="p-2 text-right font-mono whitespace-nowrap text-slate-900 bg-slate-200">
                      {formatBRL(totaisCalculados.totalGeral.despesas)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* BLOCO 2: BOLETOS */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                Bloco 2 — Boletos Pagos (Fornecedores / Estrutura Linear)
              </span>
              <span className="text-[11px] font-mono text-slate-600">
                Total Ano: {formatBRL(totaisCalculados.totalGeral.boletos)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="p-2 font-semibold sticky left-0 bg-slate-100 z-10 w-16">Loja</th>
                    <th className="p-2 font-semibold sticky left-16 bg-slate-100 z-10 w-44">
                      Identificação
                    </th>
                    {mesesCompetencia.map((m) => (
                      <th key={m.key} className="p-2 font-semibold text-right min-w-[90px]">
                        {m.label}
                      </th>
                    ))}
                    <th className="p-2 font-semibold text-right min-w-[110px] bg-slate-200/70">
                      Total Boletos
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lojasMapeadas.map((lj) => {
                    const tLoja = totaisCalculados.totalPorLoja.get(lj.numero)?.boletos || 0
                    return (
                      <tr key={lj.numero} className="hover:bg-slate-50">
                        <td className="p-2 font-bold font-mono text-slate-900 sticky left-0 bg-white">
                          {lj.rotulo}
                        </td>
                        <td className="p-2 text-slate-700 truncate max-w-[180px] sticky left-16 bg-white">
                          {lj.lojaNomeReal}
                        </td>
                        {mesesCompetencia.map((m) => {
                          const cel = matrizDados.get(`${lj.numero}_${m.key}`)
                          const v = cel?.boletos || 0
                          return (
                            <td
                              key={m.key}
                              className={`p-2 text-right font-mono whitespace-nowrap ${
                                v > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                              }`}
                            >
                              {v > 0 ? formatBRL(v) : '—'}
                            </td>
                          )
                        })}
                        <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap bg-slate-50">
                          {tLoja > 0 ? formatBRL(tLoja) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <tr>
                    <td className="p-2 sticky left-0 bg-slate-100 z-10 font-mono">TOTAL</td>
                    <td className="p-2 sticky left-16 bg-slate-100 z-10">Total Boletos</td>
                    {mesesCompetencia.map((m) => {
                      const tMes = totaisCalculados.totalPorMes.get(m.key)?.boletos || 0
                      return (
                        <td key={m.key} className="p-2 text-right font-mono whitespace-nowrap">
                          {tMes > 0 ? formatBRL(tMes) : '—'}
                        </td>
                      )
                    })}
                    <td className="p-2 text-right font-mono whitespace-nowrap text-slate-900 bg-slate-200">
                      {formatBRL(totaisCalculados.totalGeral.boletos)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
