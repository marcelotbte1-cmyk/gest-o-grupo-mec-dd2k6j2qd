import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import {
  calcularImpostosManual,
  sugerirVencimentoDarf,
  salvarDarfManual,
  obterCompetenciaAnterior,
  type LinhaGradeImpostosView,
} from '@/services/impostos'
import { obterTotalDespesasPorCnpjCompetencia } from '@/services/despesas'
import { Calendar, DollarSign, Calculator, Info, AlertCircle } from 'lucide-react'

export interface ModalLancamentoDarfProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lojaId: string
  lojaNome: string
  lojaCodigo: string
  empresaId?: string
  linhaExistente?: LinhaGradeImpostosView | null
  competenciaPredefinida?: string
  ehLucroPresumido?: boolean
  faturamentoMesAnteriorPadrao?: number
  onSalvoComSucesso: () => void
}

export const ModalLancamentoDarf: React.FC<ModalLancamentoDarfProps> = ({
  open,
  onOpenChange,
  lojaId,
  lojaNome,
  lojaCodigo,
  empresaId,
  linhaExistente,
  competenciaPredefinida,
  ehLucroPresumido = false,
  faturamentoMesAnteriorPadrao,
  onSalvoComSucesso,
}) => {
  const { toast } = useToast()

  const codLojaNorm = (lojaCodigo || '').toLowerCase().replace(/\s+/g, '')
  const nomeLojaNorm = (lojaNome || '').toLowerCase()
  const ehL01 =
    ehLucroPresumido ||
    codLojaNorm === 'loja01' ||
    codLojaNorm === 'l1' ||
    codLojaNorm === 'l01' ||
    (nomeLojaNorm.includes('taubaté shopping') && nomeLojaNorm.includes('cacau'))

  // Formulário
  const [competencia, setCompetencia] = useState<string>('')
  const [dataVencimento, setDataVencimento] = useState<string>('')
  const [mesPagamento, setMesPagamento] = useState<string>('')
  const [faturamentoBase, setFaturamentoBase] = useState<string>('')
  const [origemFaturamento, setOrigemFaturamento] = useState<string>('Metas — realizado')
  const [faturamentoMesAnterior, setFaturamentoMesAnterior] = useState<number>(0)
  const [compAnteriorNome, setCompAnteriorNome] = useState<string>('')
  const [valorImpostosTotal, setValorImpostosTotal] = useState<string>('')
  const [valorPis, setValorPis] = useState<string>('')
  const [valorCofins, setValorCofins] = useState<string>('')
  const [valorCpp, setValorCpp] = useState<string>('')
  const [valorIrpj, setValorIrpj] = useState<string>('')
  const [valorCsll, setValorCsll] = useState<string>('')
  const [valorIcmsDif, setValorIcmsDif] = useState<string>('')
  const [observacoes, setObservacoes] = useState<string>('')
  const [salvando, setSalvando] = useState(false)
  const [totalDespesasCnpj, setTotalDespesasCnpj] = useState<number | null>(null)
  const [qtdDespesasCnpj, setQtdDespesasCnpj] = useState<number>(0)
  const [carregandoDespesas, setCarregandoDespesas] = useState(false)

  // Consulta despesas da competência por CNPJ (módulo de despesas e fornecedores)
  useEffect(() => {
    async function carregarDespesasCnpj() {
      if (!competencia) {
        setTotalDespesasCnpj(null)
        setQtdDespesasCnpj(0)
        return
      }
      setCarregandoDespesas(true)
      try {
        const resumoDesp = await obterTotalDespesasPorCnpjCompetencia(competencia)
        // Se temos o CNPJ ou somamos de todas as lojas vinculadas
        let total = 0
        let qtd = 0
        for (const item of resumoDesp) {
          total += item.totalDespesas
          qtd += item.quantidadeLancamentos
        }
        setTotalDespesasCnpj(total)
        setQtdDespesasCnpj(qtd)
      } catch (e) {
        console.error('Erro ao buscar despesas para impostos:', e)
        setTotalDespesasCnpj(null)
      } finally {
        setCarregandoDespesas(false)
      }
    }
    carregarDespesasCnpj()
  }, [competencia])

  // Ao abrir o modal, preencher campos
  useEffect(() => {
    if (!open) return

    if (linhaExistente) {
      setCompetencia(linhaExistente.competencia)
      setDataVencimento(linhaExistente.dataVencimento || '')
      setMesPagamento(linhaExistente.mesPagamento || '')
      setFaturamentoBase(linhaExistente.faturamento > 0 ? String(linhaExistente.faturamento) : '')
      setOrigemFaturamento(linhaExistente.origemFaturamentoBase || 'Metas — realizado')
      setFaturamentoMesAnterior(linhaExistente.darfMesAnteriorFat || 0)
      setCompAnteriorNome(
        linhaExistente.darfMesAnteriorComp || obterCompetenciaAnterior(linhaExistente.competencia),
      )
      setValorImpostosTotal(linhaExistente.impostos > 0 ? String(linhaExistente.impostos) : '')
      setValorPis(linhaExistente.valorPis ? String(linhaExistente.valorPis) : '')
      setValorCofins(linhaExistente.valorCofins ? String(linhaExistente.valorCofins) : '')
      setValorCpp(linhaExistente.valorCpp ? String(linhaExistente.valorCpp) : '')
      setValorIrpj(linhaExistente.valorIrpj ? String(linhaExistente.valorIrpj) : '')
      setValorCsll(linhaExistente.valorCsll ? String(linhaExistente.valorCsll) : '')
      setValorIcmsDif(linhaExistente.valorIcmsDif ? String(linhaExistente.valorIcmsDif) : '')
      setObservacoes(linhaExistente.observacoes || '')
    } else {
      const compInicial =
        competenciaPredefinida ||
        (() => {
          const hoje = new Date()
          const ano = hoje.getFullYear()
          const mes = String(hoje.getMonth() + 1).padStart(2, '0')
          return `${ano}-${mes}`
        })()

      setCompetencia(compInicial)
      const sug = sugerirVencimentoDarf(compInicial)
      setDataVencimento(sug.data_vencimento)
      setMesPagamento(sug.mes_pagamento)
      setFaturamentoBase('')
      setOrigemFaturamento('Metas — realizado')
      setFaturamentoMesAnterior(faturamentoMesAnteriorPadrao || 0)
      setCompAnteriorNome(obterCompetenciaAnterior(compInicial))
      setValorImpostosTotal('')
      setValorPis('')
      setValorCofins('')
      setValorCpp('')
      setValorIrpj('')
      setValorCsll('')
      setValorIcmsDif('')
      setObservacoes('')
    }
  }, [open, linhaExistente, competenciaPredefinida, faturamentoMesAnteriorPadrao])

  // Quando o usuário muda a competência e não está editando uma linha com vencimento fixado,
  // ou quando está cadastrando um novo mês, atualiza a sugestão do dia 20 do mês seguinte
  const handleCompetenciaChange = (novaComp: string) => {
    setCompetencia(novaComp)
    if (novaComp && /^\d{4}-\d{2}$/.test(novaComp)) {
      const sug = sugerirVencimentoDarf(novaComp)
      setDataVencimento(sug.data_vencimento)
      setMesPagamento(sug.mes_pagamento)
      setCompAnteriorNome(obterCompetenciaAnterior(novaComp))
    }
  }

  // Cálculos reativos em tempo real
  const valoresNumericos = useMemo(() => {
    const fat = parseFloat(faturamentoBase.replace(',', '.')) || 0
    const imp = parseFloat(valorImpostosTotal.replace(',', '.')) || 0
    const pis = parseFloat(valorPis.replace(',', '.')) || 0
    const cofins = parseFloat(valorCofins.replace(',', '.')) || 0
    const cpp = parseFloat(valorCpp.replace(',', '.')) || 0
    const irpj = parseFloat(valorIrpj.replace(',', '.')) || 0
    const csll = parseFloat(valorCsll.replace(',', '.')) || 0
    const icmsDif = parseFloat(valorIcmsDif.replace(',', '.')) || 0

    return { fat, imp, pis, cofins, cpp, irpj, csll, icmsDif }
  }, [
    faturamentoBase,
    valorImpostosTotal,
    valorPis,
    valorCofins,
    valorCpp,
    valorIrpj,
    valorCsll,
    valorIcmsDif,
  ])

  const calculoDerivado = useMemo(() => {
    return calcularImpostosManual({
      faturamento_base: valoresNumericos.fat,
      faturamento_mes_anterior: faturamentoMesAnterior > 0 ? faturamentoMesAnterior : undefined,
      valor_impostos: valoresNumericos.imp,
      valor_pis: valoresNumericos.pis,
      valor_cofins: valoresNumericos.cofins,
      valor_cpp: valoresNumericos.cpp,
      valor_irpj: valoresNumericos.irpj,
      valor_csll: valoresNumericos.csll,
      valor_icms_dif: valoresNumericos.icmsDif,
      eh_loja_01: ehL01,
    })
  }, [valoresNumericos, faturamentoMesAnterior, ehL01])

  // Verifica se o registro atual veio da planilha
  const ehRegistroOriginalPlanilha = useMemo(() => {
    if (!linhaExistente?.origemDados) return false
    return (
      linhaExistente.origemDados.includes('planilha') ||
      linhaExistente.origemDados === 'planilha_simples'
    )
  }, [linhaExistente])

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!lojaId) {
      toast({
        title: 'Loja não identificada',
        description: 'Selecione uma loja antes de continuar.',
        variant: 'destructive',
      })
      return
    }

    if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) {
      toast({
        title: 'Competência inválida',
        description: 'Informe o mês e ano no formato AAAA-MM.',
        variant: 'destructive',
      })
      return
    }

    const fatNum = valoresNumericos.fat
    if (fatNum <= 0 && calculoDerivado.valor_impostos <= 0) {
      toast({
        title: 'Valores não preenchidos',
        description: 'Informe ao menos o faturamento base ou o valor dos impostos.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      await salvarDarfManual({
        loja_id: lojaId,
        empresa_id: empresaId,
        competencia,
        data_vencimento: dataVencimento,
        mes_pagamento: mesPagamento,
        faturamento_base: fatNum,
        valor_impostos: calculoDerivado.valor_impostos,
        valor_pis: valoresNumericos.pis,
        valor_cofins: valoresNumericos.cofins,
        valor_cpp: valoresNumericos.cpp,
        valor_irpj: valoresNumericos.irpj,
        valor_csll: valoresNumericos.csll,
        valor_icms_dif: valoresNumericos.icmsDif,
        eh_loja_01: ehL01,
        observacoes,
      })

      toast({
        title: linhaExistente ? 'Mês atualizado' : 'Mês lançado com sucesso',
        description: `Dados fiscais de ${competencia} gravados com origem manual.`,
      })

      onOpenChange(false)
      onSalvoComSucesso()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar lançamento',
        description: err.message || 'Ocorreu uma falha ao gravar o mês.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl bg-white max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Calculator className="w-4 h-4 text-amber-600" />
            {linhaExistente ? 'Editar Competência Fiscal' : 'Lançar Mês / Competência Fiscal'} —{' '}
            {lojaCodigo}
          </DialogTitle>
          <div className="text-xs text-slate-500">
            Loja: <strong>{lojaCodigo}</strong> — {lojaNome}
          </div>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-4 py-1 text-xs">
          {/* AVISO LINEAR: Se o registro original era da planilha */}
          {ehRegistroOriginalPlanilha && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-md text-amber-900 text-xs">
              <strong>Aviso:</strong> Este mês foi importado originalmente da planilha de controle.
              Ao salvar a edição manual, a origem dos dados será atualizada para manual e ficará
              registrado que o valor foi alterado manualmente sobre a planilha.
            </div>
          )}

          {/* Seção 1: Competência e Datas */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Competência (Mês/Ano) *
              </label>
              <Input
                type="month"
                value={competencia}
                onChange={(e) => handleCompetenciaChange(e.target.value)}
                required
                className="text-xs h-8 bg-white"
              />
              <span className="text-[10px] text-slate-400 block mt-0.5">
                Permite pré-lançar meses futuros
              </span>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Vencimento DARF</label>
              <Input
                type="date"
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                className="text-xs h-8 bg-white"
              />
              <span className="text-[10px] text-slate-400 block mt-0.5">
                Sugerido: dia 20 do mês seguinte
              </span>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Mês Pagamento</label>
              <Input
                type="month"
                value={mesPagamento}
                onChange={(e) => setMesPagamento(e.target.value)}
                className="text-xs h-8 bg-white"
              />
              <span className="text-[10px] text-slate-400 block mt-0.5">
                Referência contábil de caixa
              </span>
            </div>
          </div>

          {/* Seção 2: Faturamento Base */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span>Faturamento Fiscal Base da Competência (R$) *</span>
                {/* Indicador Linear de Origem (sem badges) */}
                <span className="text-[11px] font-normal text-emerald-800">
                  • Origem: {origemFaturamento}
                </span>
              </span>
              <span className="text-[11px] font-normal text-slate-500">Ajustável manualmente</span>
            </label>
            <Input
              type="number"
              step="0.01"
              placeholder="0,00"
              value={faturamentoBase}
              onChange={(e) => {
                setFaturamentoBase(e.target.value)
                setOrigemFaturamento('manual')
              }}
              required
              className="text-xs h-9 font-mono"
            />
          </div>

          {/* Fonte Preparada: Despesas Operacionais da Competência */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">
                Fonte de Despesas Operacionais (Módulo Despesas e Fornecedores)
              </span>
              <span className="text-[11px] text-slate-500">
                {carregandoDespesas ? 'Consultando...' : `${qtdDespesasCnpj} lançamento(s)`}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-[11px]">
                Total de despesas registradas para {competencia || 'a competência'}:
              </span>
              <span className="font-mono font-bold text-slate-900">
                {totalDespesasCnpj !== null ? formatBRL(totalDespesasCnpj) : 'R$ 0,00'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              Fonte selecionável e preparada para cruzamento fiscal, sem amarração automática ao
              DARF.
            </p>
          </div>

          {/* Seção 3: Valor de Impostos (Total direto OU parcelas tributárias) */}
          <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-2">
              <span className="font-semibold text-slate-800">
                {ehL01
                  ? 'Exceção L01: Soma das Diferenças de Alíquota (ICMS Dif. + PIS + COFINS + IRPJ + CSLL)'
                  : 'Valor dos Impostos (Total direto OU Parcelas detalhadas)'}
              </span>
              <span className="text-[10px] text-slate-500">
                {ehL01
                  ? 'Simples Federal de L01 é a soma direta dessas diferenças de alíquota (não o DAS)'
                  : 'Se preencher as 5 parcelas, o total e a alíquota são somados automaticamente'}
              </span>
            </div>

            <div
              className={`grid gap-2 pt-1 ${
                ehL01 ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-5'
              }`}
            >
              {/* Campo exclusivo para L01: ICMS Dif. Alíquota */}
              {ehL01 && (
                <div>
                  <label className="text-[11px] font-semibold text-indigo-900 block mb-0.5">
                    ICMS Dif. Alíquota (R$)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0,00"
                    value={valorIcmsDif}
                    onChange={(e) => setValorIcmsDif(e.target.value)}
                    className="text-xs h-8 font-mono bg-indigo-50/40 border-indigo-200 font-medium text-indigo-950"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                  PIS (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={valorPis}
                  onChange={(e) => setValorPis(e.target.value)}
                  className="text-xs h-8 font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                  COFINS (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={valorCofins}
                  onChange={(e) => setValorCofins(e.target.value)}
                  className="text-xs h-8 font-mono"
                />
              </div>

              {/* CPP só aparece se não for L01 */}
              {!ehL01 && (
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                    CPP (R$)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0,00"
                    value={valorCpp}
                    onChange={(e) => setValorCpp(e.target.value)}
                    className="text-xs h-8 font-mono"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                  IRPJ (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={valorIrpj}
                  onChange={(e) => setValorIrpj(e.target.value)}
                  className="text-xs h-8 font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                  CSLL (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={valorCsll}
                  onChange={(e) => setValorCsll(e.target.value)}
                  className="text-xs h-8 font-mono"
                />
              </div>
            </div>

            {/* Total Geral de Impostos (editável se parcelas vazias, ou calculado se parcelas preenchidas) */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="w-full sm:w-1/2">
                <label className="font-semibold text-slate-700 block mb-0.5">
                  {calculoDerivado.usouSomaParcelas
                    ? ehL01
                      ? 'Total Impostos L01 (Soma ICMS dif + PIS + COFINS + IRPJ + CSLL)'
                      : 'Total Impostos (Soma das parcelas)'
                    : 'Total de Impostos / DARF (R$)'}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={
                    calculoDerivado.usouSomaParcelas
                      ? String(calculoDerivado.valor_impostos)
                      : valorImpostosTotal
                  }
                  onChange={(e) => setValorImpostosTotal(e.target.value)}
                  disabled={calculoDerivado.usouSomaParcelas}
                  className={`text-xs h-8 font-mono ${
                    calculoDerivado.usouSomaParcelas ? 'bg-slate-100 font-bold text-slate-800' : ''
                  }`}
                />
              </div>

              {/* CARD DE PRÉ-VISUALIZAÇÃO DA ALÍQUOTA DERIVADA COM DEFASAGEM */}
              <div className="w-full sm:w-1/2 p-2 bg-amber-50/50 border border-amber-200/70 rounded-md">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-amber-800 uppercase font-semibold block">
                    Alíquota Efetiva Calculada
                  </span>
                  <span className="text-[10px] text-amber-900 font-medium">
                    {faturamentoMesAnterior > 0
                      ? `Defasagem: Base ${compAnteriorNome || 'Mês Anterior'}`
                      : 'Base Mês Próprio'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between mt-0.5">
                  <strong className="text-sm font-bold text-amber-950 font-mono">
                    {calculoDerivado.aliquota_efetiva.toFixed(2).replace('.', ',')}%
                  </strong>
                  <span className="text-[10px] text-amber-800">
                    {formatBRL(calculoDerivado.valor_impostos)} ÷{' '}
                    {formatBRL(
                      faturamentoMesAnterior > 0 ? faturamentoMesAnterior : valoresNumericos.fat,
                    )}
                  </span>
                </div>
                {faturamentoMesAnterior > 0 && (
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    DARF de {competencia || 'competência'} ÷ Faturamento Fiscal de{' '}
                    {compAnteriorNome}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Observações */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700 block">Observações (opcional)</label>
            <Input
              type="text"
              placeholder="Ex: Guia paga em 18/08, ajuste de apuração ou pré-lançamento"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="text-xs h-8"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={salvando}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={salvando}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              {salvando ? 'Salvando...' : linhaExistente ? 'Salvar Alterações' : 'Lançar Mês'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
