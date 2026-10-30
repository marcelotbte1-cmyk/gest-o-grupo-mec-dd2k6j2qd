import React, { useState, useEffect, useMemo } from 'react'
import type { Loja } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RefreshCw, Download } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import pb from '@/lib/pocketbase/client'
import type { DespesaLancamento, DespesaParcela } from '@/types'
import { carregarDadosDreGradeAno, type CelulaDreIloGrade } from '@/services/despesas'
import { ModalTrocarLojaLancamento } from '@/components/despesas/ModalTrocarLojaLancamento'
import { ModalConfirmarExclusaoLancamento } from '@/components/despesas/ModalConfirmarExclusaoLancamento'

export interface FechamentoMesLojaTabProps {
  lojas: Loja[]
  formatBRL: (v: number) => string
  usuarioId?: string
  podeGerenciar?: boolean
  onLancamentoAlterado?: () => void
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

export const FechamentoMesLojaTab: React.FC<FechamentoMesLojaTabProps> = ({
  lojas,
  formatBRL,
  usuarioId,
  podeGerenciar = true,
  onLancamentoAlterado,
}) => {
  const anoAtual = new Date().getFullYear()
  const [anoFiltro, setAnoFiltro] = useState<number>(anoAtual >= 2026 ? anoAtual : 2026)
  const [carregando, setCarregando] = useState<boolean>(true)

  // Mapas de DRE / ILO completos (Faturamento, Despesas Caixa, CMV, Resultado)
  const [mapaCelulaDre, setMapaCelulaDre] = useState<Map<string, CelulaDreIloGrade>>(new Map())
  const [mapaTotalLojaDre, setMapaTotalLojaDre] = useState<Map<number, CelulaDreIloGrade>>(
    new Map(),
  )
  const [mapaTotalMesDre, setMapaTotalMesDre] = useState<Map<string, CelulaDreIloGrade>>(new Map())
  const [totalGeralDre, setTotalGeralDre] = useState<CelulaDreIloGrade>({
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  })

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

  // Busca e computa todos os dados de DRE/ILO do ano reutilizando a função calcularDreIloMes
  const carregarDadosMatriz = async () => {
    setCarregando(true)
    try {
      const res = await carregarDadosDreGradeAno({
        ano: anoFiltro,
        lojas,
      })
      setMapaCelulaDre(res.mapaCelula)
      setMapaTotalLojaDre(res.mapaTotalLoja)
      setMapaTotalMesDre(res.mapaTotalMes)
      setTotalGeralDre(res.totalGeral)
    } catch (err) {
      console.error('Erro ao carregar dados da grade de fechamento mês × loja:', err)
      setMapaCelulaDre(new Map())
      setMapaTotalLojaDre(new Map())
      setMapaTotalMesDre(new Map())
      setTotalGeralDre({
        faturamento: 0,
        despesas: 0,
        cmv: 0,
        resultado: 0,
        temMargem: false,
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDadosMatriz()
  }, [anoFiltro, lojas])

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

  // Modal de detalhe dos lançamentos/boletos ao clicar na célula de uma Loja × Mês
  const [modalDetalheOpen, setModalDetalheOpen] = useState<boolean>(false)
  const [celulaSelecionadaInfo, setCelulaSelecionadaInfo] = useState<{
    loja: (typeof lojasMapeadas)[0]
    competencia: string
    mesLabel: string
  } | null>(null)
  const [lancamentosCelula, setLancamentosCelula] = useState<DespesaLancamento[]>([])
  const [parcelasCelula, setParcelasCelula] = useState<DespesaParcela[]>([])
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<boolean>(false)

  // Modal Trocar Loja acionado de dentro do modal de detalhe
  const [modalTrocarLojaOpen, setModalTrocarLojaOpen] = useState<boolean>(false)
  const [lancamentoParaTroca, setLancamentoParaTroca] = useState<DespesaLancamento | null>(null)

  // Modal Excluir Lançamento acionado de dentro do modal de detalhe
  const [modalExcluirOpen, setModalExcluirOpen] = useState<boolean>(false)
  const [lancamentoParaExclusao, setLancamentoParaExclusao] = useState<DespesaLancamento | null>(
    null,
  )

  // Abre modal de detalhe para a célula clicada
  const abrirDetalheCelula = async (
    itemLoja: (typeof lojasMapeadas)[0],
    competencia: string,
    mesLabel: string,
  ) => {
    setCelulaSelecionadaInfo({
      loja: itemLoja,
      competencia,
      mesLabel,
    })
    setModalDetalheOpen(true)
    setCarregandoDetalhe(true)
    setLancamentosCelula([])
    setParcelasCelula([])

    try {
      const lojaRealId = itemLoja.lojaId
      if (!lojaRealId) {
        setCarregandoDetalhe(false)
        return
      }

      // Busca lançamentos da competência para a loja
      const lancs = await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
        filter: `loja_id = '${lojaRealId}' && (competencia = '${competencia}' || data ~ '${competencia}')`,
        sort: '-data',
        expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
      })

      // Busca parcelas da loja na competência (vencimento ou pagamento no mês)
      const parc = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
        filter: `loja_id = '${lojaRealId}' && (data_vencimento ~ '${competencia}' || data_pagamento ~ '${competencia}')`,
        sort: '-data_vencimento',
        expand: 'lancamento_id,loja_id,fornecedor_id',
      })

      setLancamentosCelula(lancs)
      setParcelasCelula(parc)
    } catch (err) {
      console.error('Erro ao carregar lançamentos da célula:', err)
    } finally {
      setCarregandoDetalhe(false)
    }
  }

  // Exportação CSV da grade contendo as 4 linhas para cada loja e mês
  const handleExportarCsv = () => {
    const headers = [
      'Loja',
      'Nome',
      'Métrica',
      ...mesesCompetencia.map((m) => m.label),
      'Total da Loja (R$)',
    ]
    const rows: string[][] = [headers]

    const metricas = [
      { key: 'resultado', rotulo: 'Resultado' },
      { key: 'despesas', rotulo: 'Desp' },
      { key: 'cmv', rotulo: 'CMV' },
      { key: 'faturamento', rotulo: 'Fat' },
    ] as const

    for (const item of lojasMapeadas) {
      const tLj = mapaTotalLojaDre.get(item.numero) || {
        resultado: 0,
        despesas: 0,
        cmv: 0,
        faturamento: 0,
        temMargem: false,
      }

      for (const met of metricas) {
        const row = [item.rotulo, `"${item.lojaNomeReal}"`, met.rotulo]
        for (const m of mesesCompetencia) {
          const cel = mapaCelulaDre.get(`${item.numero}_${m.key}`) || {
            resultado: 0,
            despesas: 0,
            cmv: 0,
            faturamento: 0,
            temMargem: false,
          }
          const valor = cel[met.key]
          row.push(valor.toFixed(2).replace('.', ','))
        }
        const valTotLoja = tLj[met.key]
        row.push(valTotLoja.toFixed(2).replace('.', ','))
        rows.push(row)
      }
    }

    // Linhas de total geral (as 4 métricas)
    for (const met of metricas) {
      const rowTotal = ['TOTAL GERAL', '', met.rotulo]
      for (const m of mesesCompetencia) {
        const tMes = mapaTotalMesDre.get(m.key) || {
          resultado: 0,
          despesas: 0,
          cmv: 0,
          faturamento: 0,
          temMargem: false,
        }
        rowTotal.push(tMes[met.key].toFixed(2).replace('.', ','))
      }
      rowTotal.push(totalGeralDre[met.key].toFixed(2).replace('.', ','))
      rows.push(rowTotal)
    }

    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Fechamento_Mes_Loja_DRE_${anoFiltro}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Componente de renderização linear empilhado de uma célula (Resultado, Desp, CMV, Fat)
  const renderCelulaQuatroLinhas = (cel?: CelulaDreIloGrade) => {
    if (
      !cel ||
      (cel.faturamento === 0 && cel.despesas === 0 && cel.cmv === 0 && cel.resultado === 0)
    ) {
      return <span className="text-slate-300 font-mono">—</span>
    }

    const { resultado, despesas, cmv, faturamento } = cel
    const resultadoNegativo = resultado < 0

    return (
      <div className="space-y-0.5 text-right font-mono leading-tight py-0.5 min-w-[105px]">
        {/* Linha 1: Resultado (Fat - Desp - CMV) */}
        <div className="flex items-center justify-between gap-1 text-[11px]">
          <span className="text-slate-500 font-normal">Resultado:</span>
          <span className={`font-bold ${resultadoNegativo ? 'text-red-600' : 'text-slate-900'}`}>
            {formatBRL(resultado)}
          </span>
        </div>

        {/* Linha 2: Desp */}
        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600">
          <span className="text-slate-400">Desp:</span>
          <span>{formatBRL(despesas)}</span>
        </div>

        {/* Linha 3: CMV */}
        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600">
          <span className="text-slate-400">CMV:</span>
          <span>{formatBRL(cmv)}</span>
        </div>

        {/* Linha 4: Fat */}
        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600">
          <span className="text-slate-400">Fat:</span>
          <span>{formatBRL(faturamento)}</span>
        </div>
      </div>
    )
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
            Matriz linear das lojas L1 a L11 com as quatro linhas empilhadas por célula: Resultado,
            Desp, CMV e Fat. Valores coerentes e sincronizados com a apuração da aba DRE. Texto
            linear sem badges.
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

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={carregarDadosMatriz}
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

      {/* Resumo linear rápido dos totais anuais */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Resultado Acumulado ({anoFiltro})</div>
          <div
            className={`text-base font-bold font-mono mt-0.5 ${
              totalGeralDre.resultado < 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatBRL(totalGeralDre.resultado)}
          </div>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Total Despesas Caixa ({anoFiltro})</div>
          <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
            {formatBRL(totalGeralDre.despesas)}
          </div>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Total CMV ({anoFiltro})</div>
          <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
            {formatBRL(totalGeralDre.cmv)}
          </div>
        </div>
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-[11px] text-slate-500">Faturamento Operacional ({anoFiltro})</div>
          <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
            {formatBRL(totalGeralDre.faturamento)}
          </div>
        </div>
      </div>

      {/* GRADE CONSOLIDADA COM AS 4 LINHAS POR CÉLULA */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="font-bold text-slate-900 text-xs uppercase tracking-wide">
            Matriz Consolidada — Resultado, Despesas, CMV e Faturamento (R$)
          </span>
          <span className="text-[11px] text-slate-500 font-mono">
            Eixo: 11 Lojas (Linhas) × 12 Meses (Colunas)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="p-2 font-semibold sticky left-0 bg-slate-100 z-10 w-14">Loja</th>
                <th className="p-2 font-semibold sticky left-14 bg-slate-100 z-10 w-40">
                  Identificação
                </th>
                {mesesCompetencia.map((m) => (
                  <th key={m.key} className="p-2 font-semibold text-right min-w-[130px]">
                    {m.label}
                  </th>
                ))}
                <th className="p-2 font-semibold text-right min-w-[140px] bg-slate-200/70">
                  Total Loja
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lojasMapeadas.map((lj) => {
                const tLoja = mapaTotalLojaDre.get(lj.numero)
                return (
                  <tr key={lj.numero} className="hover:bg-slate-50/70 align-top">
                    <td className="p-2 font-bold font-mono text-slate-900 sticky left-0 bg-white hover:bg-slate-50">
                      {lj.rotulo}
                    </td>
                    <td className="p-2 text-slate-700 truncate max-w-[160px] sticky left-14 bg-white hover:bg-slate-50 font-medium">
                      {lj.lojaNomeReal}
                    </td>
                    {mesesCompetencia.map((m) => {
                      const cel = mapaCelulaDre.get(`${lj.numero}_${m.key}`)
                      return (
                        <td
                          key={m.key}
                          onClick={() => abrirDetalheCelula(lj, m.key, m.label)}
                          className="p-2 text-right cursor-pointer hover:bg-amber-50/70 transition-colors"
                          title={`Clique para detalhar boletos e lançamentos de ${lj.rotulo} em ${m.label}`}
                        >
                          {renderCelulaQuatroLinhas(cel)}
                        </td>
                      )
                    })}
                    <td className="p-2 text-right bg-slate-50/80">
                      {renderCelulaQuatroLinhas(tLoja)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900 align-top">
              <tr>
                <td className="p-2 sticky left-0 bg-slate-100 z-10 font-mono">TOTAL</td>
                <td className="p-2 sticky left-14 bg-slate-100 z-10">Total Mensal</td>
                {mesesCompetencia.map((m) => {
                  const tMes = mapaTotalMesDre.get(m.key)
                  return (
                    <td key={m.key} className="p-2 text-right">
                      {renderCelulaQuatroLinhas(tMes)}
                    </td>
                  )
                })}
                <td className="p-2 text-right bg-slate-200/90">
                  {renderCelulaQuatroLinhas(totalGeralDre)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* MODAL DETALHE DE LANÇAMENTOS E BOLETOS DA CÉLULA (COM BOTÃO "TROCAR LOJA" LINEAR) */}
      <Dialog open={modalDetalheOpen} onOpenChange={setModalDetalheOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center justify-between">
              <span>
                Lançamentos e Boletos — {celulaSelecionadaInfo?.loja.rotulo} (
                {celulaSelecionadaInfo?.loja.lojaNomeReal}) — {celulaSelecionadaInfo?.mesLabel}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <p className="text-[11px] text-slate-500">
              Visualize os lançamentos e boletos deste centro de custo. Você pode acionar{' '}
              <strong>Trocar loja</strong> em qualquer lançamento — inclusive com parcelas pagas,
              abertas ou vencidas — transferindo todo o boleto e recalculando a matriz
              automaticamente.
            </p>

            {carregandoDetalhe ? (
              <div className="py-8 text-center text-slate-500">
                Carregando lançamentos e boletos...
              </div>
            ) : lancamentosCelula.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded text-center text-slate-500">
                Nenhum lançamento registrado diretamente nesta competência para{' '}
                {celulaSelecionadaInfo?.loja.rotulo}.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="p-2 font-semibold">Data</th>
                      <th className="p-2 font-semibold">Classif.</th>
                      <th className="p-2 font-semibold">Fornecedor / Descrição</th>
                      <th className="p-2 font-semibold text-right">Valor</th>
                      <th className="p-2 font-semibold">Parcelas</th>
                      {podeGerenciar && <th className="p-2 font-semibold text-center">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lancamentosCelula.map((lanc) => {
                      const descOuForn =
                        lanc.fornecedor_nome ||
                        lanc.expand?.fornecedor_id?.nome_padronizado ||
                        lanc.expand?.descricao_id?.descricao_padronizada ||
                        lanc.expand?.grupo_id?.nome ||
                        lanc.observacao ||
                        'Lançamento'

                      const parcelasDoLanc = parcelasCelula.filter(
                        (p) => p.lancamento_id === lanc.id,
                      )
                      const temPaga = parcelasDoLanc.some((p) => p.status === 'Paga')
                      const statusLinear = temPaga
                        ? 'Contém Paga'
                        : lanc.qtd_parcelas && lanc.qtd_parcelas > 1
                          ? `${lanc.qtd_parcelas}x`
                          : '1x'

                      return (
                        <tr key={lanc.id} className="hover:bg-slate-50">
                          <td className="p-2 font-mono text-slate-700 whitespace-nowrap">
                            {lanc.data ? lanc.data.split('-').reverse().join('/') : '—'}
                          </td>
                          <td className="p-2 text-slate-700 whitespace-nowrap font-medium">
                            {lanc.classificacao || (lanc.tipo === 'fornecedor' ? 'CMV' : 'Despesa')}
                          </td>
                          <td
                            className="p-2 text-slate-900 font-medium max-w-xs truncate"
                            title={descOuForn}
                          >
                            {descOuForn}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {formatBRL(lanc.valor || 0)}
                          </td>
                          <td className="p-2 font-mono text-slate-600 whitespace-nowrap text-[11px]">
                            {statusLinear}
                          </td>
                          {podeGerenciar && (
                            <td className="p-2 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setLancamentoParaTroca(lanc)
                                    setModalTrocarLojaOpen(true)
                                  }}
                                  className="h-7 text-xs px-2.5 text-slate-700 hover:text-amber-800 hover:bg-amber-50 border-slate-300 font-medium"
                                  title="Trocar loja do lançamento e de todas as parcelas"
                                >
                                  Trocar loja
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setLancamentoParaExclusao(lanc)
                                    setModalExcluirOpen(true)
                                  }}
                                  className="h-7 text-xs px-2.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 font-medium"
                                  title="Excluir lançamento e todas as parcelas definitivamente"
                                >
                                  Excluir lançamento
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalDetalheOpen(false)}
              className="text-xs h-8"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL TROCAR LOJA ACIONADO DE DENTRO DO DETALHE DA MATRIZ */}
      <ModalTrocarLojaLancamento
        open={modalTrocarLojaOpen}
        onOpenChange={setModalTrocarLojaOpen}
        lancamento={lancamentoParaTroca}
        lojas={lojas}
        usuarioId={usuarioId || pb.authStore.record?.id || pb.authStore.model?.id}
        onSucesso={async () => {
          // 1. Remove o lançamento do modal de detalhe da loja antiga
          if (lancamentoParaTroca) {
            setLancamentosCelula((prev) => prev.filter((l) => l.id !== lancamentoParaTroca.id))
          }
          // 2. Recarrega os dados completos da matriz DRE / Caixa
          await carregarDadosMatriz()
          if (onLancamentoAlterado) {
            onLancamentoAlterado()
          }
        }}
      />

      {/* MODAL EXCLUIR LANÇAMENTO ACIONADO DE DENTRO DO DETALHE DA MATRIZ */}
      <ModalConfirmarExclusaoLancamento
        open={modalExcluirOpen}
        onOpenChange={setModalExcluirOpen}
        lancamento={lancamentoParaExclusao}
        lojas={lojas}
        usuarioId={usuarioId || pb.authStore.record?.id || pb.authStore.model?.id}
        onSucesso={async (lancExcluido) => {
          // 1. Remove o lançamento e parcelas do modal de detalhe
          setLancamentosCelula((prev) => prev.filter((l) => l.id !== lancExcluido.id))
          setParcelasCelula((prev) => prev.filter((p) => p.lancamento_id !== lancExcluido.id))
          // 2. Recarrega a matriz completa e notifica a página principal
          await carregarDadosMatriz()
          if (onLancamentoAlterado) {
            onLancamentoAlterado()
          }
        }}
      />
    </div>
  )
}
