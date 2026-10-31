import React from 'react'
import {
  LinhaRecebimentoForm,
  SubLinhaBandeira,
  TotaisRecebimentosMasterRetail,
} from '@/types/fechamentoRecebimentos'
import { Input } from '@/components/ui/input'
import { ChevronDown, ChevronRight, Coins } from 'lucide-react'

interface TabelaRecebimentosManualProps {
  linhas: LinhaRecebimentoForm[]
  totais: TotaisRecebimentosMasterRetail
  cancelamentoManual?: number
  onAlterarCancelamentoManual?: (valor: number) => void
  onChangeLinha: (
    linhaId: string,
    campo: keyof LinhaRecebimentoForm,
    valor: number | SubLinhaBandeira[],
  ) => void
  disabled?: boolean
}

export const TabelaRecebimentosManual: React.FC<TabelaRecebimentosManualProps> = ({
  linhas,
  totais,
  cancelamentoManual,
  onAlterarCancelamentoManual,
  onChangeLinha,
  disabled = false,
}) => {
  // Exibição consolidada por padrão: todas as linhas iniciam recolhidas
  const [expandidos, setExpandidos] = React.useState<Record<string, boolean>>({})

  const toggleExpansao = (id: string) => {
    setExpandidos((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(val || 0)
  }

  const handleSubLinhaChange = (
    linha: LinhaRecebimentoForm,
    subIdx: number,
    novoValorLiq: number,
  ) => {
    if (!linha.subLinhas) return
    const novasSub = linha.subLinhas.map((sb, idx) =>
      idx === subIdx ? { ...sb, valorLiquido: novoValorLiq } : sb,
    )
    onChangeLinha(linha.id, 'subLinhas', novasSub)

    // Na digitação manual das bandeiras, soma automática das bandeiras alimenta o total consolidado da linha
    const somaSub =
      Math.round(novasSub.reduce((acc, curr) => acc + (curr.valorLiquido || 0), 0) * 100) / 100
    if (linha.valor === 0 || linha.real === 0) {
      if (linha.valor === 0) onChangeLinha(linha.id, 'valor', somaSub)
      if (linha.real === 0) onChangeLinha(linha.id, 'real', somaSub)
    }
  }

  return (
    <div className="space-y-3">
      {/* Cabeçalho da Seção com layout Master Retail */}
      <div
        className="px-4 py-2.5 rounded-t-md font-serif text-lg font-bold flex items-center justify-between shadow-sm border-b transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-fundo, #1860a8)',
          color: 'var(--cor-cabecalho-texto, #ffffff)',
          borderColor: 'var(--cor-cabecalho-borda, #0c4a6e)',
        }}
      >
        <span>Recebimentos</span>
        <span
          className="text-xs font-sans font-normal opacity-90"
          style={{ color: 'var(--cor-cabecalho-texto, #ffffff)' }}
        >
          Espelho Master Retail • Digitação Manual do Caixa
        </span>
      </div>

      <div className="border border-slate-300 rounded-b-md overflow-x-auto bg-white shadow-sm">
        <table className="w-full text-xs text-left border-collapse min-w-[850px]">
          <thead className="bg-slate-100 border-b border-slate-300 text-slate-800 font-bold">
            <tr>
              <th className="p-2 border-r border-slate-200">Tp. Recebimento</th>
              <th className="p-2 text-right border-r border-slate-200 w-28">Valor</th>
              <th className="p-2 text-right border-r border-slate-200 w-28">Depósito</th>
              <th className="p-2 text-right border-r border-slate-200 w-24">Sangria</th>
              <th className="p-2 text-right border-r border-slate-200 w-28 bg-slate-50">
                Valor Bruto
              </th>
              <th className="p-2 text-right border-r border-slate-200 w-20">Taxa</th>
              <th className="p-2 text-right border-r border-slate-200 w-28 bg-slate-50">
                Valor Líquido
              </th>
              <th className="p-2 text-right border-r border-slate-200 w-28">Real</th>
              <th className="p-2 text-right w-24">Diferença</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {linhas.map((linha) => {
              const temSub = Array.isArray(linha.subLinhas) && linha.subLinhas.length > 0
              const estaExpandido = !!expandidos[linha.id]
              const isDinheiro = linha.id === 'dinheiro'
              const dif = linha.diferenca || 0
              const temDivergencia = Math.abs(dif) > 0.05

              return (
                <React.Fragment key={linha.id}>
                  <tr className="hover:bg-slate-50 transition-colors">
                    <td className="p-2 font-medium text-slate-900 border-r border-slate-200">
                      <div className="flex items-center gap-1.5">
                        {temSub ? (
                          <button
                            type="button"
                            onClick={() => toggleExpansao(linha.id)}
                            className="text-slate-500 hover:text-slate-800 focus:outline-none p-0.5"
                            title={estaExpandido ? 'Recolher bandeiras' : 'Expandir bandeiras'}
                          >
                            {estaExpandido ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="w-4" />
                        )}
                        <span>{linha.tipoRecebimento}</span>
                      </div>
                    </td>

                    {/* VALOR */}
                    <td className="p-1.5 border-r border-slate-200 text-right">
                      <Input
                        type="number"
                        step="0.01"
                        disabled={disabled}
                        value={linha.valor === 0 ? '' : linha.valor}
                        onChange={(e) =>
                          onChangeLinha(linha.id, 'valor', parseFloat(e.target.value) || 0)
                        }
                        placeholder="0,00"
                        className="h-7 text-xs text-right font-mono"
                      />
                    </td>

                    {/* DEPÓSITO (Fundo Fixo PDV) */}
                    <td className="p-1.5 border-r border-slate-200 text-right">
                      {isDinheiro ? (
                        <div className="flex items-center justify-end">
                          <Input
                            type="number"
                            step="0.01"
                            disabled={disabled}
                            value={linha.deposito === 0 ? '' : linha.deposito}
                            onChange={(e) =>
                              onChangeLinha(linha.id, 'deposito', parseFloat(e.target.value) || 0)
                            }
                            title="Fundo de troco fixo que fica no PDV (não compõe venda líquida)"
                            placeholder="0,00"
                            className="h-7 text-xs text-right font-mono font-semibold bg-amber-50/50 border-amber-200 text-amber-950"
                          />
                        </div>
                      ) : (
                        <span className="text-slate-400 font-mono pr-2">
                          {linha.deposito > 0 ? formatBRL(linha.deposito) : '0,00'}
                        </span>
                      )}
                    </td>

                    {/* SANGRIA */}
                    <td className="p-1.5 border-r border-slate-200 text-right">
                      {isDinheiro ? (
                        <Input
                          type="number"
                          step="0.01"
                          disabled={disabled}
                          value={linha.sangria === 0 ? '' : linha.sangria}
                          onChange={(e) =>
                            onChangeLinha(linha.id, 'sangria', parseFloat(e.target.value) || 0)
                          }
                          title="Sangria para caixinha (abate do dinheiro no envelope, compõe venda líquida)"
                          placeholder="0,00"
                          className="h-7 text-xs text-right font-mono"
                        />
                      ) : (
                        <span className="text-slate-400 font-mono pr-2">
                          {linha.sangria > 0 ? formatBRL(linha.sangria) : '0,00'}
                        </span>
                      )}
                    </td>

                    {/* VALOR BRUTO (calculado: Valor + Deposito - Sangria) */}
                    <td className="p-2 border-r border-slate-200 text-right font-mono font-medium bg-slate-50 text-slate-800">
                      {formatBRL(linha.valorBruto)}
                    </td>
                    {/* TAXA */}
                    <td className="p-1.5 border-r border-slate-200 text-right">
                      <Input
                        type="number"
                        step="0.01"
                        disabled={disabled}
                        value={linha.taxa === 0 ? '' : linha.taxa}
                        onChange={(e) =>
                          onChangeLinha(linha.id, 'taxa', parseFloat(e.target.value) || 0)
                        }
                        placeholder="0,00"
                        className="h-7 text-xs text-right font-mono"
                      />
                    </td>

                    {/* VALOR LÍQUIDO (calculado: Valor Bruto - Taxa) */}
                    <td className="p-2 border-r border-slate-200 text-right font-mono font-medium bg-slate-50 text-slate-900">
                      {formatBRL(linha.valorLiquido)}
                    </td>

                    {/* REAL (conferido / contado / máquina) */}
                    <td className="p-1.5 border-r border-slate-200 text-right">
                      <Input
                        type="number"
                        step="0.01"
                        disabled={disabled}
                        value={linha.real === 0 ? '' : linha.real}
                        onChange={(e) =>
                          onChangeLinha(linha.id, 'real', parseFloat(e.target.value) || 0)
                        }
                        placeholder="0,00"
                        className="h-7 text-xs text-right font-mono font-semibold"
                      />
                    </td>

                    {/* DIFERENÇA (calculado: Real - Valor Líquido) */}
                    <td
                      className={`p-2 text-right font-mono font-bold ${
                        temDivergencia
                          ? dif > 0
                            ? 'text-emerald-700 bg-emerald-50/50'
                            : 'text-rose-700 bg-rose-50/50'
                          : 'text-slate-600'
                      }`}
                    >
                      {formatBRL(linha.diferenca)}
                    </td>
                  </tr>

                  {/* Campo Especial de MOEDAS na linha Dinheiro */}
                  {isDinheiro && (
                    <tr className="bg-amber-50/30 border-b border-amber-100">
                      <td
                        colSpan={2}
                        className="p-2 pl-8 border-r border-slate-200 text-[11px] text-amber-900"
                      >
                        <div className="flex items-center gap-1.5 font-medium">
                          <Coins className="w-3.5 h-3.5 text-amber-700" />
                          <span>Moedas (entrada automática no caixinha):</span>
                        </div>
                      </td>
                      <td colSpan={2} className="p-1.5 border-r border-slate-200">
                        <Input
                          type="number"
                          step="0.01"
                          disabled={disabled}
                          value={
                            linha.moedas === 0 || linha.moedas === undefined ? '' : linha.moedas
                          }
                          onChange={(e) =>
                            onChangeLinha(linha.id, 'moedas', parseFloat(e.target.value) || 0)
                          }
                          placeholder="R$ 0,00"
                          className="h-7 text-xs text-right font-mono bg-white border-amber-300 text-amber-950 font-semibold"
                        />
                      </td>
                      <td colSpan={5} className="p-2 text-[11px] text-slate-500 italic">
                        Abate do valor em dinheiro que vai para o envelope e entra como "Entrada de
                        Moedas" no livro de caixinha.
                      </td>
                    </tr>
                  )}

                  {/* Sub-linhas de Bandeira com layout em cascata exatamente igual ao relatório */}
                  {temSub && estaExpandido && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={9} className="p-0 border-b border-slate-200">
                        <div className="pl-10 pr-4 py-2 space-y-1">
                          <div className="text-[11px] font-bold text-slate-600 flex items-center border-b border-slate-200 pb-1 mb-1 max-w-md">
                            <span className="w-48">Descrição</span>
                            <span className="w-32 text-right">Valor líquido</span>
                          </div>
                          {linha.subLinhas!.map((sub, sIdx) => (
                            <div
                              key={sub.id}
                              className="flex items-center text-xs max-w-md hover:bg-white/80 py-0.5 rounded px-1"
                            >
                              <span className="w-48 text-slate-700 font-medium">
                                {sub.descricao}
                              </span>
                              <div className="w-32 text-right">
                                <Input
                                  type="number"
                                  step="0.01"
                                  disabled={disabled}
                                  value={sub.valorLiquido === 0 ? '' : sub.valorLiquido}
                                  onChange={(e) =>
                                    handleSubLinhaChange(
                                      linha,
                                      sIdx,
                                      parseFloat(e.target.value) || 0,
                                    )
                                  }
                                  placeholder="0,00"
                                  className="h-6 text-[11px] text-right font-mono bg-white"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              )
            })}
          </tbody>

          {/* RODAPÉ DE TOTAIS */}
          <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
            <tr>
              <td className="p-2.5 font-bold border-r border-slate-200">Totais =&gt;</td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200">
                {formatBRL(totais.valor)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200">
                {formatBRL(totais.deposito)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200">
                {formatBRL(totais.sangria)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200 bg-slate-200/60">
                {formatBRL(totais.valorBruto)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200">
                {formatBRL(totais.taxa)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200 bg-slate-200/60">
                {formatBRL(totais.valorLiquido)}
              </td>
              <td className="p-2.5 text-right font-mono border-r border-slate-200">
                {formatBRL(totais.real)}
              </td>
              <td
                className={`p-2.5 text-right font-mono ${
                  Math.abs(totais.diferenca) > 0.05
                    ? totais.diferenca > 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                    : 'text-slate-800'
                }`}
              >
                {formatBRL(totais.diferenca)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Campo Único de Cancelamento do Dia */}
      <div className="bg-slate-50 border border-slate-200 rounded-md p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <div className="font-semibold text-slate-900">Cancelamento / Estornos do Dia (R$)</div>
          <div className="text-[11px] text-slate-500">
            Campo único do dia. Prevalece sobre sangrias em outras formas (TEF, POS, PIX). Fallback:{' '}
            {formatBRL(totais.sangriaCancelamentos)}.
          </div>
        </div>
        <div className="w-full sm:w-48">
          <Input
            type="number"
            step="0.01"
            disabled={disabled}
            placeholder={
              totais.sangriaCancelamentos > 0 ? totais.sangriaCancelamentos.toFixed(2) : '0,00'
            }
            value={
              cancelamentoManual !== undefined &&
              cancelamentoManual !== null &&
              !isNaN(cancelamentoManual)
                ? cancelamentoManual === 0
                  ? ''
                  : cancelamentoManual
                : ''
            }
            onChange={(e) => {
              const val = parseFloat(e.target.value)
              if (onAlterarCancelamentoManual) {
                onAlterarCancelamentoManual(isNaN(val) ? 0 : Math.max(0, val))
              }
            }}
            className="h-8 text-xs text-right font-mono font-semibold bg-white"
          />
        </div>
      </div>

      {/* Resumo Linear dos Derivados de Regra de Negócio (Sem badges) */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
        <div className="space-y-0.5">
          <span className="text-slate-500 font-medium">Venda Líquida do Dia:</span>
          <div className="font-bold text-slate-900 text-sm font-mono">
            {formatBRL(totais.vendaLiquidaDia)}
          </div>
          <span className="text-[11px] text-slate-500">
            {totais.sangriaCancelamentos > 0
              ? `Fundo de troco excluído • Cancelamentos/estornos (outras formas) deduzidos: ${formatBRL(totais.sangriaCancelamentos)}`
              : 'Fundo de troco excluído • Cancelamentos/estornos (outras formas) deduzidos: R$ 0,00'}
          </span>
        </div>

        <div className="space-y-0.5">
          <span className="text-slate-500 font-medium">Destinação Caixinha:</span>
          <div className="font-bold text-amber-900 text-sm font-mono">
            {formatBRL(totais.sangriaCaixinha + totais.moedasCaixinha)}
          </div>
          <span className="text-[11px] text-slate-500">
            Sangria: {formatBRL(totais.sangriaCaixinha)} + Moedas:{' '}
            {formatBRL(totais.moedasCaixinha)}
          </span>
        </div>

        <div className="space-y-0.5">
          <span className="text-slate-500 font-medium">Envelope em Dinheiro:</span>
          <div className="font-bold text-blue-900 text-sm font-mono">
            {formatBRL(totais.envelopeDinheiro)}
          </div>
          <span className="text-[11px] text-slate-500">Contado − Fundo − Moedas</span>
        </div>

        <div className="space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 font-medium">Diferença Total (Sobra/Falta):</span>
            {(() => {
              const linhaDinheiro = linhas.find((l) => l.id === 'dinheiro')
              const difDinheiro = linhaDinheiro?.diferenca || 0
              if (Math.abs(difDinheiro) > 0.05) {
                return (
                  <span
                    className={`text-[10px] font-mono font-semibold ${
                      difDinheiro > 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                    title="Diferença específica na linha de dinheiro (sobra/falta em dinheiro)"
                  >
                    Dinheiro: {difDinheiro > 0 ? '+' : ''}
                    {formatBRL(difDinheiro)}
                  </span>
                )
              }
              return null
            })()}
          </div>
          <div
            className={`font-bold text-sm font-mono ${
              Math.abs(totais.diferenca) > 0.05
                ? totais.diferenca > 0
                  ? 'text-emerald-700'
                  : 'text-rose-700'
                : 'text-slate-800'
            }`}
          >
            {totais.diferenca > 0 ? '+' : ''}
            {formatBRL(totais.diferenca)}
          </div>
          <span className="text-[11px] text-slate-500">
            {Math.abs(totais.diferenca) <= 0.05
              ? 'Conferência exata com o relatório'
              : totais.diferenca > 0
                ? 'Sobra apurada em relação ao líquido'
                : 'Falta apurada em relação ao líquido'}
          </span>
        </div>
      </div>

      {/* Linha de aviso linear quando houver cancelamentos aplicados */}
      {(totais.cancelamentoFinal > 0 || totais.sangriaCancelamentos > 0) && (
        <div className="p-2.5 rounded bg-amber-50/70 border border-amber-200 text-xs text-amber-950 font-mono">
          <span className="font-sans font-semibold text-amber-900">
            Cancelamentos / Estornos de Venda aplicados:{' '}
          </span>
          <strong>{formatBRL(totais.cancelamentoFinal)}</strong> deduzidos do faturamento líquido.
          {cancelamentoManual !== undefined &&
          cancelamentoManual !== null &&
          cancelamentoManual > 0 ? (
            <span className="font-sans text-[11px] text-amber-800 ml-1">
              (digitado no campo único do dia)
            </span>
          ) : totais.cancelamentosPorForma.length > 0 ? (
            <span className="font-sans text-[11px] text-amber-800 ml-1">
              (fallback por sangrias:{' '}
              {totais.cancelamentosPorForma
                .map((c) => `${c.formaNome}: ${formatBRL(c.valor)}`)
                .join(' • ')}
              )
            </span>
          ) : null}
        </div>
      )}
    </div>
  )
}
export default TabelaRecebimentosManual
