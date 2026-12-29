import React, { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Loja, MetaMensal } from '@/types'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import { Loader2, FileBarChart2 } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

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

type Segmento = 'havaianas' | 'under_down' | 'cacau' | 'pingo_doce'

interface LinhaRelatorio {
  loja: Loja
  segmento: Segmento
  meta: MetaMensal | null
}

interface GrupoColuna {
  id: string
  titulo: string
  segmentos: Segmento[]
  extrairMeta: (m: MetaMensal | null) => number | null
}

// Colunas por segmento (regra do pedido):
// Havaianas e Under Down → M1, M2, M3 | Cacau Show → Meta MeC, Meta Cacau | Pingo Doce → M1, M2
// Mesmo mapeamento da grade histórica (Metas.tsx): Cacau MeC = meta_1 || meta_mec,
// Meta Cacau = meta_2 || meta_cacau. null = loja sem registro de meta na competência.
const GRUPOS_COLUNA: GrupoColuna[] = [
  {
    id: 'm1',
    titulo: 'M1',
    segmentos: ['havaianas', 'under_down', 'pingo_doce'],
    extrairMeta: (m) => (m ? m.meta_1 || 0 : null),
  },
  {
    id: 'm2',
    titulo: 'M2',
    segmentos: ['havaianas', 'under_down', 'pingo_doce'],
    extrairMeta: (m) => (m ? m.meta_2 || 0 : null),
  },
  {
    id: 'm3',
    titulo: 'M3',
    segmentos: ['havaianas', 'under_down'],
    extrairMeta: (m) => (m ? m.meta_3 || 0 : null),
  },
  {
    id: 'mec',
    titulo: 'Meta MeC',
    segmentos: ['cacau'],
    extrairMeta: (m) => (m ? m.meta_1 || m.meta_mec || 0 : null),
  },
  {
    id: 'cacau',
    titulo: 'Meta Cacau',
    segmentos: ['cacau'],
    extrairMeta: (m) => (m ? m.meta_2 || m.meta_cacau || 0 : null),
  },
]

// Classificação de segmento por loja — mesmos critérios das flags da tela de Metas
function classificarSegmentoLoja(loja: Loja): Segmento {
  const cod = (loja.codigo || '').toUpperCase()
  const nome = (loja.nome || '').toUpperCase()
  const seg = (loja.segmento || '').toUpperCase()

  const ehPingoDoce =
    ['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => cod.includes(c)) ||
    nome.includes('PINGO DOCE') ||
    seg.includes('PINGO DOCE')

  const ehUnderDown =
    ['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => cod.includes(c)) ||
    nome.includes('UNDER DOWN') ||
    seg.includes('UNDER DOWN') ||
    cod.includes('CANAIS') ||
    nome.includes('CANAIS')

  const ehHavaianas =
    ['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => cod.includes(c),
    ) ||
    nome.includes('HAVAIANAS') ||
    seg.includes('HAVAIANAS')

  if (ehPingoDoce) return 'pingo_doce'
  if (ehUnderDown) return 'under_down'
  if (ehHavaianas) return 'havaianas'
  return 'cacau'
}

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)

interface RelatorioMensalProps {
  lojas: Loja[]
}

export const RelatorioMensal: React.FC<RelatorioMensalProps> = ({ lojas }) => {
  const agora = new Date()
  const [mes, setMes] = useFiltroPersistente<number>(
    'metas',
    'relatorioMensalMes',
    agora.getMonth() + 1,
  )
  const [ano, setAno] = useFiltroPersistente<number>(
    'metas',
    'relatorioMensalAno',
    agora.getFullYear(),
  )
  const [linhas, setLinhas] = useState<LinhaRelatorio[]>([])
  const [loading, setLoading] = useState(true)

  const anosDisponiveis = useMemo(() => {
    const lista: number[] = []
    for (let a = agora.getFullYear() + 1; a >= agora.getFullYear() - 4; a--) {
      lista.push(a)
    }
    return lista
  }, [agora.getFullYear()]) // eslint-disable-line react-hooks/exhaustive-deps

  // Carrega as metas mensais da competência para todas as lojas autorizadas
  // (mesma coleção metas_mensais usada pela grade histórica / consolidação)
  useEffect(() => {
    let cancelado = false
    async function carregar() {
      setLoading(true)
      try {
        const resultados = await Promise.all(
          lojas.map(async (loja) => {
            const metas = await pb.collection('metas_mensais').getFullList<MetaMensal>({
              filter: `loja_id = '${loja.id}' && ano = ${ano}`,
              sort: 'mes',
            })
            return {
              loja,
              segmento: classificarSegmentoLoja(loja),
              meta: metas.find((m) => m.mes === mes) || null,
            }
          }),
        )
        if (!cancelado) setLinhas(resultados)
      } catch (err) {
        console.error('Erro ao carregar relatório mensal de metas:', err)
        if (!cancelado) setLinhas([])
      } finally {
        if (!cancelado) setLoading(false)
      }
    }
    carregar()
    return () => {
      cancelado = true
    }
  }, [lojas, ano, mes])

  const totalizadores = useMemo(() => {
    const porGrupo: Record<string, { somaMetas: number; somaRealizados: number }> = {}
    let metaGrupo = 0
    let realizadoGrupo = 0

    for (const grupo of GRUPOS_COLUNA) {
      porGrupo[grupo.id] = { somaMetas: 0, somaRealizados: 0 }
      for (const linha of linhas) {
        if (!grupo.segmentos.includes(linha.segmento)) continue
        const metaVal = grupo.extrairMeta(linha.meta)
        if (metaVal !== null) porGrupo[grupo.id].somaMetas += metaVal
        const real = linha.meta?.realizado_faturamento
        if (typeof real === 'number') {
          porGrupo[grupo.id].somaRealizados += real
          // Realizado do grupo somado uma única vez por loja (evita duplicar
          // quando a loja tem mais de uma coluna de meta no grupo)
          if (grupo === GRUPOS_COLUNA.find((g) => g.segmentos.includes(linha.segmento))) {
            realizadoGrupo += real
          }
        }
      }
      // Meta do grupo: soma a meta principal de cada loja uma única vez
    }

    for (const linha of linhas) {
      const primeiro = GRUPOS_COLUNA.find((g) => g.segmentos.includes(linha.segmento))
      if (!primeiro) continue
      const metaVal = primeiro.extrairMeta(linha.meta)
      if (metaVal !== null) metaGrupo += metaVal
    }

    return { porGrupo, metaGrupo, realizadoGrupo }
  }, [linhas])

  const percentConsolidado = (somaReal: number, somaMeta: number) =>
    somaReal > 0 && somaMeta > 0 ? `${((somaReal / somaMeta) * 100).toFixed(1)}%` : ''

  if (loading) {
    return (
      <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
        Carregando relatório mensal...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Controles de competência (somente visualização) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-600 font-medium">Competência:</span>
          <div className="w-40">
            <Select value={String(mes)} onValueChange={(v) => setMes(parseInt(v, 10))}>
              <SelectTrigger
                className="text-xs h-8 bg-white font-medium"
                aria-label="Mês da competência"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MESES.map((m) => (
                  <SelectItem key={m.num} value={String(m.num)} className="text-xs">
                    {m.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-28">
            <Select value={String(ano)} onValueChange={(v) => setAno(parseInt(v, 10))}>
              <SelectTrigger
                className="text-xs h-8 bg-white font-medium"
                aria-label="Ano da competência"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {anosDisponiveis.map((a) => (
                  <SelectItem key={a} value={String(a)} className="text-xs">
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <FileBarChart2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          Relatório somente visualização
        </div>
      </div>

      {/* Cards de resumo do grupo na competência */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Meta do Grupo ({MESES.find((m) => m.num === mes)?.nome}/{ano})
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatBRL(totalizadores.metaGrupo)}
          </strong>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Realizado do Grupo
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {formatBRL(totalizadores.realizadoGrupo)}
          </strong>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            % Consolidado do Grupo
          </span>
          <strong className="text-sm font-bold text-slate-900">
            {percentConsolidado(totalizadores.realizadoGrupo, totalizadores.metaGrupo) || '—'}
          </strong>
        </div>
      </div>

      {/* Grade: linhas = lojas, colunas = metas por segmento */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <caption className="sr-only">
              Relatório mensal de metas por loja e segmento na competência{' '}
              {MESES.find((m) => m.num === mes)?.nome}/{ano}
            </caption>
            <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th
                  rowSpan={2}
                  scope="col"
                  className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-56 align-bottom"
                >
                  Loja
                </th>
                {GRUPOS_COLUNA.map((g) => (
                  <th
                    key={g.id}
                    scope="colgroup"
                    colSpan={3}
                    className="p-2 text-center border-r border-slate-200 border-b bg-slate-100"
                  >
                    {g.titulo}
                  </th>
                ))}
              </tr>
              <tr>
                {GRUPOS_COLUNA.map((g) => (
                  <React.Fragment key={g.id}>
                    <th
                      scope="col"
                      className="p-2 text-right border-r border-slate-200 font-medium"
                    >
                      Meta
                    </th>
                    <th
                      scope="col"
                      className="p-2 text-right border-r border-slate-200 font-medium"
                    >
                      Realizado
                    </th>
                    <th
                      scope="col"
                      className="p-2 text-center border-r border-slate-200 font-medium"
                    >
                      % Atingido
                    </th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && (
                <tr>
                  <td
                    colSpan={1 + GRUPOS_COLUNA.length * 3}
                    className="p-6 text-center text-slate-500"
                  >
                    Nenhuma loja autorizada para o seu usuário.
                  </td>
                </tr>
              )}
              {linhas.map((linha) => {
                const real = linha.meta?.realizado_faturamento
                const temRealizado = typeof real === 'number'
                return (
                  <tr
                    key={linha.loja.id}
                    className="border-b border-slate-100 hover:bg-slate-50/60"
                  >
                    <th
                      scope="row"
                      className="p-2.5 border-r border-slate-200 sticky left-0 bg-white z-10 font-semibold text-slate-800"
                    >
                      {linha.loja.codigo} — {linha.loja.nome}
                    </th>
                    {GRUPOS_COLUNA.map((g) => {
                      if (!g.segmentos.includes(linha.segmento)) {
                        return (
                          <React.Fragment key={g.id}>
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-300">
                              —
                            </td>
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-300">
                              —
                            </td>
                            <td className="p-2.5 text-center border-r border-slate-200 text-slate-300">
                              —
                            </td>
                          </React.Fragment>
                        )
                      }
                      const metaVal = g.extrairMeta(linha.meta)
                      const pct =
                        temRealizado && (real as number) > 0 && metaVal !== null && metaVal > 0
                          ? (((real as number) / metaVal) * 100).toFixed(1) + '%'
                          : ''
                      return (
                        <React.Fragment key={g.id}>
                          <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                            {metaVal === null ? '—' : formatBRL(metaVal)}
                          </td>
                          <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                            {!temRealizado ? '—' : formatBRL(real as number)}
                          </td>
                          <td
                            className={`p-2.5 text-center border-r border-slate-200 font-medium ${
                              !pct
                                ? 'text-slate-400'
                                : (real as number) / (metaVal || 1) >= 1
                                  ? 'text-emerald-700'
                                  : 'text-rose-600'
                            }`}
                          >
                            {pct || ''}
                          </td>
                        </React.Fragment>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="bg-slate-50 font-semibold text-slate-800 border-t-2 border-slate-300">
              <tr>
                <th
                  scope="row"
                  className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-50 z-10 text-left"
                >
                  Total do Grupo
                </th>
                {GRUPOS_COLUNA.map((g) => {
                  const tot = totalizadores.porGrupo[g.id]
                  return (
                    <React.Fragment key={g.id}>
                      <td className="p-2.5 text-right border-r border-slate-200">
                        {formatBRL(tot.somaMetas)}
                      </td>
                      <td className="p-2.5 text-right border-r border-slate-200">
                        {formatBRL(tot.somaRealizados)}
                      </td>
                      <td className="p-2.5 text-center border-r border-slate-200 text-indigo-800">
                        {percentConsolidado(tot.somaRealizados, tot.somaMetas) || '—'}
                      </td>
                    </React.Fragment>
                  )
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          Atualizando dados...
        </div>
      )}
    </div>
  )
}

export default RelatorioMensal
