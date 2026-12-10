import React, { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { Search, Download } from 'lucide-react'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FiltroCompetenciasMultiplas } from '@/components/despesas/FiltroCompetenciasMultiplas'
import type { Loja, DespesaGrupo, ClassificacaoDespesa } from '@/types'
import type { MesDisponivelItem, ParcelaCaixaGradeItem } from '@/services/despesas'
import { formatarDataBR } from '@/lib/formatters'

export interface AbaPagosDespesasCmvTabProps {
  parcelasCaixaBrutas: ParcelaCaixaGradeItem[]
  lojas: Loja[]
  grupos: DespesaGrupo[]
  mesesDisponiveis: MesDisponivelItem[]
  competenciasSelecionadas: string[]
  onToggleCompetencia: (chave: string) => void
  onSelecionarTodosCompetencias: () => void
  onLimparTodasCompetencias: () => void
  lojaSelecionadaId: string
  setLojaSelecionadaId: (id: string) => void
  grupoFiltroId: string
  setGrupoFiltroId: (id: string) => void
  filtroClassificacao: 'todas' | ClassificacaoDespesa
  setFiltroClassificacao: (c: 'todas' | ClassificacaoDespesa) => void
  buscaTexto: string
  setBuscaTexto: (t: string) => void
  onLimparTodosFiltros: () => void
  formatBRL: (v: number) => string
  podeGerenciar?: boolean
  onTrocarLoja?: (lancamentoId: string) => void
  onExcluirLancamento?: (lancamentoId: string) => void
}

type CampoOrdenacaoPagos =
  | 'data_pagamento'
  | 'classificacao'
  | 'loja'
  | 'grupo_fornecedor'
  | 'descricao'
  | 'parcela'
  | 'valor'

export const AbaPagosDespesasCmvTab: React.FC<AbaPagosDespesasCmvTabProps> = ({
  parcelasCaixaBrutas,
  lojas,
  grupos,
  mesesDisponiveis,
  competenciasSelecionadas,
  onToggleCompetencia,
  onSelecionarTodosCompetencias,
  onLimparTodasCompetencias,
  lojaSelecionadaId,
  setLojaSelecionadaId,
  grupoFiltroId,
  setGrupoFiltroId,
  filtroClassificacao,
  setFiltroClassificacao,
  buscaTexto,
  setBuscaTexto,
  onLimparTodosFiltros,
  formatBRL,
  podeGerenciar = false,
  onTrocarLoja,
  onExcluirLancamento,
}) => {
  const [ordenacaoPagos, setOrdenacaoPagos] = useState<EstadoOrdenacao<CampoOrdenacaoPagos>>({
    campo: 'data_pagamento',
    direcao: 'asc',
  })

  const alternarOrdenacaoPagos = (campo: CampoOrdenacaoPagos) => {
    setOrdenacaoPagos((prev) => alternarOrdenacao(prev, campo, 'asc'))
  }

  // Mapa de lojas para busca rápida de código/nome
  const mapaLojas = useMemo(() => {
    const mapa = new Map<string, Loja>()
    for (const l of lojas) {
      mapa.set(l.id, l)
    }
    return mapa
  }, [lojas])

  // Mapa de grupos para busca rápida de nome
  const mapaGrupos = useMemo(() => {
    const mapa = new Map<string, DespesaGrupo>()
    for (const g of grupos) {
      mapa.set(g.id, g)
    }
    return mapa
  }, [grupos])

  // Filtragem
  const parcelasFiltradas = useMemo(() => {
    return parcelasCaixaBrutas.filter((item) => {
      const dataEfetiva = item.dataPosicionada || item.dataPagamento || item.dataVencimento || ''
      const mesAlocado = dataEfetiva.slice(0, 7)

      // Competência / Mês alocado de caixa (dataPosicionada)
      if (competenciasSelecionadas.length > 0) {
        if (!competenciasSelecionadas.includes(mesAlocado)) {
          return false
        }
      }

      // Filtro de Loja
      if (lojaSelecionadaId !== 'todas') {
        if (item.lojaId !== lojaSelecionadaId) {
          return false
        }
      }

      // Filtro de Classificação (CMV vs Despesa)
      if (filtroClassificacao !== 'todas') {
        const classifItem: ClassificacaoDespesa = item.classificacao === 'CMV' ? 'CMV' : 'Despesa'
        if (classifItem !== filtroClassificacao) {
          return false
        }
      }

      // Filtro de Grupo (se aplicável)
      if (grupoFiltroId !== 'todos') {
        if (item.grupoId !== grupoFiltroId) {
          return false
        }
      }

      // Busca textual
      if (buscaTexto.trim()) {
        const termo = buscaTexto.toLowerCase().trim()
        const lojaObj = item.lojaId ? mapaLojas.get(item.lojaId) : undefined
        const grupoObj = item.grupoId ? mapaGrupos.get(item.grupoId) : undefined
        const lojaCodigo = lojaObj?.codigo || ''
        const lojaNome = lojaObj?.nome || ''
        const grupoNome = grupoObj?.nome || ''

        const matchData =
          dataEfetiva.toLowerCase().includes(termo) ||
          formatarDataBR(dataEfetiva).toLowerCase().includes(termo)
        const matchDesc = (item.descricao || '').toLowerCase().includes(termo)
        const matchForn = (item.fornecedorNome || '').toLowerCase().includes(termo)
        const matchGrp = grupoNome.toLowerCase().includes(termo)
        const matchLoja =
          lojaCodigo.toLowerCase().includes(termo) || lojaNome.toLowerCase().includes(termo)

        if (!matchData && !matchDesc && !matchForn && !matchGrp && !matchLoja) {
          return false
        }
      }

      return true
    })
  }, [
    parcelasCaixaBrutas,
    competenciasSelecionadas,
    lojaSelecionadaId,
    filtroClassificacao,
    grupoFiltroId,
    buscaTexto,
    mapaLojas,
    mapaGrupos,
  ])

  // Ordenação (padrão CabecalhoOrdenavel)
  const obterValorParcela = (
    p: ParcelaCaixaGradeItem,
    campo: CampoOrdenacaoPagos,
  ): string | number => {
    const dataEfetiva = p.dataPosicionada || p.dataPagamento || p.dataVencimento || ''
    switch (campo) {
      case 'data_pagamento':
        return dataEfetiva
      case 'classificacao':
        return p.classificacao || ''
      case 'loja':
        return (p.lojaId && mapaLojas.get(p.lojaId)?.codigo) || ''
      case 'grupo_fornecedor': {
        const grpNome = (p.grupoId && mapaGrupos.get(p.grupoId)?.nome) || ''
        return p.classificacao === 'CMV' ? p.fornecedorNome || grpNome : grpNome || p.fornecedorNome
      }
      case 'descricao':
        return p.descricao || ''
      case 'parcela':
        return p.numeroParcela * 1000 + p.totalParcelas
      case 'valor':
        return p.valor || 0
    }
  }

  const parcelasOrdenadas = useMemo(
    () => ordenarLista(parcelasFiltradas, ordenacaoPagos, obterValorParcela),
    [parcelasFiltradas, ordenacaoPagos, mapaLojas, mapaGrupos],
  )

  // Totais
  const totais = useMemo(() => {
    let despesas = 0
    let cmv = 0
    let geral = 0

    for (const p of parcelasFiltradas) {
      const v = p.valor || 0
      geral += v
      if (p.classificacao === 'CMV') {
        cmv += v
      } else {
        despesas += v
      }
    }

    return {
      despesas,
      cmv,
      geral,
      qtd: parcelasFiltradas.length,
    }
  }, [parcelasFiltradas])

  // Exportação XLSX
  const exportarXlsx = () => {
    const dados = parcelasOrdenadas.map((p) => {
      const lojaObj = p.lojaId ? mapaLojas.get(p.lojaId) : undefined
      const grupoObj = p.grupoId ? mapaGrupos.get(p.grupoId) : undefined
      const grupoOuForn =
        p.classificacao === 'CMV'
          ? p.fornecedorNome || grupoObj?.nome || '—'
          : grupoObj?.nome || p.fornecedorNome || '—'
      const dataEfetiva = p.dataPosicionada || p.dataPagamento || p.dataVencimento || ''

      return {
        'Data Pagamento': formatarDataBR(dataEfetiva),
        Classificação: p.classificacao === 'CMV' ? 'CMV' : 'Despesa',
        'Loja Cód': lojaObj?.codigo || '—',
        'Loja Nome': lojaObj?.nome || '—',
        'Grupo / Fornecedor': grupoOuForn,
        Descrição: p.descricao || '—',
        Parcela: `${p.numeroParcela}/${p.totalParcelas}`,
        'Valor (R$)': p.valor || 0,
        'Vencimento Original': p.dataVencimento ? formatarDataBR(p.dataVencimento) : '—',
        'Competência Caixa': dataEfetiva.slice(0, 7),
      }
    })

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(dados)

    // Formatar coluna 'Valor (R$)' com formato monetário nativo
    const colValorIndex = 7 // Coluna H (índice 7)
    for (let r = 1; r <= dados.length; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colValorIndex })
      const cell = ws[cellRef]
      if (cell && typeof cell.v === 'number') {
        cell.z = 'R$ #,##0.00'
      }
    }

    ws['!cols'] = [
      { wch: 14 }, // Data Pagamento
      { wch: 14 }, // Classificação
      { wch: 10 }, // Loja Cód
      { wch: 22 }, // Loja Nome
      { wch: 28 }, // Grupo / Fornecedor
      { wch: 32 }, // Descrição
      { wch: 10 }, // Parcela
      { wch: 14 }, // Valor
      { wch: 16 }, // Vencimento Original
      { wch: 16 }, // Competência Caixa
    ]

    XLSX.utils.book_append_sheet(wb, ws, 'Pagos')

    const nomeArquivo = `pagos_despesas_cmv_${new Date().toISOString().slice(0, 10)}.xlsx`
    XLSX.writeFile(wb, nomeArquivo)
  }

  return (
    <div className="space-y-4">
      {/* SELEÇÃO MÚLTIPLA DE MESES */}
      <FiltroCompetenciasMultiplas
        mesesDisponiveis={mesesDisponiveis}
        competenciasSelecionadas={competenciasSelecionadas}
        onToggleCompetencia={onToggleCompetencia}
        onSelecionarTodos={onSelecionarTodosCompetencias}
        onLimparTodos={onLimparTodasCompetencias}
      />

      {/* BARRA DE FILTROS (BARRA DE FILTROS COM COR DINÂMICA) */}
      <div
        className="flex flex-wrap items-center gap-2 p-3 rounded-lg border shadow-xs text-xs transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
          borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
          color: '#0f172a',
        }}
      >
        {/* Classificação: Todas / CMV / Despesa */}
        <div className="w-44">
          <Select
            value={filtroClassificacao}
            onValueChange={(v) => setFiltroClassificacao(v as 'todas' | ClassificacaoDespesa)}
          >
            <SelectTrigger
              className="h-8 text-xs font-semibold border"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                color: '#0f172a',
              }}
            >
              <SelectValue placeholder="Classificação" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas" className="text-xs">
                Classificação: Todas
              </SelectItem>
              <SelectItem value="CMV" className="text-xs">
                Apenas CMV
              </SelectItem>
              <SelectItem value="Despesa" className="text-xs">
                Apenas Despesa
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Seletor Loja */}
        <div className="w-48">
          <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
            <SelectTrigger
              className="h-8 text-xs font-semibold border"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                color: '#0f172a',
              }}
            >
              <SelectValue placeholder="Todas as Lojas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas" className="text-xs">
                Todas as Lojas
              </SelectItem>
              {lojas.map((l) => (
                <SelectItem key={l.id} value={l.id} className="text-xs">
                  {l.codigo} — {l.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Seletor Grupo */}
        <div className="w-44">
          <Select value={grupoFiltroId} onValueChange={setGrupoFiltroId}>
            <SelectTrigger
              className="h-8 text-xs font-semibold border"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                color: '#0f172a',
              }}
            >
              <SelectValue placeholder="Todos os Grupos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">
                Todos os Grupos
              </SelectItem>
              {grupos.map((g) => (
                <SelectItem key={g.id} value={g.id} className="text-xs">
                  {g.nome} ({g.marca})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Busca textual */}
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
          <Input
            type="text"
            placeholder="Buscar por data, descrição, fornecedor ou grupo..."
            value={buscaTexto}
            onChange={(e) => setBuscaTexto(e.target.value)}
            className="h-8 pl-8 text-xs font-medium border"
            style={{
              backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
              borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
              color: '#0f172a',
            }}
          />
        </div>

        {/* Botão Limpar Filtros */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLimparTodosFiltros}
          className="h-8 text-xs font-semibold border shadow-xs"
          style={{
            backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
            borderColor: 'var(--cor-cabecalho-borda, #d97706)',
            color: 'var(--cor-cabecalho-texto, #000000)',
          }}
          title="Redefinir filtros"
        >
          Limpar Filtros
        </Button>

        {/* Botão Exportar XLSX */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={exportarXlsx}
          className="h-8 text-xs font-semibold border gap-1.5 shadow-xs"
          style={{
            backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
            borderColor: 'var(--cor-cabecalho-borda, #d97706)',
            color: 'var(--cor-cabecalho-texto, #000000)',
          }}
          title="Exportar parcelas pagas filtradas para Excel"
        >
          <Download className="w-3.5 h-3.5" />
          Exportar XLSX ({parcelasFiltradas.length})
        </Button>
      </div>

      {/* CARD DE RESUMO / TOTAIS (TEXTO LINEAR, SEM BADGES) */}
      <div
        className="p-3.5 rounded-lg border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
          borderColor: 'var(--cor-cabecalho-borda, #d97706)',
          color: 'var(--cor-cabecalho-texto, #000000)',
        }}
      >
        <div>
          <span className="font-bold text-black uppercase tracking-wide">
            Parcelas Pagas (Regime de Caixa)
          </span>
          <p className="text-[11px] text-black/80 font-medium mt-0.5">
            Posicionadas pela data efetiva de pagamento/baixa. Listagem linear sem badges, com
            totais consolidados.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          <div>
            <span className="text-black/80 font-semibold mr-1">Qtd Parcelas:</span>
            <span className="font-bold text-black">{totais.qtd}</span>
          </div>
          <div>
            <span className="text-black/80 font-semibold mr-1">Despesas Pagas:</span>
            <span className="font-bold text-black">{formatBRL(totais.despesas)}</span>
          </div>
          <div>
            <span className="text-black/80 font-semibold mr-1">CMV Pago:</span>
            <span className="font-bold text-black">{formatBRL(totais.cmv)}</span>
          </div>
          <div>
            <span className="text-black/80 font-semibold mr-1">Total Geral Pago:</span>
            <span className="font-bold text-black">{formatBRL(totais.geral)}</span>
          </div>
        </div>
      </div>

      {/* TABELA DETALHADA DE PAGOS (TEXTO LINEAR, SEM BADGES, SEM AUDITORIA) */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <CabecalhoOrdenavel
                  campo="data_pagamento"
                  label="Data Pagamento"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                <CabecalhoOrdenavel
                  campo="classificacao"
                  label="Classificação"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                <CabecalhoOrdenavel
                  campo="loja"
                  label="Loja"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                <CabecalhoOrdenavel
                  campo="grupo_fornecedor"
                  label="Grupo / Fornecedor"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                <CabecalhoOrdenavel
                  campo="descricao"
                  label="Descrição"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  className="p-2.5 font-semibold"
                />
                <CabecalhoOrdenavel
                  campo="parcela"
                  label="Parcela"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  alinhamento="center"
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                <CabecalhoOrdenavel
                  campo="valor"
                  label="Valor"
                  ordenacao={ordenacaoPagos}
                  onOrdenar={alternarOrdenacaoPagos}
                  alinhamento="right"
                  className="p-2.5 font-semibold whitespace-nowrap"
                />
                {podeGerenciar && (
                  <th className="p-2.5 font-semibold text-center whitespace-nowrap">Ações</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parcelasOrdenadas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Nenhuma parcela paga encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                parcelasOrdenadas.map((p) => {
                  const lojaObj = p.lojaId ? mapaLojas.get(p.lojaId) : undefined
                  const grupoObj = p.grupoId ? mapaGrupos.get(p.grupoId) : undefined
                  const grupoOuForn =
                    p.classificacao === 'CMV'
                      ? p.fornecedorNome || grupoObj?.nome || '—'
                      : grupoObj?.nome || p.fornecedorNome || '—'
                  const dataEfetiva = p.dataPosicionada || p.dataPagamento || p.dataVencimento || ''

                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      {/* Data Pagamento (Data efetiva da baixa no regime de caixa) */}
                      <td className="p-2.5 font-mono whitespace-nowrap text-slate-800">
                        {formatarDataBR(dataEfetiva)}
                      </td>

                      {/* Classificação: texto linear sem badges */}
                      <td className="p-2.5 whitespace-nowrap font-medium text-slate-700">
                        {p.classificacao === 'CMV' ? 'CMV' : 'Despesa'}
                      </td>

                      {/* Loja */}
                      <td className="p-2.5 whitespace-nowrap text-slate-800 font-medium">
                        {lojaObj?.codigo || '—'}
                      </td>

                      {/* Grupo / Fornecedor */}
                      <td
                        className="p-2.5 font-medium text-slate-900 max-w-xs truncate"
                        title={grupoOuForn}
                      >
                        {grupoOuForn}
                      </td>

                      {/* Descrição */}
                      <td
                        className="p-2.5 text-slate-700 max-w-sm truncate"
                        title={p.descricao || '—'}
                      >
                        {p.descricao || '—'}
                      </td>

                      {/* Parcela (x/y) */}
                      <td className="p-2.5 text-center font-mono text-slate-600 whitespace-nowrap">
                        {p.numeroParcela}/{p.totalParcelas}
                      </td>

                      {/* Valor */}
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBRL(p.valor || 0)}
                      </td>

                      {/* Ações para Administrador e Financeiro: Trocar loja e Excluir lançamento */}
                      {podeGerenciar && (
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            {onTrocarLoja && p.lancamentoId && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onTrocarLoja(p.lancamentoId)}
                                className="h-7 text-[11px] px-2 text-slate-700 hover:text-amber-800 hover:bg-amber-50 border-slate-300 font-medium"
                                title="Trocar loja do lançamento e de todas as parcelas (inclusive Pagas)"
                              >
                                Trocar loja
                              </Button>
                            )}
                            {onExcluirLancamento && p.lancamentoId && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => onExcluirLancamento(p.lancamentoId)}
                                className="h-7 text-[11px] px-2 text-rose-600 hover:text-rose-800 hover:bg-rose-50 font-medium"
                                title="Excluir lançamento e todas as parcelas definitivamente"
                              >
                                Excluir lançamento
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
            {parcelasOrdenadas.length > 0 && (
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs">
                <tr>
                  <td colSpan={5} className="p-2.5 text-slate-800 uppercase tracking-wide">
                    Total Geral ({parcelasOrdenadas.length} parcela(s) listada(s))
                  </td>
                  <td className="p-2.5 text-center font-mono text-slate-500">—</td>
                  <td className="p-2.5 text-right font-mono font-bold text-amber-900 text-sm whitespace-nowrap">
                    {formatBRL(totais.geral)}
                  </td>
                  {podeGerenciar && (
                    <td className="p-2.5 text-center font-mono text-slate-400">—</td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  )
}
