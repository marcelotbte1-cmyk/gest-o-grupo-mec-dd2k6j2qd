import React, { useMemo, useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { DespesaGrupo, DespesaLancamento, DespesaParcela, Loja } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RefreshCw, Download } from 'lucide-react'

export interface GradeDespesasGruposTabProps {
  lojas: Loja[]
  competenciasDisponiveis: string[]
  competenciaInicial?: string
}

export function GradeDespesasGruposTab({
  lojas,
  competenciasDisponiveis,
  competenciaInicial,
}: GradeDespesasGruposTabProps) {
  const [lojaFiltroId, setLojaFiltroId] = useState<string>('todas')
  const [anoFiltro, setAnoFiltro] = useState<number>(2026)
  const [carregando, setCarregando] = useState<boolean>(false)
  const [lancamentos, setLancamentos] = useState<DespesaLancamento[]>([])
  const [gruposCadastrados, setGruposCadastrados] = useState<DespesaGrupo[]>([])

  const carregarDados = async () => {
    setCarregando(true)
    try {
      // Busca lançamentos com tipo despesa e classificação Despesa do ano e lista de grupos
      // Exclui lançamentos tipo='despesa' com classificação='CMV' (ex.: Mercadoria para Degustação)
      const filterAno = `tipo = 'despesa' && classificacao = 'Despesa' && competencia ~ '${anoFiltro}'`
      const [res, grps] = await Promise.all([
        pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
          filter: filterAno,
          expand: 'grupo_id,loja_id,descricao_id',
          sort: 'created',
        }),
        pb.collection('despesas_grupos').getFullList<DespesaGrupo>(),
      ])
      setLancamentos(res)
      setGruposCadastrados(grps)
    } catch (err) {
      console.error('Erro ao carregar despesas para grade de grupos:', err)
      setLancamentos([])
      setGruposCadastrados([])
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

  // Filtra por loja e assegura classificacao = 'Despesa' (excluindo CMV mesmo que tipo='despesa')
  const lancamentosFiltrados = useMemo(() => {
    const apenasDespesas = lancamentos.filter((l) => (l.classificacao || 'Despesa') === 'Despesa')
    if (lojaFiltroId === 'todas') return apenasDespesas
    return apenasDespesas.filter((l) => l.loja_id === lojaFiltroId)
  }, [lancamentos, lojaFiltroId])

  const mapaGruposCadastrados = useMemo(() => {
    const map = new Map<string, DespesaGrupo>()
    for (const g of gruposCadastrados) {
      map.set(g.id, g)
    }
    return map
  }, [gruposCadastrados])

  // Extrai lista única de Grupos na ordem de aparição da planilha
  const gruposOrdenados = useMemo(() => {
    const gruposMap = new Map<string, { nome: string; excluir_dre: boolean }>()
    for (const l of lancamentosFiltrados) {
      const grupoObj =
        (l.expand?.grupo_id as DespesaGrupo | undefined) ||
        (l.grupo_id ? mapaGruposCadastrados.get(l.grupo_id) : undefined)
      const gNome =
        grupoObj?.nome ||
        (l.observacao?.includes('Importado') ? l.fornecedor_nome : '') ||
        'Despesas Gerais'
      const gNomeFormatado = capitalizarTitulo(gNome)
      const gId = l.grupo_id || gNomeFormatado
      if (!gruposMap.has(gId)) {
        gruposMap.set(gId, {
          nome: gNomeFormatado,
          excluir_dre: Boolean(grupoObj?.excluir_dre),
        })
      }
    }
    return Array.from(gruposMap.entries()).map(([id, info]) => ({
      id,
      nome: info.nome,
      excluir_dre: info.excluir_dre,
    }))
  }, [lancamentosFiltrados, mapaGruposCadastrados])

  // Matriz [grupoId_mesKey] -> valor total
  const matrizGrupos = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const l of lancamentosFiltrados) {
      const gNome =
        l.expand?.grupo_id?.nome ||
        (l.observacao?.includes('Importado') ? l.fornecedor_nome : '') ||
        'Despesas Gerais'
      const gNomeFormatado = capitalizarTitulo(gNome)
      const gId = l.grupo_id || gNomeFormatado
      const mesKey = l.competencia || (l.data || '').slice(0, 7)
      const chave = `${gId}_${mesKey}`
      mapa.set(chave, (mapa.get(chave) || 0) + (l.valor || 0))
    }
    return mapa
  }, [lancamentosFiltrados])

  // Grupos normais (DRE) e grupos excluídos do DRE (apenas os que têm valor > 0 no período)
  const gruposNormais = useMemo(() => {
    return gruposOrdenados.filter((g) => !g.excluir_dre)
  }, [gruposOrdenados])

  const gruposExcluidosComValor = useMemo(() => {
    return gruposOrdenados.filter((g) => {
      if (!g.excluir_dre) return false
      // Verifica se tem algum valor no período
      return meses.some((m) => (matrizGrupos.get(`${g.id}_${m.key}`) || 0) > 0)
    })
  }, [gruposOrdenados, meses, matrizGrupos])

  // Subtotais por grupo (linha) e totais por mês (coluna)
  // TOTAL GERAL da matriz agora inclui SOMENTE grupos onde excluir_dre !== true
  // Totais Fora do DRE e Total Geral + Fora do DRE calculados separadamente
  const totaisCalculados = useMemo(() => {
    const totalPorGrupo = new Map<string, number>()
    const totalPorMes = new Map<string, number>()
    let totalGeral = 0

    // Calcula subtotal para cada grupo da lista geral
    for (const g of gruposOrdenados) {
      let subGrupo = 0
      for (const m of meses) {
        const v = matrizGrupos.get(`${g.id}_${m.key}`) || 0
        subGrupo += v
      }
      totalPorGrupo.set(g.id, subGrupo)
    }

    // TOTAL GERAL da matriz: soma APENAS os grupos normais (sem excluir_dre)
    for (const g of gruposNormais) {
      for (const m of meses) {
        const v = matrizGrupos.get(`${g.id}_${m.key}`) || 0
        totalPorMes.set(m.key, (totalPorMes.get(m.key) || 0) + v)
        totalGeral += v
      }
    }

    // Totais dos grupos Fora do DRE por mês e geral
    const totalForaDrePorMes = new Map<string, number>()
    let totalForaDreGeral = 0
    for (const g of gruposExcluidosComValor) {
      for (const m of meses) {
        const v = matrizGrupos.get(`${g.id}_${m.key}`) || 0
        totalForaDrePorMes.set(m.key, (totalForaDrePorMes.get(m.key) || 0) + v)
        totalForaDreGeral += v
      }
    }

    return {
      totalPorGrupo,
      totalPorMes,
      totalGeral,
      totalForaDrePorMes,
      totalForaDreGeral,
      totalTudoGeral: totalGeral + totalForaDreGeral,
    }
  }, [gruposOrdenados, gruposNormais, gruposExcluidosComValor, meses, matrizGrupos])

  const formatBRL = (val: number) =>
    val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  return (
    <div className="space-y-4">
      {/* Barra de controle */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-bold text-slate-900 uppercase tracking-wide">
            Grade de Despesas — Grupo de Despesa × Meses
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Matriz de grupos de despesa (linhas) × competências (colunas), com subtotal por grupo e
            total geral. Texto linear sem badges.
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

      {/* Tabela Matricial */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800 uppercase tracking-wide">
            Matriz de Despesas por Grupo ({anoFiltro})
          </span>
          <span className="font-mono text-slate-600">
            Total Geral: {formatBRL(totaisCalculados.totalGeral)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 font-semibold">
              <tr>
                <th className="p-2.5 sticky left-0 bg-slate-100 z-10 min-w-[220px]">
                  Grupo de Despesa
                </th>
                <th className="p-2.5 text-center min-w-[95px]">Excluir DRE</th>
                {meses.map((m) => (
                  <th key={m.key} className="p-2.5 text-right min-w-[95px]">
                    {m.label}
                  </th>
                ))}
                <th className="p-2.5 text-right min-w-[120px] bg-slate-200/80 font-bold">
                  Subtotal Grupo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gruposOrdenados.length === 0 ? (
                <tr>
                  <td colSpan={meses.length + 3} className="p-6 text-center text-slate-500">
                    Nenhum grupo de despesas encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                gruposOrdenados.map((g) => {
                  const subtotal = totaisCalculados.totalPorGrupo.get(g.id) || 0
                  return (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-medium text-slate-900 sticky left-0 bg-white hover:bg-slate-50">
                        {g.nome}
                      </td>
                      <td className="p-2.5 text-center text-slate-700 font-medium">
                        {g.excluir_dre ? 'Sim' : 'Não'}
                      </td>
                      {meses.map((m) => {
                        const val = matrizGrupos.get(`${g.id}_${m.key}`) || 0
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
            <tfoot className="border-t-2 border-slate-300 font-bold text-slate-900">
              {/* Linha 1: TOTAL GERAL (exclui grupos excluir_dre) */}
              <tr className="bg-slate-100 font-bold">
                <td className="p-2.5 sticky left-0 bg-slate-100 z-10 font-bold">TOTAL GERAL</td>
                <td className="p-2.5 text-center text-slate-400 font-normal">—</td>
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

              {/* Linhas de cada grupo excluir_dre com valores no período (itálico/cinza) */}
              {gruposExcluidosComValor.map((g) => {
                const subtotal = totaisCalculados.totalPorGrupo.get(g.id) || 0
                return (
                  <tr
                    key={`fora_${g.id}`}
                    className="bg-slate-50/70 text-slate-500 italic font-normal"
                  >
                    <td className="p-2.5 sticky left-0 bg-slate-50/70 z-10 text-slate-600">
                      {g.nome} (fora do DRE)
                    </td>
                    <td className="p-2.5 text-center text-slate-400 font-normal">Sim</td>
                    {meses.map((m) => {
                      const val = matrizGrupos.get(`${g.id}_${m.key}`) || 0
                      return (
                        <td
                          key={m.key}
                          className="p-2.5 text-right font-mono whitespace-nowrap text-slate-500"
                        >
                          {val > 0 ? formatBRL(val) : '—'}
                        </td>
                      )
                    })}
                    <td className="p-2.5 text-right font-mono whitespace-nowrap text-slate-600 bg-slate-100/70">
                      {subtotal > 0 ? formatBRL(subtotal) : '—'}
                    </td>
                  </tr>
                )
              })}

              {/* Linha: Total Fora do DRE (se houver grupos fora do DRE com valor) */}
              {gruposExcluidosComValor.length > 0 && (
                <tr className="bg-slate-100/80 font-semibold text-slate-700">
                  <td className="p-2.5 sticky left-0 bg-slate-100/80 z-10">Total Fora do DRE</td>
                  <td className="p-2.5 text-center text-slate-400 font-normal">—</td>
                  {meses.map((m) => {
                    const totalMesFora = totaisCalculados.totalForaDrePorMes.get(m.key) || 0
                    return (
                      <td key={m.key} className="p-2.5 text-right font-mono whitespace-nowrap">
                        {totalMesFora > 0 ? formatBRL(totalMesFora) : '—'}
                      </td>
                    )
                  })}
                  <td className="p-2.5 text-right font-mono whitespace-nowrap bg-slate-200/70">
                    {formatBRL(totaisCalculados.totalForaDreGeral)}
                  </td>
                </tr>
              )}

              {/* Linha final: Total Geral + Fora do DRE com a soma de tudo */}
              <tr className="bg-slate-200/90 font-bold text-slate-900 border-t border-slate-300">
                <td className="p-2.5 sticky left-0 bg-slate-200/90 z-10 font-bold">
                  Total Geral + Fora do DRE
                </td>
                <td className="p-2.5 text-center text-slate-400 font-normal">—</td>
                {meses.map((m) => {
                  const totalMes =
                    (totaisCalculados.totalPorMes.get(m.key) || 0) +
                    (totaisCalculados.totalForaDrePorMes.get(m.key) || 0)
                  return (
                    <td key={m.key} className="p-2.5 text-right font-mono whitespace-nowrap">
                      {totalMes > 0 ? formatBRL(totalMes) : '—'}
                    </td>
                  )
                })}
                <td className="p-2.5 text-right font-mono whitespace-nowrap text-amber-950 bg-slate-300">
                  {formatBRL(totaisCalculados.totalTudoGeral)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Legenda linear permanente */}
      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600">
        Grupos marcados como Excluir do DRE saem do cálculo de despesas operacionais do DRE/ILO e
        continuam no fluxo de caixa, pagamentos e conciliação.
      </div>
    </div>
  )
}
