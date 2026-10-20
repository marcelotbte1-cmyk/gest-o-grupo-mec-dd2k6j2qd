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
import type {
  Loja,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaParcela,
} from '@/types'
import pb from '@/lib/pocketbase/client'
import { LOJAS_ORDEM_CANONICA, MESES_LABEL } from './FechamentoMesLojaTab'
import {
  parseDespesasEBoletosWorkbook,
  parseDespesasEBoletosWorkbookAsync,
  salvarLoteDespesasEBoletos,
  type ResultadoParseDespesasEBoletos,
  type ResultadoGravacaoDespesasEBoletos,
} from '@/services/despesasImportParser'
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  X,
  Check,
  AlertCircle,
} from 'lucide-react'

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
  const [faseAtual, setFaseAtual] = useState<string>('')
  const [contadorLinhasLidas, setContadorLinhasLidas] = useState<number>(0)
  const [contadorItensValidos, setContadorItensValidos] = useState<number>(0)
  const [resultadoGravacao, setResultadoGravacao] =
    useState<ResultadoGravacaoDespesasEBoletos | null>(null)
  const [parcelasBancoAposGravacao, setParcelasBancoAposGravacao] = useState<DespesaParcela[]>([])
  const [carregandoComparativo, setCarregandoComparativo] = useState<boolean>(false)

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
    setFaseAtual('')
    setContadorLinhasLidas(0)
    setContadorItensValidos(0)
    setResultadoGravacao(null)
    setParcelasBancoAposGravacao([])
    setCarregandoComparativo(false)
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
    setFaseAtual('Lendo arquivo do disco...')
    setProgressoPct(5)
    setContadorLinhasLidas(0)
    setContadorItensValidos(0)

    try {
      setProgressoMsg(
        `Carregando bytes de ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`,
      )
      await new Promise((r) => setTimeout(r, 20))

      const buffer = await file.arrayBuffer()
      setFaseAtual('Descompactando estrutura XLSX...')
      setProgressoPct(15)
      setProgressoMsg('Decodificando planilhas e estilos das abas...')
      await new Promise((r) => setTimeout(r, 20))

      const wb = XLSX.read(buffer, { type: 'array', cellStyles: true })
      setFaseAtual(`Planilha aberta: ${wb.SheetNames.length} abas encontradas`)
      setProgressoPct(25)
      await new Promise((r) => setTimeout(r, 20))

      const parseRes = await parseDespesasEBoletosWorkbookAsync(
        wb,
        lojas,
        fornecedores,
        grupos,
        descricoes,
        undefined,
        (p) => {
          setFaseAtual(p.mensagem)
          if (p.totalAbas && p.indiceAba) {
            const pct = Math.min(95, Math.round(25 + (p.indiceAba / p.totalAbas) * 70))
            setProgressoPct(pct)
          }
          if (p.linhasLidasTotal !== undefined) setContadorLinhasLidas(p.linhasLidasTotal)
          if (p.lancamentosValidosTotal !== undefined)
            setContadorItensValidos(p.lancamentosValidosTotal)
          setProgressoMsg(p.mensagem)
        },
      )

      setProgressoPct(100)
      setFaseAtual('Leitura concluída com sucesso')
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

      // Carrega parcelas do sistema atualizadas para conferência centavo a centavo (planilha vs sistema)
      setCarregandoComparativo(true)
      try {
        const parcelasCarregadas = await pb
          .collection('despesas_parcelas')
          .getFullList<DespesaParcela>({
            filter:
              "created >= '2026-01-01' || data_vencimento >= '2026-01-01' || data_pagamento >= '2026-01-01'",
          })
        setParcelasBancoAposGravacao(parcelasCarregadas)
      } catch (errBusca) {
        console.warn('Aviso ao carregar parcelas para comparativo:', errBusca)
      } finally {
        setCarregandoComparativo(false)
      }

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
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-amber-500 transition-colors bg-white space-y-3">
                <Upload className="w-8 h-8 text-slate-400 mx-auto" />
                <div>
                  <Label
                    htmlFor="file-despesas-boletos"
                    className="block text-xs font-semibold text-slate-800 cursor-pointer mb-1"
                  >
                    {lendoArquivo
                      ? 'Processando arquivo em tempo real...'
                      : 'Clique para selecionar o arquivo XLSX de Despesas e Boletos'}
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Compatível com o layout de 19 abas: "DESPESAS - L1 a L11" e "BOLETOS - L1 a
                    L11".
                  </p>
                </div>

                {lendoArquivo ? (
                  <div className="max-w-md mx-auto space-y-2 py-2">
                    <Progress value={progressoPct} className="h-2" />
                    <div className="text-xs font-semibold text-slate-800">{faseAtual}</div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                      <span>Linhas lidas: {contadorLinhasLidas}</span>
                      <span>Lançamentos válidos: {contadorItensValidos}</span>
                    </div>
                  </div>
                ) : (
                  <>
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
                      Selecionar Arquivo
                    </Button>
                  </>
                )}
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
                        <th className="p-2 font-semibold text-right">Linhas Percorridas</th>
                        <th className="p-2 font-semibold text-right">
                          Lançamentos Válidos (≥ 2026)
                        </th>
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
          {etapa === 'relatorio' &&
            resultadoGravacao &&
            (() => {
              // Helpers de cálculo para os 3 blocos do relatório
              const abasDespesas =
                resultadoParse?.resumosAbas.filter((r) => r.tipo === 'DESPESAS') || []
              const abasBoletos =
                resultadoParse?.resumosAbas.filter((r) => r.tipo === 'BOLETOS') || []
              const abasIgnoradas =
                resultadoParse?.resumosAbas.filter(
                  (r) => r.tipo === 'IGNORADA' || r.status === 'aba_ignorada',
                ) || []

              // Helper para obter órfãos/duplicatas removidas por aba (distribuídas pelo código da loja)
              const getRemovidosPorAba = (ra: (typeof resultadoParse.resumosAbas)[0]) => {
                const statLoja = resultadoGravacao.detalhesPorLoja?.[ra.lojaCodigo]
                const totalRemovidosLoja = statLoja?.removidos || 0
                if (totalRemovidosLoja === 0) return 0
                // Se a loja tem aba de despesas e aba de boletos, rateia ou exibe proporcional
                const abasDaLoja = (resultadoParse?.resumosAbas || []).filter(
                  (a) => a.lojaCodigo === ra.lojaCodigo && a.tipo !== 'IGNORADA',
                )
                if (abasDaLoja.length <= 1) return totalRemovidosLoja
                // Atribui metade ou proporcional
                return Math.round(totalRemovidosLoja / abasDaLoja.length)
              }

              // Cálculo da auditoria Loja x Mês: Planilha vs Sistema
              // Agrupamento dos itens da Planilha por (lojaCodigo, competencia, tipo)
              type CelulaAuditoria = {
                despesasPlanilha: number
                boletosPlanilha: number
                despesasSistema: number
                boletosSistema: number
              }

              const mapaAuditoria = new Map<string, CelulaAuditoria>()

              // Mapa para converter lojaId <-> lojaCodigo (L1..L11)
              const mapaLojaIdParaCodigo = new Map<string, string>()
              for (const lj of lojas) {
                const num = parseInt(lj.codigo.replace(/\D/g, ''), 10)
                if (!isNaN(num) && num >= 1 && num <= 11) {
                  mapaLojaIdParaCodigo.set(lj.id, `L${num}`)
                }
              }

              // 1. Soma planilha
              if (resultadoParse?.lancamentosValidos) {
                for (const it of resultadoParse.lancamentosValidos) {
                  const codLoja = it.lojaCodigo || 'L?'
                  const comp = it.competencia || '2026-01'
                  const chave = `${codLoja}_${comp}`
                  const atual = mapaAuditoria.get(chave) || {
                    despesasPlanilha: 0,
                    boletosPlanilha: 0,
                    despesasSistema: 0,
                    boletosSistema: 0,
                  }
                  if (it.tipoAba === 'BOLETOS') {
                    atual.boletosPlanilha += it.valor || 0
                  } else {
                    atual.despesasPlanilha += it.valor || 0
                  }
                  mapaAuditoria.set(chave, atual)
                }
              }

              // 2. Soma sistema (usando parcelas após gravação)
              for (const p of parcelasBancoAposGravacao) {
                const codLoja = mapaLojaIdParaCodigo.get(p.loja_id)
                if (!codLoja) continue
                // Competência da parcela (data_pagamento ou data_vencimento ou created)
                const dataRef = (p.data_pagamento || p.data_vencimento || p.created || '').slice(
                  0,
                  7,
                )
                if (!dataRef || !dataRef.startsWith('2026')) continue
                const chave = `${codLoja}_${dataRef}`
                const atual = mapaAuditoria.get(chave) || {
                  despesasPlanilha: 0,
                  boletosPlanilha: 0,
                  despesasSistema: 0,
                  boletosSistema: 0,
                }
                const val = p.valor || 0
                const ehBoleto =
                  p.tipo === 'fornecedor' ||
                  Boolean(p.fornecedor_id) ||
                  (p.observacao && p.observacao.toLowerCase().includes('boleto'))
                if (ehBoleto) {
                  atual.boletosSistema += val
                } else {
                  atual.despesasSistema += val
                }
                mapaAuditoria.set(chave, atual)
              }

              // Lista consolidada de comparações ordenada por loja e competência
              const listaComparativos: {
                lojaCodigo: string
                competencia: string
                despesasPlanilha: number
                despesasSistema: number
                boletosPlanilha: number
                boletosSistema: number
                totalPlanilha: number
                totalSistema: number
                diferencaTotal: number
                temDivergencia: boolean
              }[] = []

              for (const [chave, cel] of mapaAuditoria.entries()) {
                const [lojaCodigo, competencia] = chave.split('_')
                const totPlan = Math.round((cel.despesasPlanilha + cel.boletosPlanilha) * 100) / 100
                const totSist = Math.round((cel.despesasSistema + cel.boletosSistema) * 100) / 100
                const dif = Math.round(Math.abs(totPlan - totSist) * 100) / 100
                const temDivergencia = dif >= 0.01

                listaComparativos.push({
                  lojaCodigo,
                  competencia,
                  despesasPlanilha: Math.round(cel.despesasPlanilha * 100) / 100,
                  despesasSistema: Math.round(cel.despesasSistema * 100) / 100,
                  boletosPlanilha: Math.round(cel.boletosPlanilha * 100) / 100,
                  boletosSistema: Math.round(cel.boletosSistema * 100) / 100,
                  totalPlanilha: totPlan,
                  totalSistema: totSist,
                  diferencaTotal: dif,
                  temDivergencia,
                })
              }

              // Ordena lojas (L1..L11) e competências
              listaComparativos.sort((a, b) => {
                const numA = parseInt(a.lojaCodigo.replace(/\D/g, ''), 10) || 0
                const numB = parseInt(b.lojaCodigo.replace(/\D/g, ''), 10) || 0
                if (numA !== numB) return numA - numB
                return a.competencia.localeCompare(b.competencia)
              })

              const divergencias = listaComparativos.filter((c) => c.temDivergencia)
              const zeroDivergencias = divergencias.length === 0

              return (
                <div className="space-y-5 text-xs">
                  {/* Banner de status geral */}
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-950 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold text-sm">
                        Relatório Final da Importação e Reconciliação
                      </div>
                      <div className="text-xs text-emerald-900">
                        Lançamentos e parcelas sincronizados. Auditoria por aba e comparativo loja ×
                        mês concluídos.
                      </div>
                    </div>
                  </div>

                  {/* Resumo linear das gravações */}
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

                  {/* ITEM 1 DO REQUISITO: RELATÓRIO POR ABA COM DESPESAS E BOLETOS SEPARADOS */}
                  <div className="space-y-3">
                    <div className="font-bold text-slate-900 uppercase tracking-wide flex items-center justify-between text-xs">
                      <span>1. Auditoria Detalhada por Aba (Despesas e Boletos Separados)</span>
                      <span className="text-[11px] text-slate-500 font-normal">
                        Linhas lidas, gravadas, atualizadas, descartadas (com motivo) e
                        órfãos/duplicatas removidas
                      </span>
                    </div>

                    {/* BLOCO 1.A: ABAS DE BOLETOS */}
                    <div className="border border-slate-200 rounded bg-white overflow-hidden">
                      <div className="p-2 bg-slate-100 border-b border-slate-200 font-semibold text-slate-800 text-[11px] uppercase tracking-wider flex items-center justify-between">
                        <span>Abas BOLETOS ({abasBoletos.length} abas identificadas)</span>
                        <span className="text-slate-500 lowercase font-normal">
                          Nenhuma aba BOLETOS pode aparecer zerada sem justificativa
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                            <tr>
                              <th className="p-2 font-semibold">Aba</th>
                              <th className="p-2 font-semibold">Loja</th>
                              <th className="p-2 font-semibold text-right">Linhas Percorridas</th>
                              <th className="p-2 font-semibold text-right">Lançamentos Gerados</th>
                              <th className="p-2 font-semibold text-right">Atualizadas</th>
                              <th className="p-2 font-semibold text-right">Descartadas</th>
                              <th className="p-2 font-semibold">Motivo Descarte</th>
                              <th className="p-2 font-semibold text-right">
                                Órfãos / Duplicatas Removidas
                              </th>
                              <th className="p-2 font-semibold text-right">Total (R$)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {abasBoletos.map((ra) => {
                              const removidos = getRemovidosPorAba(ra)
                              const descartadas = ra.linhasDuplicadas + ra.linhasErros
                              const gravadasNovas = ra.linhasValidas
                              const atualizadas =
                                resultadoGravacao.parcelasAtualizadas > 0 ? 'Idempotente' : '0'

                              let motivoDescarte = '—'
                              if (ra.linhasLidas === 0) {
                                motivoDescarte = ra.motivoIgnorada || 'Aba vazia no arquivo XLSX'
                              } else if (descartadas > 0) {
                                motivoDescarte = `${ra.linhasDuplicadas} duplicada(s) no lote / ${ra.linhasErros} competência fora da faixa`
                              }

                              const ehZeroLinhasLidas = ra.linhasLidas === 0

                              return (
                                <tr
                                  key={ra.nome}
                                  className={
                                    ehZeroLinhasLidas
                                      ? 'bg-amber-50/60 text-amber-950'
                                      : 'hover:bg-slate-50'
                                  }
                                >
                                  <td className="p-2 font-mono font-medium text-slate-900">
                                    {ra.nome}
                                  </td>
                                  <td className="p-2 font-semibold text-slate-800">
                                    {ra.lojaCodigo}
                                  </td>
                                  <td className="p-2 text-right font-mono font-semibold text-slate-900">
                                    {ehZeroLinhasLidas ? (
                                      <span className="text-amber-800 font-bold underline decoration-amber-400">
                                        0 (em destaque)
                                      </span>
                                    ) : (
                                      ra.linhasLidas
                                    )}
                                  </td>
                                  <td className="p-2 text-right font-mono font-medium text-emerald-700">
                                    +{gravadasNovas}
                                  </td>
                                  <td className="p-2 text-right font-mono text-blue-700">
                                    {atualizadas}
                                  </td>
                                  <td className="p-2 text-right font-mono text-slate-600">
                                    {descartadas}
                                  </td>
                                  <td className="p-2 text-slate-700 max-w-xs">
                                    {ehZeroLinhasLidas ? (
                                      <span className="text-amber-900 font-medium">
                                        {ra.motivoIgnorada ||
                                          'Aba não continha linhas preenchidas na planilha de origem'}
                                      </span>
                                    ) : (
                                      motivoDescarte
                                    )}
                                  </td>
                                  <td className="p-2 text-right font-mono text-amber-800">
                                    {removidos > 0 ? `-${removidos}` : '0'}
                                  </td>
                                  <td className="p-2 text-right font-mono font-bold text-slate-900">
                                    {formatBRL(ra.totalValor)}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* BLOCO 1.B: ABAS DE DESPESAS */}
                    <div className="border border-slate-200 rounded bg-white overflow-hidden">
                      <div className="p-2 bg-slate-100 border-b border-slate-200 font-semibold text-slate-800 text-[11px] uppercase tracking-wider flex items-center justify-between">
                        <span>Abas DESPESAS ({abasDespesas.length} abas identificadas)</span>
                        <span className="text-slate-500 lowercase font-normal">
                          Estrutura matricial linha × coluna de mês
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                            <tr>
                              <th className="p-2 font-semibold">Aba</th>
                              <th className="p-2 font-semibold">Loja</th>
                              <th className="p-2 font-semibold text-right">Linhas Percorridas</th>
                              <th className="p-2 font-semibold text-right">Lançamentos Gerados</th>
                              <th className="p-2 font-semibold text-right">Atualizadas</th>
                              <th className="p-2 font-semibold text-right">Descartadas</th>
                              <th className="p-2 font-semibold">Motivo Descarte</th>
                              <th className="p-2 font-semibold text-right">
                                Órfãos / Duplicatas Removidas
                              </th>
                              <th className="p-2 font-semibold text-right">Total (R$)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {abasDespesas.map((ra) => {
                              const removidos = getRemovidosPorAba(ra)
                              const descartadas = ra.linhasDuplicadas + ra.linhasErros
                              const gravadasNovas = ra.linhasValidas
                              const atualizadas =
                                resultadoGravacao.parcelasAtualizadas > 0 ? 'Idempotente' : '0'

                              let motivoDescarte = '—'
                              if (ra.linhasLidas === 0) {
                                motivoDescarte =
                                  ra.motivoIgnorada || 'Aba vazia ou sem cabeçalho matricial'
                              } else if (descartadas > 0) {
                                motivoDescarte = `${ra.linhasDuplicadas} duplicada(s) / células zeradas`
                              }

                              return (
                                <tr key={ra.nome} className="hover:bg-slate-50">
                                  <td className="p-2 font-mono font-medium text-slate-900">
                                    {ra.nome}
                                  </td>
                                  <td className="p-2 font-semibold text-slate-800">
                                    {ra.lojaCodigo}
                                  </td>
                                  <td className="p-2 text-right font-mono font-semibold text-slate-900">
                                    {ra.linhasLidas}
                                  </td>
                                  <td className="p-2 text-right font-mono font-medium text-emerald-700">
                                    +{gravadasNovas}
                                  </td>
                                  <td className="p-2 text-right font-mono text-blue-700">
                                    {atualizadas}
                                  </td>
                                  <td className="p-2 text-right font-mono text-slate-600">
                                    {descartadas}
                                  </td>
                                  <td className="p-2 text-slate-700 max-w-xs">{motivoDescarte}</td>
                                  <td className="p-2 text-right font-mono text-amber-800">
                                    {removidos > 0 ? `-${removidos}` : '0'}
                                  </td>
                                  <td className="p-2 text-right font-mono font-bold text-slate-900">
                                    {formatBRL(ra.totalValor)}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* BLOCO 1.C: ABAS IGNORADAS (SALARIOS / CAROLLUCAS / APOIO) */}
                    {abasIgnoradas.length > 0 && (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-1">
                        <div className="font-semibold text-slate-900 text-[11px] uppercase tracking-wide">
                          Abas Ignoradas como Material de Apoio ({abasIgnoradas.length}):
                        </div>
                        <div className="space-y-0.5 text-[11px]">
                          {abasIgnoradas.map((ai) => (
                            <div key={ai.nome} className="font-mono text-slate-600">
                              • <span className="font-bold text-slate-800">{ai.nome}</span>:{' '}
                              {ai.motivoIgnorada ||
                                'Material de apoio desconsiderado — zero lançamentos gerados.'}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* BLOCO 1.D: VALIDAÇÃO DE SUBTOTAIS DAS LINHAS AZUIS (L03, L06, L11) */}
                    {(() => {
                      const abasComDivergenciaSubtotal =
                        resultadoParse?.resumosAbas.filter(
                          (r) => r.divergenciasSubtotais && r.divergenciasSubtotais.length > 0,
                        ) || []
                      if (abasComDivergenciaSubtotal.length === 0) {
                        return (
                          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-900 text-[11px] flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Subtotais das linhas azuis (L03, L06, L11): conferência por grupo 100%
                              validada contra a soma dos itens (zero divergências).
                            </span>
                          </div>
                        )
                      }
                      return (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900 space-y-1 text-[11px]">
                          <div className="font-semibold text-amber-950 uppercase tracking-wide">
                            Divergências de Subtotal em Linhas Azuis:
                          </div>
                          {abasComDivergenciaSubtotal.map((a) => (
                            <div key={a.nome} className="space-y-0.5">
                              <span className="font-bold">{a.nome}:</span>
                              {a.divergenciasSubtotais!.map((d, idx) => (
                                <div key={idx} className="font-mono pl-2 text-slate-700">
                                  • Grupo "{d.grupo}" ({d.competencia}): subtotal planilha{' '}
                                  {formatBRL(d.subtotalPlanilha)} vs soma itens{' '}
                                  {formatBRL(d.somaItens)} (dif: {formatBRL(d.diferenca)})
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )
                    })()}
                  </div>

                  {/* ITEM 2 DO REQUISITO: COMPARATIVO LOJA × MÊS (PLANILHA VS SISTEMA) EM TEXTO LINEAR SEM BADGES */}
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 uppercase tracking-wide text-xs">
                          2. Comparativo Loja × Mês (Planilha vs Sistema)
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Despesas e boletos separados e somados, com conferência centavo a centavo.
                          Exibição em texto linear sem badges.
                        </p>
                      </div>
                      {carregandoComparativo && (
                        <span className="text-[11px] text-slate-500 font-mono">
                          Atualizando dados do sistema...
                        </span>
                      )}
                    </div>

                    <div className="border border-slate-200 rounded bg-white overflow-hidden">
                      <div className="overflow-x-auto max-h-72">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 sticky top-0 z-10">
                            <tr>
                              <th className="p-2 font-semibold">Loja</th>
                              <th className="p-2 font-semibold">Competência</th>
                              <th className="p-2 font-semibold text-right">Despesas Planilha</th>
                              <th className="p-2 font-semibold text-right">Despesas Sistema</th>
                              <th className="p-2 font-semibold text-right">Boletos Planilha</th>
                              <th className="p-2 font-semibold text-right">Boletos Sistema</th>
                              <th className="p-2 font-semibold text-right">Total Planilha</th>
                              <th className="p-2 font-semibold text-right">Total Sistema</th>
                              <th className="p-2 font-semibold text-right">Diferença (R$)</th>
                              <th className="p-2 font-semibold text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {listaComparativos.map((c) => {
                              return (
                                <tr
                                  key={`${c.lojaCodigo}_${c.competencia}`}
                                  className={
                                    c.temDivergencia
                                      ? 'bg-amber-50/70 text-amber-950 font-medium'
                                      : 'hover:bg-slate-50'
                                  }
                                >
                                  <td className="p-2 font-mono font-bold text-slate-900">
                                    {c.lojaCodigo}
                                  </td>
                                  <td className="p-2 font-mono text-slate-800">{c.competencia}</td>
                                  <td className="p-2 text-right font-mono text-slate-700">
                                    {formatBRL(c.despesasPlanilha)}
                                  </td>
                                  <td className="p-2 text-right font-mono text-slate-700">
                                    {formatBRL(c.despesasSistema)}
                                  </td>
                                  <td className="p-2 text-right font-mono text-slate-700">
                                    {formatBRL(c.boletosPlanilha)}
                                  </td>
                                  <td className="p-2 text-right font-mono text-slate-700">
                                    {formatBRL(c.boletosSistema)}
                                  </td>
                                  <td className="p-2 text-right font-mono font-semibold text-slate-900">
                                    {formatBRL(c.totalPlanilha)}
                                  </td>
                                  <td className="p-2 text-right font-mono font-semibold text-slate-900">
                                    {formatBRL(c.totalSistema)}
                                  </td>
                                  <td
                                    className={`p-2 text-right font-mono font-bold ${
                                      c.temDivergencia ? 'text-rose-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {c.diferencaTotal === 0
                                      ? 'R$ 0,00'
                                      : formatBRL(c.diferencaTotal)}
                                  </td>
                                  <td className="p-2 text-center text-slate-700">
                                    {c.temDivergencia ? (
                                      <span className="text-rose-700 font-bold">Divergente</span>
                                    ) : (
                                      <span className="text-emerald-700 font-medium">
                                        Bateu 100%
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* ITEM 3 DO REQUISITO: DECLARAÇÃO EXPLÍCITA "ZERO DIVERGÊNCIAS" OU LISTA DO QUE DIVERGE */}
                  <div className="pt-2 border-t border-slate-200">
                    {zeroDivergencias ? (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-emerald-950 space-y-1">
                        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wide">
                          <Check className="w-4 h-4 text-emerald-700" />
                          <span>Declaração de Conciliação: Zero Divergências</span>
                        </div>
                        <p className="text-[11px] text-emerald-900 leading-relaxed">
                          Todos os totais por loja × mês de despesas e boletos batem rigorosamente
                          centavo a centavo entre a planilha de origem e os registros gravados no
                          sistema. Nenhuma discrepância detectada.
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-950 space-y-2">
                        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wide text-rose-900">
                          <AlertCircle className="w-4 h-4 text-rose-700" />
                          <span>
                            Declaração de Conciliação: {divergencias.length} Divergência(s)
                            Encontrada(s)
                          </span>
                        </div>
                        <p className="text-[11px] text-rose-900">
                          Os seguintes cruzamentos loja × mês apresentam diferença entre o somatório
                          das abas do arquivo e os totais do sistema:
                        </p>
                        <div className="space-y-1 font-mono text-[11px]">
                          {divergencias.map((d) => (
                            <div
                              key={`${d.lojaCodigo}_${d.competencia}`}
                              className="p-1.5 bg-white border border-rose-200 rounded text-rose-900"
                            >
                              •{' '}
                              <span className="font-bold">
                                {d.lojaCodigo} ({d.competencia})
                              </span>
                              : Planilha totaliza {formatBRL(d.totalPlanilha)} vs Sistema{' '}
                              {formatBRL(d.totalSistema)} (Diferença de{' '}
                              {formatBRL(d.diferencaTotal)})
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Auditoria de limpeza de órfãos e apoio */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 text-xs space-y-1.5">
                    <div className="font-semibold text-slate-900">
                      Resumo Complementar de Limpeza e Órfãos:
                    </div>
                    {Boolean(resultadoGravacao.orfãosRemovidos) && (
                      <div className="text-amber-800 font-medium">
                        • Órfãos / Duplicados anteriores removidos:{' '}
                        {resultadoGravacao.orfãosRemovidos} registros inconsistentes apagados.
                      </div>
                    )}
                    {Boolean(resultadoGravacao.orfaosSalariosCarollucasRemovidos) && (
                      <div className="text-rose-800 font-medium">
                        • Órfãos das abas de apoio SALARIOS/CAROLLUCAS removidos:{' '}
                        {resultadoGravacao.orfaosSalariosCarollucasRemovidos}{' '}
                        lançamento(s)/parcela(s) expurgados.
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
              )
            })()}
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
