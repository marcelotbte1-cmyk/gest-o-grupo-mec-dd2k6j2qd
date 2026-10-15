import React, { useState } from 'react'
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Store,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  parseFinancas360Workbook,
  salvarFechamentosFinancas360Lote,
  type ResultadoParseFinancas360,
  type DiaFinancas360Agrupado,
} from '@/services/financas360ImportParser'

export interface ModalImportarFinancas360Props {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  lojas: any[]
  lojaPadraoId?: string
  usuarioId?: string
  onImportadoSucesso?: () => void | Promise<void>
}

export const ModalImportarFinancas360: React.FC<ModalImportarFinancas360Props> = ({
  aberto,
  onOpenChange,
  lojas,
  lojaPadraoId,
  usuarioId,
  onImportadoSucesso,
}) => {
  const { toast } = useToast()

  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(() => {
    if (lojaPadraoId && lojaPadraoId !== 'todas') return lojaPadraoId
    return lojas[0]?.id || ''
  })

  const [arquivoNome, setArquivoNome] = useState('')
  const [lendoArquivo, setLendoArquivo] = useState(false)
  const [gravandoLote, setGravandoLote] = useState(false)
  const [progressoTexto, setProgressoTexto] = useState('')
  const [resultadoParse, setResultadoParse] = useState<ResultadoParseFinancas360 | null>(null)

  // Sincroniza loja padrão se mudar externamente
  React.useEffect(() => {
    if (lojaPadraoId && lojaPadraoId !== 'todas') {
      setLojaSelecionadaId(lojaPadraoId)
    } else if (!lojaSelecionadaId && lojas.length > 0) {
      setLojaSelecionadaId(lojas[0].id)
    }
  }, [lojaPadraoId, lojas, lojaSelecionadaId])

  const handleFechar = () => {
    if (gravandoLote) return
    setResultadoParse(null)
    setArquivoNome('')
    setProgressoTexto('')
    onOpenChange(false)
  }

  const handleUploadArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setLendoArquivo(true)
    setArquivoNome(file.name)
    setResultadoParse(null)
    setProgressoTexto('Lendo arquivo Finanças 360 e analisando transações dia a dia...')

    try {
      const buffer = await file.arrayBuffer()
      const parsed = parseFinancas360Workbook(buffer, file.name)

      if (!parsed.sucesso || parsed.dias.length === 0) {
        toast({
          title: 'Arquivo não reconhecido',
          description:
            parsed.erros.join('; ') ||
            'Não foi possível extrair transações válidas do relatório Finanças 360.',
          variant: 'destructive',
        })
        setResultadoParse(null)
      } else {
        setResultadoParse(parsed)

        // Se identificou loja sugerida, busca nas lojas cadastradas
        if (parsed.lojaSugeridaCodigo) {
          const ljEncontrada = lojas.find(
            (l) =>
              l.codigo?.toLowerCase() === parsed.lojaSugeridaCodigo?.toLowerCase() ||
              l.nome?.toLowerCase().includes('taubate') ||
              (l.codigo && parsed.lojaSugeridaCodigo?.includes(l.codigo)),
          )
          if (ljEncontrada) {
            setLojaSelecionadaId(ljEncontrada.id)
          }
        }

        toast({
          title: 'Relatório Finanças 360 lido!',
          description: `${parsed.dias.length} dias e ${parsed.totalTransacoes} transações mapeados com sucesso.`,
        })
      }
    } catch (err: any) {
      console.error('Erro ao processar XLSX Finanças 360:', err)
      toast({
        title: 'Erro ao ler arquivo',
        description: err.message || 'Falha ao processar o arquivo XLSX.',
        variant: 'destructive',
      })
      setResultadoParse(null)
    } finally {
      setLendoArquivo(false)
      setProgressoTexto('')
      // Limpa o input file para permitir selecionar o mesmo arquivo novamente
      e.target.value = ''
    }
  }

  const handleConfirmarGravacao = async () => {
    if (!resultadoParse || !lojaSelecionadaId) {
      toast({
        title: 'Selecione uma loja de destino',
        description: 'É necessário indicar para qual loja os fechamentos serão importados.',
        variant: 'destructive',
      })
      return
    }

    try {
      setGravandoLote(true)
      setProgressoTexto('Gravando conferência Finanças 360 na CONCILIAÇÃO / AUDITORIA...')

      const res = await salvarFechamentosFinancas360Lote(
        lojaSelecionadaId,
        resultadoParse.dias,
        arquivoNome || 'financas_360.xlsx',
        usuarioId || '',
      )

      if (res.erros.length > 0 && res.gravados === 0 && res.atualizados === 0) {
        toast({
          title: 'Erro ao gravar conciliação',
          description: res.erros.join('; '),
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Importação Finanças 360 concluída!',
          description: `${res.gravados + res.atualizados} dia(s) integrados na CONCILIAÇÃO / AUDITORIA (${res.gravados} novos, ${res.atualizados} atualizados). Lançamentos da loja preservados integralmente.`,
        })
        handleFechar()
        if (onImportadoSucesso) {
          await onImportadoSucesso()
        }
      }
    } catch (err: any) {
      console.error('Erro na gravação do lote Finanças 360:', err)
      toast({
        title: 'Erro ao gravar',
        description: err.message || 'Falha na persistência da conciliação.',
        variant: 'destructive',
      })
    } finally {
      setGravandoLote(false)
      setProgressoTexto('')
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(val || 0)
  }

  return (
    <Dialog open={aberto} onOpenChange={handleFechar}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-600" />
            Importar Relatório Finanças 360 (Retaguarda Cacau)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            O relatório transacional do mês inteiro alimenta exclusivamente a{' '}
            <strong>CONCILIAÇÃO / AUDITORIA</strong> como segunda fonte comparativa da retaguarda.
            Os fechamentos e lançamentos da loja ficam preservados integralmente sem sobreposição.
          </DialogDescription>
        </DialogHeader>

        {/* 1. Seleção de Loja e Explicação Linear */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="space-y-1">
            <label className="text-slate-700 font-semibold block">Loja de Destino *</label>
            <select
              value={lojaSelecionadaId}
              onChange={(e) => setLojaSelecionadaId(e.target.value)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs"
            >
              {lojas.map((lj) => (
                <option key={lj.id} value={lj.id}>
                  {lj.codigo} — {lj.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600 flex flex-col justify-center">
            <div>
              <strong>Mapeamento das 14 modalidades para CONCILIAÇÃO / AUDITORIA:</strong> Dinheiro,
              Créd TEF 1x, Créd TEF Parc, Débito TEF, PIX TEF, PIX POS, Alimentação TEF, PÓS Débito,
              PÓS Crédito, PÓS Créd Parc, IFOOD, E-commerce, Mazza Dinheiro e Boleto. Os dados da
              loja não são alterados.
            </div>
          </div>
        </div>

        {/* 2. Upload de Arquivo XLSX */}
        <div className="border-2 border-dashed border-slate-300 rounded-lg p-5 text-center bg-slate-50 hover:bg-slate-100/60 transition-colors">
          <Upload className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
          <p className="font-semibold text-slate-800">
            Selecione o arquivo do relatório Finanças 360 (.xlsx)
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Relatório analítico transacional da retaguarda comercial Cacau Show (ex.:
            jjj-e0287.xlsx)
          </p>

          <input
            type="file"
            accept=".xlsx,.xls"
            disabled={lendoArquivo || gravandoLote}
            onChange={handleUploadArquivo}
            className="mt-3 text-xs block mx-auto text-slate-600 file:mr-2 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200 cursor-pointer"
          />

          {lendoArquivo && (
            <div className="text-amber-700 font-medium mt-2 flex items-center justify-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              {progressoTexto || 'Lendo e agrupando transações dia a dia...'}
            </div>
          )}

          {arquivoNome && !lendoArquivo && (
            <div className="text-[11px] text-slate-500 mt-1">
              Arquivo selecionado: <strong>{arquivoNome}</strong>
            </div>
          )}
        </div>

        {/* 3. Preview do Resumo por Dia Antes de Gravar */}
        {resultadoParse && (
          <div className="space-y-3 border border-slate-200 rounded-lg p-3 bg-white">
            {/* Cabeçalho do Preview */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div className="space-y-0.5">
                <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Resumo Identificado: {resultadoParse.dias.length} dias •{' '}
                  {resultadoParse.totalTransacoes} transações
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Loja no arquivo:{' '}
                  <strong>
                    Cód {resultadoParse.codLojaIdentificado || '—'} —{' '}
                    {resultadoParse.nomeLojaIdentificado || 'Não especificada'}
                  </strong>{' '}
                  {resultadoParse.lojaSugeridaCodigo && `(${resultadoParse.lojaSugeridaCodigo})`} •
                  PDVs encontrados:{' '}
                  <strong>{resultadoParse.pdvsEncontrados.join(', ') || '01'}</strong>
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase block">
                    Total Consolidado
                  </span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatBRL(resultadoParse.totalConsolidado)}
                  </span>
                </div>
                {resultadoParse.totalTaxasConsolidado > 0 && (
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 uppercase block">
                      Taxas Identificadas
                    </span>
                    <span className="font-mono text-amber-700 text-xs font-semibold">
                      {formatBRL(resultadoParse.totalTaxasConsolidado)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Modalidades Presentes no Período */}
            <div className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px] space-y-1">
              <span className="font-semibold text-slate-700 block">
                Composição por Modalidade no Período:
              </span>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
                {resultadoParse.modalidadesPresentes.map((m) => (
                  <span key={m.chave}>
                    <strong>{m.label}:</strong> {formatBRL(m.valorTotal)} ({m.transacoesQtd} tx)
                  </span>
                ))}
              </div>
            </div>

            {/* Taxas por Bandeira se presentes */}
            {resultadoParse.totalTaxasConsolidado > 0 && (
              <div className="p-2 bg-amber-50/60 border border-amber-200 rounded text-[11px] text-amber-900">
                <strong>Taxas identificadas por bandeira:</strong>{' '}
                {Object.entries(resultadoParse.taxasConsolidadasPorBandeira)
                  .map(([band, val]) => `${band}: ${formatBRL(val)}`)
                  .join(' • ')}
              </div>
            )}

            {/* Aviso de modalidades não mapeadas se houver */}
            {resultadoParse.modalidadesNaoMapeadasUnicas.length > 0 && (
              <div className="p-2 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-800 flex items-start gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Modalidades não mapeadas encontradas:</strong>{' '}
                  {resultadoParse.modalidadesNaoMapeadasUnicas.join('; ')}
                </div>
              </div>
            )}

            {/* Tabela de Preview Dia a Dia */}
            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded text-[11px]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700 sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-1.5 font-bold">Data</th>
                    <th className="p-1.5 font-bold text-center">PDVs</th>
                    <th className="p-1.5 font-bold text-center">Vendas</th>
                    <th className="p-1.5 font-bold text-right">Total 360</th>
                    <th className="p-1.5 font-bold">Resumo por Coluna (CONCILIAÇÃO / AUDITORIA)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {resultadoParse.dias.map((d: DiaFinancas360Agrupado) => {
                    const colunasAfetadas = Object.entries(d.valoresPorChave)
                      .filter(([_, v]) => (v || 0) > 0)
                      .map(([k, v]) => `${k}: ${formatBRL(v || 0)}`)
                      .join(' | ')

                    return (
                      <tr key={d.dataIso} className="hover:bg-slate-50">
                        <td className="p-1.5 font-bold text-slate-900">{d.dataIso}</td>
                        <td className="p-1.5 text-center text-slate-600 font-sans">
                          {d.pdvs.join(', ') || '01'}
                        </td>
                        <td className="p-1.5 text-center text-slate-600">
                          {d.quantidadeTransacoes}
                        </td>
                        <td className="p-1.5 text-right font-bold text-slate-900">
                          {formatBRL(d.totalDia)}
                        </td>
                        <td className="p-1.5 text-[10px] text-slate-600 font-sans truncate max-w-sm">
                          {colunasAfetadas || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-2 bg-amber-50/50 border border-amber-200 rounded text-[11px] text-amber-900">
              <strong>Regra de Conferência e Idempotência:</strong> Ao confirmar, os valores do
              Finanças 360 serão gravados na conciliação da loja selecionada com deduplicação por
              loja+data. O fechamento diário preenchido pela loja fica integralmente preservado.
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={gravandoLote}
            onClick={handleFechar}
            className="text-xs"
          >
            Cancelar
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={!resultadoParse || gravandoLote}
            onClick={handleConfirmarGravacao}
            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            {gravandoLote ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Gravando na CONCILIAÇÃO / AUDITORIA...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                Confirmar e Gravar na CONCILIAÇÃO / AUDITORIA ({resultadoParse?.dias.length ||
                  0}{' '}
                dias)
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarFinancas360
