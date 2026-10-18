import React, { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import type { Loja, DespesaGrupo, DespesaDescricao, DespesaFornecedor } from '@/types'
import {
  parseDespesasEBoletosWorkbook,
  salvarLoteDespesasEBoletos,
  type ResultadoParseDespesasEBoletos,
  type ResultadoGravacaoDespesasEBoletos,
} from '@/services/despesasImportParser'
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, X } from 'lucide-react'

export interface ModalImportarDespesasEBoletosProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lojas: Loja[]
  grupos: DespesaGrupo[]
  descricoes: DespesaDescricao[]
  fornecedores: DespesaFornecedor[]
  usuarioId?: string
  usuarioNome?: string
  onImportadoSucesso?: () => void
}

export const ModalImportarDespesasEBoletos: React.FC<ModalImportarDespesasEBoletosProps> = ({
  open,
  onOpenChange,
  lojas,
  grupos,
  descricoes,
  fornecedores,
  usuarioId,
  usuarioNome,
  onImportadoSucesso,
}) => {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [arquivoNome, setArquivoNome] = useState<string>('')
  const [lendoArquivo, setLendoArquivo] = useState<boolean>(false)
  const [resultadoParse, setResultadoParse] = useState<ResultadoParseDespesasEBoletos | null>(null)

  // Etapa atual: 'selecao' | 'preview' | 'gravando' | 'relatorio'
  const [etapa, setEtapa] = useState<'selecao' | 'preview' | 'gravando' | 'relatorio'>('selecao')
  const [progressoMsg, setProgressoMsg] = useState<string>('')
  const [progressoPct, setProgressoPct] = useState<number>(0)
  const [resultadoGravacao, setResultadoGravacao] =
    useState<ResultadoGravacaoDespesasEBoletos | null>(null)

  const formatBRL = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)

  const formatDataBR = (iso: string) => {
    if (!iso) return '—'
    return iso.slice(0, 10).split('-').reverse().join('/')
  }

  const limparEstado = () => {
    setArquivoNome('')
    setLendoArquivo(false)
    setResultadoParse(null)
    setEtapa('selecao')
    setProgressoMsg('')
    setProgressoPct(0)
    setResultadoGravacao(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleFechar = () => {
    if (etapa === 'gravando') return
    limparEstado()
    onOpenChange(false)
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setArquivoNome(file.name)
    setLendoArquivo(true)
    setResultadoParse(null)

    try {
      const buffer = await file.arrayBuffer()
      const wb = XLSX.read(buffer, { type: 'array' })

      const parseRes = parseDespesasEBoletosWorkbook(wb, lojas, fornecedores, grupos, descricoes)

      setResultadoParse(parseRes)
      setEtapa('preview')

      if (parseRes.totalValido === 0) {
        toast({
          title: 'Nenhum lançamento válido encontrado',
          description:
            'A planilha não possui dados para competências a partir de jan/2026 nas abas DESPESAS ou BOLETOS.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      console.error('Erro ao ler planilha de despesas e boletos:', err)
      toast({
        title: 'Erro ao processar arquivo',
        description: err?.message || 'Falha na leitura do arquivo Excel.',
        variant: 'destructive',
      })
      setEtapa('selecao')
    } finally {
      setLendoArquivo(false)
    }
  }

  const handleConfirmarGravacao = async () => {
    if (!resultadoParse || resultadoParse.totalValido === 0) return

    setEtapa('gravando')
    setProgressoMsg('Iniciando gravação...')
    setProgressoPct(0)

    try {
      const resGravacao = await salvarLoteDespesasEBoletos({
        resultadoParse,
        usuarioId,
        usuarioNome,
        onProgresso: (msg, pct) => {
          setProgressoMsg(msg)
          setProgressoPct(pct)
        },
      })

      setResultadoGravacao(resGravacao)
      setEtapa('relatorio')

      toast({
        title: 'Importação finalizada',
        description: `${resGravacao.lancamentosCriados} lançamentos e ${resGravacao.parcelasCriadas} parcelas gravadas com sucesso.`,
      })

      if (onImportadoSucesso) {
        onImportadoSucesso()
      }
    } catch (err: any) {
      console.error('Erro ao gravar lote de despesas/boletos:', err)
      toast({
        title: 'Erro na gravação',
        description: err?.message || 'Falha ao persistir lançamentos no banco de dados.',
        variant: 'destructive',
      })
      setEtapa('preview')
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleFechar}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="p-4 border-b border-slate-200 bg-slate-50">
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-600" />
            Importar Planilha de Despesas e Boletos (Arquivo 1.DESPESAS E BOLETOS)
          </DialogTitle>
          <p className="text-xs text-slate-600">
            Leitura de abas DESPESAS (matricial) e BOLETOS (linear) com filtro temporal a partir de
            jan/2026 e deduplicação idempotente.
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ETAPA 1: SELEÇÃO DE ARQUIVO */}
          {etapa === 'selecao' && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-amber-500 transition-colors bg-white">
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <Label
                  htmlFor="file-despesas-boletos"
                  className="block text-xs font-semibold text-slate-800 cursor-pointer mb-1"
                >
                  {lendoArquivo
                    ? 'Lendo planilha e mapeando abas...'
                    : 'Clique para selecionar o arquivo XLSX de Despesas e Boletos'}
                </Label>
                <p className="text-[11px] text-slate-500 mb-3">
                  Compatível com o layout de 19 abas: "DESPESAS - L1 a L11" e "BOLETOS - L1 a L11".
                </p>
                <Input
                  ref={fileInputRef}
                  id="file-despesas-boletos"
                  type="file"
                  accept=".xlsx, .xls"
                  disabled={lendoArquivo}
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={lendoArquivo}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs"
                >
                  {lendoArquivo ? 'Processando...' : 'Selecionar Arquivo'}
                </Button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs text-slate-700 space-y-1.5">
                <div className="font-semibold text-slate-800">Regras de negócio aplicadas:</div>
                <div>
                  • Abas DESPESAS: Lança despesa por (linha × coluna de mês) para competências a
                  partir de 2026.
                </div>
                <div>
                  • Abas BOLETOS: Registra conta com vencimento e baixa de pagamento quando
                  preenchido.
                </div>
                <div>
                  • Filtro temporal: Apenas lançamentos de jan/2026 em diante (histórico 2022–2025 é
                  ignorado).
                </div>
                <div>
                  • Deduplicação: Reimportações do mesmo arquivo resultam em zero inserções
                  adicionais.
                </div>
                <div>
                  • Regime de Caixa: Somente boletos/despesas pagos entram na grade do mês na data
                  da baixa.
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 2: PREVIEW ANTES DE GRAVAR */}
          {etapa === 'preview' && resultadoParse && (
            <div className="space-y-4 text-xs">
              {/* Barra de resumo */}
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">Arquivo: </span>
                  <span>{arquivoNome}</span>
                </div>
                <div className="flex items-center gap-4 font-mono text-[11px]">
                  <span>Válidos: {resultadoParse.totalValido}</span>
                  <span>Duplicados: {resultadoParse.totalDuplicado}</span>
                  <span>Total: {formatBRL(resultadoParse.totalValorValido)}</span>
                </div>
              </div>

              {/* Tabela de resumo por aba (tabela simples sem badges) */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Resumo por Aba Identificada</div>
                <div className="border border-slate-200 rounded overflow-x-auto max-h-48">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 text-slate-700 sticky top-0 border-b border-slate-200">
                      <tr>
                        <th className="p-2 font-semibold">Aba</th>
                        <th className="p-2 font-semibold">Tipo</th>
                        <th className="p-2 font-semibold">Loja</th>
                        <th className="p-2 font-semibold text-right">Lidas</th>
                        <th className="p-2 font-semibold text-right">Válidas (≥ 2026)</th>
                        <th className="p-2 font-semibold text-right">Duplicadas</th>
                        <th className="p-2 font-semibold text-right">Total (R$)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultadoParse.resumosAbas.map((ra) => {
                        const ehIgnorada = ra.status === 'aba_ignorada' || ra.tipo === 'IGNORADA'
                        return (
                          <tr
                            key={ra.nome}
                            className={
                              ehIgnorada
                                ? 'bg-slate-50/70 hover:bg-slate-100/70 text-slate-500'
                                : 'hover:bg-slate-50'
                            }
                          >
                            <td className="p-2 font-mono text-slate-900">{ra.nome}</td>
                            <td className="p-2 text-slate-700">
                              {ehIgnorada ? 'aba ignorada' : ra.tipo}
                            </td>
                            <td className="p-2 font-semibold text-slate-800">
                              {ehIgnorada ? '—' : ra.lojaCodigo}
                            </td>
                            <td className="p-2 text-right font-mono text-slate-600">
                              {ehIgnorada ? '—' : ra.linhasLidas}
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-slate-900">
                              {ehIgnorada ? 'aba ignorada' : ra.linhasValidas}
                            </td>
                            <td className="p-2 text-right font-mono text-slate-500">
                              {ehIgnorada ? '—' : ra.linhasDuplicadas}
                            </td>
                            <td className="p-2 text-right font-mono text-slate-900 font-semibold">
                              {ehIgnorada ? '—' : formatBRL(ra.totalValor)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Amostra por aba das linhas mapeadas (Fornecedor da coluna A × mês × valor) */}
              <div className="space-y-3">
                <div className="font-bold text-slate-800">
                  Amostra das Linhas Mapeadas por Aba (Conferência Fornecedor Coluna A × Mês ×
                  Valor)
                </div>
                {resultadoParse.resumosAbas
                  .filter((ra) => ra.status !== 'aba_ignorada' && ra.tipo !== 'IGNORADA')
                  .map((ra) => {
                    const itensAba = resultadoParse.lancamentosValidos.filter(
                      (it) => it.abaNome === ra.nome,
                    )
                    if (itensAba.length === 0) return null
                    const amostraAba = itensAba.slice(0, 5)

                    return (
                      <div
                        key={ra.nome}
                        className="border border-slate-200 rounded p-2.5 bg-slate-50/50 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-900 font-mono">
                            {ra.nome} ({ra.tipo} - {ra.lojaCodigo})
                          </span>
                          <span className="text-slate-600 font-mono">
                            {itensAba.length} lançamentos válidos | Total {formatBRL(ra.totalValor)}
                          </span>
                        </div>
                        <div className="border border-slate-200 rounded overflow-x-auto bg-white">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                              <tr>
                                <th className="p-1.5 font-semibold">
                                  {ra.tipo === 'BOLETOS'
                                    ? 'Fornecedor (Coluna A)'
                                    : 'Grupo / Descrição'}
                                </th>
                                <th className="p-1.5 font-semibold">Mês / Competência</th>
                                <th className="p-1.5 font-semibold">Classificação</th>
                                <th className="p-1.5 font-semibold">Status / Baixa</th>
                                <th className="p-1.5 font-semibold text-right">Valor Pago (R$)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {amostraAba.map((it, idx) => (
                                <tr key={`${it.chaveDedup}_${idx}`} className="hover:bg-slate-50">
                                  <td className="p-1.5 font-medium text-slate-900 max-w-xs truncate">
                                    {it.fornecedorNomePadronizado ||
                                      it.fornecedorNomeOriginal ||
                                      it.descricaoNome ||
                                      '—'}
                                  </td>
                                  <td className="p-1.5 font-mono text-slate-800 whitespace-nowrap">
                                    {it.competencia}
                                  </td>
                                  <td className="p-1.5 text-slate-700 whitespace-nowrap">
                                    {it.classificacao}
                                  </td>
                                  <td className="p-1.5 font-mono text-slate-600 whitespace-nowrap">
                                    {it.statusParcela === 'Pendente'
                                      ? `A pagar (venc. ${formatDataBR(it.dataVencimento || it.data)})`
                                      : `Pago (${formatDataBR(it.dataPagamento || it.data)})`}
                                  </td>
                                  <td className="p-1.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                    {formatBRL(it.valor)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {itensAba.length > 5 && (
                          <div className="text-[10px] text-slate-500 pl-1">
                            + {itensAba.length - 5} outro(s) lançamento(s) desta aba inclusos no
                            lote
                          </div>
                        )}
                      </div>
                    )
                  })}
              </div>

              {/* Fornecedores detectados */}
              {resultadoParse.fornecedoresDetectados.length > 0 && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-700 text-xs">
                  <span className="font-semibold text-slate-900">
                    Novos fornecedores detectados ({resultadoParse.fornecedoresDetectados.length}
                    ):{' '}
                  </span>
                  <span>{resultadoParse.fornecedoresDetectados.slice(0, 10).join(', ')}</span>
                  {resultadoParse.fornecedoresDetectados.length > 10 && (
                    <span> e mais {resultadoParse.fornecedoresDetectados.length - 10}...</span>
                  )}
                </div>
              )}

              {/* Avisos */}
              {resultadoParse.avisos.length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900 text-xs space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    Avisos de leitura:
                  </div>
                  {resultadoParse.avisos.map((av, idx) => (
                    <div key={idx} className="pl-5 text-[11px] text-amber-800">
                      • {av}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ETAPA 3: GRAVANDO */}
          {etapa === 'gravando' && (
            <div className="py-8 space-y-4 text-center">
              <div className="text-sm font-semibold text-slate-800">
                Gravando despesas e boletos no banco de dados...
              </div>
              <Progress value={progressoPct} className="h-2 max-w-md mx-auto" />
              <p className="text-xs text-slate-500 font-mono">{progressoMsg}</p>
              <p className="text-[11px] text-slate-400">
                Por favor, não feche o navegador enquanto a operação é concluída.
              </p>
            </div>
          )}

          {/* ETAPA 4: RELATÓRIO FINAL */}
          {etapa === 'relatorio' && resultadoGravacao && (
            <div className="space-y-4 text-xs">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded text-emerald-950 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-sm">Importação Concluída com Sucesso</div>
                  <div className="text-xs text-emerald-900">
                    Todos os lançamentos válidos foram sincronizados com as tabelas de lançamentos e
                    parcelas de despesas/fornecedores.
                  </div>
                </div>
              </div>

              {/* Resumo linear das gravações distinguindo inserções e atualizações */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Lançamentos Criados</div>
                  <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
                    {resultadoGravacao.lancamentosCriados}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Lançamentos Atualizados</div>
                  <div className="text-base font-bold text-blue-900 font-mono mt-0.5">
                    {resultadoGravacao.lancamentosAtualizados}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Parcelas Criadas</div>
                  <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
                    {resultadoGravacao.parcelasCriadas}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Parcelas Atualizadas</div>
                  <div className="text-base font-bold text-blue-900 font-mono mt-0.5">
                    {resultadoGravacao.parcelasAtualizadas}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Fornecedores Criados</div>
                  <div className="text-base font-bold text-slate-900 font-mono mt-0.5">
                    {resultadoGravacao.fornecedoresCriados}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500">Duplicados / Mantidos</div>
                  <div className="text-base font-bold text-slate-700 font-mono mt-0.5">
                    {resultadoGravacao.duplicadosIgnorados}
                  </div>
                </div>
              </div>

              {/* Destaque informativo linear com conciliação por loja e remoção de duplicados/órfãos */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 text-xs space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Resumo da Reconciliação e Auditoria:
                </div>
                <div>
                  • Inserções novas: {resultadoGravacao.lancamentosCriados} lançamentos e{' '}
                  {resultadoGravacao.parcelasCriadas} parcelas.
                </div>
                <div>
                  • Atualizações idempotentes: {resultadoGravacao.parcelasAtualizadas} parcelas
                  atualizadas para status Paga com data da baixa.
                </div>
                {Boolean(resultadoGravacao.orfãosRemovidos) && (
                  <div className="text-amber-800 font-medium">
                    • Órfãos / Duplicados anteriores removidos: {resultadoGravacao.orfãosRemovidos}{' '}
                    registros inconsistentes apagados.
                  </div>
                )}
                {Boolean(resultadoGravacao.orfaosSalariosCarollucasRemovidos) && (
                  <div className="text-rose-800 font-medium">
                    • Órfãos das abas de apoio SALARIOS/CAROLLUCAS removidos:{' '}
                    {resultadoGravacao.orfaosSalariosCarollucasRemovidos} lançamento(s)/parcela(s)
                    expurgados.
                  </div>
                )}
                {Boolean(resultadoGravacao.fornecedoresApoioRemovidos) && (
                  <div className="text-slate-800 font-medium">
                    • Fornecedores de apoio indevidos expurgados:{' '}
                    {resultadoGravacao.fornecedoresApoioRemovidos} cadastro(s) removido(s).
                  </div>
                )}
                {Boolean(resultadoGravacao.pendentesCorrigidos) && (
                  <div className="text-emerald-800 font-medium">
                    • Pendentes regularizados para PAGO: {resultadoGravacao.pendentesCorrigidos}{' '}
                    parcelas marcadas como Pagas com baixa.
                  </div>
                )}

                {/* Detalhes por Loja (criados × atualizados × removidos × erros por loja) */}
                {resultadoGravacao.detalhesPorLoja &&
                  Object.keys(resultadoGravacao.detalhesPorLoja).length > 0 && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="font-semibold text-slate-900 mb-1">
                        Detalhamento por Loja (Criados × Atualizados × Removidos × Erros):
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 font-mono text-[11px]">
                        {Object.entries(resultadoGravacao.detalhesPorLoja).map(
                          ([codLoja, stat]) => (
                            <div
                              key={codLoja}
                              className="p-2 bg-white border border-slate-200 rounded text-slate-700"
                            >
                              <div className="font-bold text-slate-900 mb-0.5">{codLoja}</div>
                              <div className="text-[11px] leading-tight space-y-0.5">
                                <div>
                                  Criados:{' '}
                                  <span className="font-semibold text-emerald-700">
                                    +{stat.criados}
                                  </span>
                                </div>
                                <div>
                                  Atualizados:{' '}
                                  <span className="font-semibold text-blue-700">
                                    {stat.corrigidos}
                                  </span>
                                </div>
                                <div>
                                  Removidos:{' '}
                                  <span className="font-semibold text-amber-700">
                                    {stat.removidos}
                                    {Boolean(stat.orfaosApoioRemovidos) &&
                                      ` (${stat.orfaosApoioRemovidos} de apoio expurgados)`}
                                  </span>
                                </div>
                                <div>
                                  Erros:{' '}
                                  <span
                                    className={`font-semibold ${stat.erros > 0 ? 'text-rose-700' : 'text-slate-500'}`}
                                  >
                                    {stat.erros}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  )}
              </div>

              {/* Erros se houver */}
              {resultadoGravacao.errosPorLinha.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-900 space-y-1">
                  <div className="font-semibold">Ocorrências durante a gravação:</div>
                  <div className="max-h-32 overflow-y-auto space-y-0.5 font-mono text-[11px]">
                    {resultadoGravacao.errosPorLinha.map((err, i) => (
                      <div key={i}>• {err}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            {etapa === 'preview' && resultadoParse && (
              <span>{resultadoParse.totalValido} lançamentos prontos para gravação</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {etapa === 'preview' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEtapa('selecao')}
                  className="text-xs"
                >
                  Voltar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmarGravacao}
                  disabled={!resultadoParse || resultadoParse.totalValido === 0}
                  className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  Confirmar e Gravar Lançamentos
                </Button>
              </>
            )}

            {etapa === 'relatorio' && (
              <Button
                type="button"
                size="sm"
                onClick={handleFechar}
                className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
              >
                Concluir e Fechar
              </Button>
            )}

            {etapa === 'selecao' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleFechar}
                className="text-xs"
              >
                Cancelar
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
