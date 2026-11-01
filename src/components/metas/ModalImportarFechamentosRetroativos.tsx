import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  FileText,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react'
import type { Loja } from '@/types'
import {
  parseFechamentoWorkbook,
  salvarLoteFechamentosRetroativos,
  type ArquivoFechamentoParsed,
  type ResultadoImportacaoFechamentosLote,
} from '@/services/metasFechamentoImport'
import { useAuth } from '@/contexts/AuthContext'

interface ModalImportarFechamentosRetroativosProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lojasDisponiveis: Loja[]
  onSucesso: () => void
}

export const ModalImportarFechamentosRetroativos: React.FC<
  ModalImportarFechamentosRetroativosProps
> = ({ open, onOpenChange, lojasDisponiveis, onSucesso }) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [etapa, setEtapa] = useState<'upload' | 'revisao' | 'relatorio'>('upload')
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [progressoGravacao, setProgressoGravacao] = useState<{
    arquivoAtual: string
    concluidos: number
    total: number
  } | null>(null)

  const [arquivosParsed, setArquivosParsed] = useState<ArquivoFechamentoParsed[]>([])
  const [resultadoFinal, setResultadoFinal] = useState<ResultadoImportacaoFechamentosLote | null>(
    null,
  )
  const [arquivoExpandidoIdx, setArquivoExpandidoIdx] = useState<number | null>(null)

  const formatBRL = (val?: number) => {
    if (val === undefined || val === null) return 'R$ 0,00'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
  }

  const resetarEstado = () => {
    setEtapa('upload')
    setLoading(false)
    setSalvando(false)
    setProgressoGravacao(null)
    setArquivosParsed([])
    setResultadoFinal(null)
    setArquivoExpandidoIdx(null)
  }

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    try {
      setLoading(true)
      const listaParsed: ArquivoFechamentoParsed[] = []

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const buffer = await file.arrayBuffer()
        const parsed = parseFechamentoWorkbook(buffer, file.name, lojasDisponiveis)
        listaParsed.push(parsed)
      }

      setArquivosParsed(listaParsed)
      setEtapa('revisao')

      const validos = listaParsed.filter((a) => a.statusValido && a.lojaEncontrada)
      const invalidos = listaParsed.filter((a) => !a.statusValido || !a.lojaEncontrada)

      toast({
        title: `${listaParsed.length} planilha(s) analisada(s)`,
        description: `${validos.length} pronta(s) para importação; ${invalidos.length} com avisos/layout não reconhecido.`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao processar planilhas',
        description: err.message || 'Falha ao ler os arquivos selecionados.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleConfirmarImportacao = async () => {
    if (arquivosParsed.length === 0) return

    try {
      setSalvando(true)
      setProgressoGravacao({
        arquivoAtual: 'Iniciando processamento...',
        concluidos: 0,
        total: arquivosParsed.length,
      })

      const resultado = await salvarLoteFechamentosRetroativos(
        arquivosParsed,
        user?.id,
        (progresso) => setProgressoGravacao(progresso),
      )

      setResultadoFinal(resultado)
      setEtapa('relatorio')

      if (resultado.arquivosComSucesso > 0) {
        toast({
          title: 'Importação concluída',
          description: `${resultado.arquivosComSucesso} planilha(s) importada(s) com sucesso no histórico.`,
        })
        onSucesso()
      } else {
        toast({
          title: 'Atenção na importação',
          description: 'Nenhuma planilha pôde ser gravada. Veja o relatório detalhado.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Falha na gravação',
        description: err.message || 'Erro durante a persistência dos dados.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  // Estatísticas do lote
  const totalValidos = arquivosParsed.filter((a) => a.statusValido && a.lojaEncontrada).length
  const totalInvalidos = arquivosParsed.length - totalValidos
  const totalFaturamentoLote = arquivosParsed
    .filter((a) => a.statusValido && a.lojaEncontrada)
    .reduce((acc, a) => acc + a.totalMesLido, 0)

  return (
    <Dialog
      open={open}
      onOpenChange={(op) => {
        if (!salvando) {
          if (!op) resetarEstado()
          onOpenChange(op)
        }
      }}
    >
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
        {/* CABEÇALHO LINEAR */}
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              Importar Distribuição Diária de Fechamentos (Histórico Retroativo)
            </span>
            <span className="text-xs font-normal text-slate-500">
              {etapa === 'upload' && 'Passo 1 de 2: Seleção de arquivos'}
              {etapa === 'revisao' &&
                `Passo 2 de 2: Revisão do lote (${arquivosParsed.length} arquivos)`}
              {etapa === 'relatorio' && 'Relatório Final'}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 mt-1">
            Lançamento em lote de planilhas de fechamento de caixa para a distribuição diária
            (vendas diárias e metas do dia). A grade histórica mensal não é alterada.
          </DialogDescription>
        </DialogHeader>

        {/* CORPO MODAL */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {/* ETAPA 1: UPLOAD */}
          {etapa === 'upload' && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center hover:border-emerald-500 transition-colors bg-slate-50/50">
                <input
                  type="file"
                  id="input-fechamentos-multiplos"
                  multiple
                  accept=".xlsx,.xls"
                  onChange={handleFilesSelected}
                  className="hidden"
                  disabled={loading}
                />
                <label
                  htmlFor="input-fechamentos-multiplos"
                  className="cursor-pointer flex flex-col items-center justify-center gap-3"
                >
                  <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <strong className="text-sm font-semibold text-slate-800 block">
                      Clique para selecionar uma ou múltiplas planilhas XLSX
                    </strong>
                    <span className="text-xs text-slate-500 mt-1 block">
                      Suporta seleção simultânea de múltiplos arquivos (ex.: ~130 planilhas das 11
                      lojas).
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 mt-2">
                    Formato esperado no nome: &quot;FECHAMENTO DE
                    CAIXA.L&#123;NN&#125;.&#123;MES&#125;.&#123;AA&#125;&quot; (ex.: FECHAMENTO DE
                    CAIXA.L1.AGO.26.xlsx)
                  </span>
                </label>
              </div>

              {loading && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Analisando estrutura das planilhas e identificando lojas...</span>
                </div>
              )}

              <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <strong className="text-slate-800 block font-semibold">
                  Regras do Importador:
                </strong>
                <p>
                  • <strong>Layouts reconhecidos:</strong> Layout A (L1, L2, L5, L7, L8 — Total Dia,
                  Meta MEC, Meta Cacau), Layout B (L3, L4, L9, L10 — Total Dia, Meta 1, Meta 2, Meta
                  3) e Layout C (L6, L11 — Total Dia, Meta 1, Meta 2).
                </p>
                <p>
                  • <strong>Aba processada:</strong> Lê exclusivamente a aba &quot;Planilha1&quot;
                  (abas como &quot;BAZAR&quot; são ignoradas).
                </p>
                <p>
                  • <strong>Datas ancoradas:</strong> Cada coluna representa o N-ésimo dia do mês
                  extraído do nome do arquivo, ignorando linhas de dias inconsistentes.
                </p>
                <p>
                  • <strong>Dias fechados:</strong> Dias com TOTAL DIA vazio são marcados como
                  fechados sem erro.
                </p>
                <p>
                  • <strong>Idempotência por loja + data:</strong> Reimportar substitui os registros
                  daqueles dias sem duplicar.
                </p>
                <p>
                  • <strong>Grade mensal preservada:</strong> A importação NÃO grava nada na grade
                  histórica mensal (metas_mensais) — apenas preenche a distribuição diária.
                </p>
              </div>
            </div>
          )}

          {/* ETAPA 2: REVISÃO DO LOTE */}
          {etapa === 'revisao' && (
            <div className="space-y-4">
              {/* Resumo linear sem badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Total de Arquivos</span>
                  <strong className="text-sm font-semibold text-slate-900">
                    {arquivosParsed.length} arquivo(s)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Válidos para Gravação</span>
                  <strong className="text-sm font-semibold text-emerald-700">
                    {totalValidos} arquivo(s)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Com Avisos / Não Reconhecidos</span>
                  <strong
                    className={`text-sm font-semibold ${
                      totalInvalidos > 0 ? 'text-rose-600' : 'text-slate-700'
                    }`}
                  >
                    {totalInvalidos} arquivo(s)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Soma dos Dias Lidos</span>
                  <strong className="text-sm font-semibold text-slate-900">
                    {formatBRL(totalFaturamentoLote)}
                  </strong>
                </div>
              </div>

              {salvando && progressoGravacao && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>
                      Gravando: <strong>{progressoGravacao.arquivoAtual}</strong>
                    </span>
                  </div>
                  <span className="font-semibold">
                    {progressoGravacao.concluidos} de {progressoGravacao.total}
                  </span>
                </div>
              )}

              {/* Lista dos arquivos analisados */}
              <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100 max-h-[50vh] overflow-y-auto">
                {arquivosParsed.map((arq, idx) => {
                  const expandido = arquivoExpandidoIdx === idx
                  const ok = arq.statusValido && !!arq.lojaEncontrada

                  return (
                    <div
                      key={`${arq.nomeArquivo}-${idx}`}
                      className={`p-3 text-xs transition-colors ${
                        ok ? 'bg-white hover:bg-slate-50/50' : 'bg-rose-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {ok ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <strong className="text-slate-800 font-semibold block truncate">
                              {arq.nomeArquivo}
                            </strong>
                            <span className="text-[11px] text-slate-500 block">
                              Loja:{' '}
                              <span className="font-medium text-slate-700">
                                {arq.lojaEncontrada
                                  ? `${arq.lojaEncontrada.codigo} — ${arq.lojaEncontrada.nome}`
                                  : `Código ${arq.lojaCodigoOriginal || 'desconhecido'}`}
                              </span>{' '}
                              • Competência:{' '}
                              <span className="font-medium text-slate-700">
                                {arq.competencia || 'N/D'}
                              </span>{' '}
                              • Layout:{' '}
                              <span className="font-medium text-slate-700">
                                {arq.layout === 'LAYOUT_A'
                                  ? 'Layout A (Cacau)'
                                  : arq.layout === 'LAYOUT_B'
                                    ? 'Layout B (Under/Havaianas)'
                                    : arq.layout === 'LAYOUT_C'
                                      ? 'Layout C (Pingo Doce)'
                                      : 'não identificado'}
                              </span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <span className="text-[11px] text-slate-500 block">
                              {arq.diasComVenda} dias c/ venda •{' '}
                              {arq.dias.filter((d) => !d.aberto).length} fechados
                            </span>
                            <strong className="text-xs font-semibold text-slate-800 block">
                              Soma: {formatBRL(arq.totalMesLido)}
                            </strong>
                          </div>

                          <button
                            type="button"
                            onClick={() => setArquivoExpandidoIdx(expandido ? null : idx)}
                            className="p-1 rounded hover:bg-slate-100 text-slate-500"
                            title="Ver detalhes"
                          >
                            {expandido ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Área expandida com avisos e resumo das metas lidas */}
                      {expandido && (
                        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 bg-slate-50/70 p-2.5 rounded">
                          <div>
                            <span className="text-[11px] text-slate-500 font-semibold block">
                              Metas lidas do mês:
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1 text-[11px]">
                              {arq.totaisMetasMes.metaMec !== undefined && (
                                <div>
                                  Meta MEC: <strong>{formatBRL(arq.totaisMetasMes.metaMec)}</strong>
                                </div>
                              )}
                              {arq.totaisMetasMes.metaCacau !== undefined && (
                                <div>
                                  Meta Cacau:{' '}
                                  <strong>{formatBRL(arq.totaisMetasMes.metaCacau)}</strong>
                                </div>
                              )}
                              {arq.totaisMetasMes.meta1 !== undefined && (
                                <div>
                                  Meta 1: <strong>{formatBRL(arq.totaisMetasMes.meta1)}</strong>
                                </div>
                              )}
                              {arq.totaisMetasMes.meta2 !== undefined && (
                                <div>
                                  Meta 2: <strong>{formatBRL(arq.totaisMetasMes.meta2)}</strong>
                                </div>
                              )}
                              {arq.totaisMetasMes.meta3 !== undefined && (
                                <div>
                                  Meta 3: <strong>{formatBRL(arq.totaisMetasMes.meta3)}</strong>
                                </div>
                              )}
                            </div>
                          </div>

                          {arq.linhasReconhecidas.length > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Linhas mapeadas: {arq.linhasReconhecidas.join(', ')}
                            </div>
                          )}

                          {arq.avisos.length > 0 && (
                            <div className="space-y-1">
                              <span className="text-[11px] font-semibold text-amber-700 block">
                                Avisos:
                              </span>
                              {arq.avisos.map((av, avIdx) => (
                                <p key={avIdx} className="text-[11px] text-amber-800">
                                  • {av}
                                </p>
                              ))}
                            </div>
                          )}

                          {arq.erroFatal && (
                            <div className="text-[11px] text-rose-700 font-medium">
                              Erro impeditivo: {arq.erroFatal}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ETAPA 3: RELATÓRIO FINAL */}
          {etapa === 'relatorio' && resultadoFinal && (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-lg border text-xs ${
                  resultadoFinal.sucesso
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {resultadoFinal.sucesso ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  )}
                  <span>
                    Importação Finalizada: {resultadoFinal.arquivosComSucesso} com sucesso de{' '}
                    {resultadoFinal.totalArquivos} arquivo(s)
                  </span>
                </div>
                <p className="mt-1">
                  A distribuição diária (vendas diárias e metas do dia) foi gravada de forma
                  idempotente por loja e data. A grade histórica mensal foi integralmente
                  preservada.
                </p>
              </div>

              {resultadoFinal.errosGerais.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800 space-y-1">
                  <strong className="block font-semibold">Ocorrências durante o lote:</strong>
                  {resultadoFinal.errosGerais.map((eg, idx) => (
                    <p key={idx}>• {eg}</p>
                  ))}
                </div>
              )}

              {/* Tabela do relatório por arquivo */}
              <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100 max-h-[50vh] overflow-y-auto">
                {resultadoFinal.relatorios.map((rel, idx) => {
                  const somaLida =
                    rel.somaDiasLidos !== undefined ? rel.somaDiasLidos : rel.totalMesLido || 0
                  return (
                    <div key={idx} className="p-3 text-xs space-y-1 bg-white hover:bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {rel.sucesso ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          )}
                          <strong className="text-slate-800 font-semibold">
                            {rel.nomeArquivo}
                          </strong>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-500 block">
                            Soma dos dias lidos
                          </span>
                          <span className="font-semibold text-slate-800">
                            {formatBRL(somaLida)}
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Loja: {rel.lojaNome || rel.lojaCodigo}</span>
                        <span>Competência: {rel.competencia}</span>
                        <span>Dias com venda: {rel.diasComVenda}</span>
                        <span>Dias fechados: {rel.diasFechados}</span>
                        {rel.diasGravados !== undefined && (
                          <span>Dias gravados: {rel.diasGravados}</span>
                        )}
                      </div>

                      {rel.metasLidas && Object.keys(rel.metasLidas).length > 0 && (
                        <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                          {rel.metasLidas.metaMec !== undefined && (
                            <span>Meta MEC: {formatBRL(rel.metasLidas.metaMec)}</span>
                          )}
                          {rel.metasLidas.metaCacau !== undefined && (
                            <span>Meta Cacau: {formatBRL(rel.metasLidas.metaCacau)}</span>
                          )}
                          {rel.metasLidas.meta1 !== undefined && (
                            <span>Meta 1: {formatBRL(rel.metasLidas.meta1)}</span>
                          )}
                          {rel.metasLidas.meta2 !== undefined && (
                            <span>Meta 2: {formatBRL(rel.metasLidas.meta2)}</span>
                          )}
                          {rel.metasLidas.meta3 !== undefined && (
                            <span>Meta 3: {formatBRL(rel.metasLidas.meta3)}</span>
                          )}
                        </div>
                      )}

                      {rel.avisos && rel.avisos.length > 0 && (
                        <div className="text-[11px] text-amber-700 mt-1">
                          Avisos: {rel.avisos.join(' | ')}
                        </div>
                      )}

                      {rel.erro && (
                        <div className="text-[11px] text-rose-700 font-medium mt-1">
                          Falha: {rel.erro}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* RODAPÉ COM AÇÕES */}
        <DialogFooter className="border-t border-slate-100 pt-3 flex items-center justify-between sm:justify-between">
          <div>
            {etapa === 'revisao' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEtapa('upload')}
                disabled={salvando}
                className="text-xs h-8"
              >
                Voltar e escolher outros arquivos
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {etapa === 'upload' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="text-xs h-8"
              >
                Cancelar
              </Button>
            )}

            {etapa === 'revisao' && (
              <>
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
                  type="button"
                  size="sm"
                  onClick={handleConfirmarImportacao}
                  disabled={salvando || totalValidos === 0}
                  className="text-xs h-8 gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white"
                >
                  {salvando ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Gravando Lote...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      Confirmar Importação ({totalValidos} planilhas)
                    </>
                  )}
                </Button>
              </>
            )}

            {etapa === 'relatorio' && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false)
                  resetarEstado()
                }}
                className="text-xs h-8 bg-slate-900 text-white hover:bg-slate-800"
              >
                Concluir e Fechar
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarFechamentosRetroativos
