import React, { useMemo, useState, useEffect } from 'react'
import { pb } from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { DespesaLancamento, Loja } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RefreshCw } from 'lucide-react'

export interface GradeCmvFornecedoresTabProps {
  lojas: Loja[]
  competenciasDisponiveis: string[]
  competenciaInicial?: string
}

export function GradeCmvFornecedoresTab({
  lojas,
  competenciasDisponiveis,
  competenciaInicial,
}: GradeCmvFornecedoresTabProps) {
  const [lojaFiltroId, setLojaFiltroId] = useState<string>('todas')
  const [anoFiltro, setAnoFiltro] = useState<number>(2026)
  const [carregando, setCarregando] = useState<boolean>(false)
  const [lancamentos, setLancamentos] = useState<DespesaLancamento[]>([])

  const carregarDados = async () => {
    setCarregando(true)
    try {
      // Busca lançamentos com tipo fornecedor (boletos / CMV) do ano selecionado
      const filterAno = `tipo = 'fornecedor' && competencia ~ '${anoFiltro}'`
      const res = await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
        filter: filterAno,
        expand: 'fornecedor_id,loja_id',
        sort: 'created',
      })
      setLancamentos(res)
    } catch (err) {
      console.error('Erro ao carregar boletos/CMV para grade:', err)
      setLancamentos([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [anoFiltro])

  const meses = useMemo(() => {
    const list: { key: string; label: string }[] = []
    const nomes = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]
    for (let m = 1; m <= 12; m++) {
      const mesStr = String(m).padStart(2, '0')
      list.push({
        key: `${anoFiltro}-${mesStr}`,
        label: `${nomes[m - 1]}/${String(anoFiltro).slice(-2)}`,
      })
    }
    return list
  }, [anoFiltro])

  // Filtra por loja selecionada
  const lancamentosFiltrados = useMemo(() => {
    if (lojaFiltroId === 'todas') return lancamentos
    return lancamentos.filter((l) => l.loja_id === lojaFiltroId)
  }, [lancamentos, lojaFiltroId])

  // Extrai lista única de fornecedores na ordem de aparição da aba
  const fornecedoresOrdenados = useMemo(() => {
    const fornsMap = new Map<string, string>()
    for (const l of lancamentosFiltrados) {
      const nome =
        l.fornecedor_nome || l.expand?.fornecedor_id?.nome_padronizado || 'Fornecedor Geral'
      const nomeFormatado = capitalizarTitulo(nome)
      const key = l.fornecedor_id || nomeFormatado
      if (!fornsMap.has(key)) {
        fornsMap.set(key, nomeFormatado)
      }
    }
    return Array.from(fornsMap.entries()).map(([id, nome]) => ({ id, nome }))
  }, [lancamentosFiltrados])

  // Matriz [fornecedorId_mesKey] -> valor total
  const matrizFornecedores = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const l of lancamentosFiltrados) {
      const nome =
        l.fornecedor_nome || l.expand?.fornecedor_id?.nome_padronizado || 'Fornecedor Geral'
      const nomeFormatado = capitalizarTitulo(nome)
      const key = l.fornecedor_id || nomeFormatado
      const mesKey = l.competencia || (l.data || '').slice(0, 7)
      const chave = `${key}_${mesKey}`
      mapa.set(chave, (mapa.get(chave) || 0) + (l.valor || 0))
    }
    return mapa
  }, [lancamentosFiltrados])

  // Subtotais por fornecedor (linha) e totais por mês (coluna)
  const totaisCalculados = useMemo(() => {
    const totalPorFornecedor = new Map<string, number>()
    const totalPorMes = new Map<string, number>()
    let totalGeral = 0

    for (const f of fornecedoresOrdenados) {
      let subForn = 0
      for (const m of meses) {
        const v = matrizFornecedores.get(`${f.id}_${m.key}`) || 0
        subForn += v
        totalPorMes.set(m.key, (totalPorMes.get(m.key) || 0) + v)
        totalGeral += v
      }
      totalPorFornecedor.set(f.id, subForn)
    }

    return { totalPorFornecedor, totalPorMes, totalGeral }
  }, [fornecedoresOrdenados, meses, matrizFornecedores])

  const formatBRL = (val: number) =>
    val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  return (
    <div className="space-y-4">
      {/* Barra de controle linear */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-bold text-slate-900 uppercase tracking-wide">
            Grade de CMV / Boletos — Fornecedor × Meses
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Matriz de fornecedores (linhas) × competências (colunas), com subtotal por fornecedor
            mês a mês e total geral. Texto linear sem badges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor Loja */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Loja:</span>
            <Select value={lojaFiltroId} onValueChange={setLojaFiltroId}>
              <SelectTrigger className="h-8 w-44 text-xs bg-white">
                <SelectValue placeholder="Todas as Lojas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas" className="text-xs">
                  Todas as Lojas
                </SelectItem>
                {lojas.map((lj) => (
                  <SelectItem key={lj.id} value={lj.id} className="text-xs">
                    {lj.codigo} — {lj.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Seletor de Ano */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium">Ano:</span>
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

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={carregarDados}
            disabled={carregando}
            className="h-8 text-xs gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Tabela Matricial de Fornecedores */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800 uppercase tracking-wide">
            Matriz de CMV / Boletos por Fornecedor ({anoFiltro})
          </span>
          <span className="font-mono text-slate-600">
            Total Geral: {formatBRL(totaisCalculados.totalGeral)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 font-semibold">
              <tr>
                <th className="p-2.5 sticky left-0 bg-slate-100 z-10 min-w-[220px]">Fornecedor</th>
                {meses.map((m) => (
                  <th key={m.key} className="p-2.5 text-right min-w-[95px]">
                    {m.label}
                  </th>
                ))}
                <th className="p-2.5 text-right min-w-[120px] bg-slate-200/80 font-bold">
                  Subtotal Fornecedor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fornecedoresOrdenados.length === 0 ? (
                <tr>
                  <td colSpan={meses.length + 2} className="p-6 text-center text-slate-500">
                    Nenhum lançamento de fornecedor/boleto encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                fornecedoresOrdenados.map((f) => {
                  const subtotal = totaisCalculados.totalPorFornecedor.get(f.id) || 0
                  return (
                    <tr key={f.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-medium text-slate-900 sticky left-0 bg-white hover:bg-slate-50">
                        {f.nome}
                      </td>
                      {meses.map((m) => {
                        const val = matrizFornecedores.get(`${f.id}_${m.key}`) || 0
                        return (
                          <td
                            key={m.key}
                            className={`p-2.5 text-right font-mono whitespace-nowrap ${
                              val > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                            }`}
                          >
                            {val > 0 ? formatBRL(val) : '—'}
                          </td>
                        )
                      })}
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap bg-slate-50">
                        {subtotal > 0 ? formatBRL(subtotal) : '—'}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
              <tr>
                <td className="p-2.5 sticky left-0 bg-slate-100 z-10 font-bold">TOTAL GERAL</td>
                {meses.map((m) => {
                  const totalMes = totaisCalculados.totalPorMes.get(m.key) || 0
                  return (
                    <td key={m.key} className="p-2.5 text-right font-mono whitespace-nowrap">
                      {totalMes > 0 ? formatBRL(totalMes) : '—'}
                    </td>
                  )
                })}
                <td className="p-2.5 text-right font-mono whitespace-nowrap text-amber-950 bg-slate-200">
                  {formatBRL(totaisCalculados.totalGeral)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}
