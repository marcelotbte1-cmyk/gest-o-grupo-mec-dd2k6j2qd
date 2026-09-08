import React, { useState, useRef } from 'react'
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowRight,
  FileCheck,
  X,
  FileText,
  Calendar,
  Layers,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  parseCSV,
  parseXLSX,
  interpretarLinhasFechamento,
  ParsedFechamentoResult,
  MeioPagamentoDisponivel,
} from '@/lib/fechamentoParser'
import { useToast } from '@/hooks/use-toast'

export interface ImportPreviewModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  meiosLoja: MeioPagamentoDisponivel[]
  onApplyParsedData: (data: {
    file: File
    itensValores: { [meioId: string]: number }
    totalPdv?: number
    tickets?: number
    fundoContado?: number
    dataSugerida?: string
    nomeArquivo: string
  }) => void
}

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
  open,
  onOpenChange,
  meiosLoja,
  onApplyParsedData,
}) => {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [parsing, setParsing] = useState(false)
  const [parseResult, setParseResult] = useState<ParsedFechamentoResult | null>(null)

  // Estado editável da prévia para o usuário poder ajustar antes de aplicar
  const [editableMeios, setEditableMeios] = useState<{ [meioId: string]: number }>({})
  const [editableTotalPdv, setEditableTotalPdv] = useState<number | string>('')
  const [editableTickets, setEditableTickets] = useState<number | string>('')
  const [editableFundo, setEditableFundo] = useState<number | string>('')
  const [sugerirData, setSugerirData] = useState<string>('')

  const handleReset = () => {
    setSelectedFile(null)
    setParseResult(null)
    setEditableMeios({})
    setEditableTotalPdv('')
    setEditableTickets('')
    setEditableFundo('')
    setSugerirData('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setSelectedFile(file)
    setParsing(true)
    setParseResult(null)

    try {
      const fileNameLower = file.name.toLowerCase()
      let rawRows: string[][] = []
      let format: 'xlsx' | 'csv' | 'desconhecido' = 'desconhecido'

      if (fileNameLower.endsWith('.xlsx')) {
        format = 'xlsx'
        const buffer = await file.arrayBuffer()
        try {
          rawRows = await parseXLSX(buffer)
        } catch (err: any) {
          console.warn('Erro ao ler XLSX via descompressor nativo, tentando CSV fallback:', err)
          // Se falhou por formato especial, tenta como texto
          const text = await file.text()
          rawRows = parseCSV(text)
        }
      } else {
        // .csv, .xls textual ou delimitado
        format = 'csv'
        const text = await file.text()
        rawRows = parseCSV(text)
      }

      const interpretation = interpretarLinhasFechamento(rawRows, meiosLoja)
      interpretation.formato = format
      setParseResult(interpretation)

      // Inicializa os campos editáveis da prévia
      const initMeios: { [meioId: string]: number } = {}
      interpretation.itensMeios.forEach((item) => {
        initMeios[item.meioPagamentoId] = item.valor
      })
      setEditableMeios(initMeios)

      if (interpretation.totalPdvIdentificado !== undefined) {
        setEditableTotalPdv(interpretation.totalPdvIdentificado)
      } else {
        setEditableTotalPdv('')
      }

      if (interpretation.ticketsIdentificados !== undefined) {
        setEditableTickets(interpretation.ticketsIdentificados)
      } else {
        setEditableTickets('')
      }

      if (interpretation.fundoIdentificado !== undefined) {
        setEditableFundo(interpretation.fundoIdentificado)
      } else {
        setEditableFundo('')
      }

      if (interpretation.dataIdentificada) {
        setSugerirData(interpretation.dataIdentificada)
      }

      toast({
        title: interpretation.sucesso ? 'Planilha interpretada!' : 'Arquivo carregado',
        description: interpretation.sucesso
          ? `${interpretation.itensMeios.length} formas de pagamento identificadas. Revise a prévia.`
          : 'Não foi possível mapear colunas automaticamente com precisão, mas você pode usar o arquivo como anexo.',
      })
    } catch (err: any) {
      console.error('Erro ao processar arquivo:', err)
      toast({
        title: 'Erro ao interpretar arquivo',
        description: err.message || 'Arquivo corrompido ou formato incompatível.',
        variant: 'destructive',
      })
    } finally {
      setParsing(false)
    }
  }

  const handleMeioValueChange = (meioId: string, valStr: string) => {
    const val = parseFloat(valStr.replace(',', '.')) || 0
    setEditableMeios((prev) => ({
      ...prev,
      [meioId]: val,
    }))
  }

  const handleManualBindUnrecognized = (meioId: string, valor: number) => {
    if (!meioId) return
    setEditableMeios((prev) => ({
      ...prev,
      [meioId]: (prev[meioId] || 0) + valor,
    }))
    toast({
      title: 'Valor vinculado!',
      description: `R$ ${valor.toFixed(2)} associado ao meio de pagamento.`,
    })
  }

  const handleConfirmApply = () => {
    if (!selectedFile) return

    onApplyParsedData({
      file: selectedFile,
      itensValores: editableMeios,
      totalPdv: editableTotalPdv !== '' ? Number(editableTotalPdv) : undefined,
      tickets: editableTickets !== '' ? Number(editableTickets) : undefined,
      fundoContado: editableFundo !== '' ? Number(editableFundo) : undefined,
      dataSugerida: sugerirData || undefined,
      nomeArquivo: selectedFile.name,
    })

    toast({
      title: 'Dados pré-preenchidos no formulário!',
      description: `O arquivo ${selectedFile.name} foi adicionado como anexo deste fechamento.`,
    })

    handleReset()
    onOpenChange(false)
  }

  const totalReconhecidoSoma = Object.values(editableMeios).reduce((acc, v) => acc + (v || 0), 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden bg-white">
        <DialogHeader className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-700">
              <UploadCloud className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-sm sm:text-base font-bold text-slate-900">
                Importar Arquivo de Fechamento Diário da Loja
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Envie a planilha (.xlsx / .xls / .csv) enviada pela loja Cacau. O sistema
                interpretará os valores e guardará o arquivo como comprovante/anexo.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
          {/* Seção 1: Área de Upload */}
          {!selectedFile ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-amber-300 bg-amber-50/30 hover:bg-amber-50/60 transition-colors rounded-xl p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-3"
            >
              <div className="w-12 h-12 rounded-full bg-white shadow-sm flex items-center justify-center text-amber-600">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-800">
                  Clique para selecionar o arquivo de fechamento
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Formatos aceitos: <strong>.xlsx, .xls ou .csv</strong> das lojas Cacau Show
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bg-white text-xs border-amber-300 text-amber-900 hover:bg-amber-100 mt-2"
              >
                Buscar no Computador
              </Button>
            </div>
          ) : (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
              <div className="flex items-center gap-2.5 truncate">
                <FileText className="w-5 h-5 text-amber-600 shrink-0" />
                <div className="truncate">
                  <p className="font-semibold text-slate-800 truncate text-xs">
                    {selectedFile.name}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {(selectedFile.size / 1024).toFixed(1)} KB •{' '}
                    {parseResult?.formato?.toUpperCase() || 'ARQUIVO'} •{' '}
                    {parseResult?.linhasLidas || 0} linhas analisadas
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="text-slate-400 hover:text-red-600 text-xs h-7 px-2"
              >
                Trocar Arquivo
              </Button>
            </div>
          )}

          {parsing && (
            <div className="p-6 text-center text-slate-500 space-y-2">
              <div className="animate-spin w-6 h-6 border-2 border-amber-600 border-t-transparent rounded-full mx-auto" />
              <p className="text-xs">Lendo e interpretando colunas e linhas da planilha...</p>
            </div>
          )}

          {/* Seção 2: Prévia dos Dados Reconhecidos */}
          {parseResult && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              {/* Notificação / Resumo */}
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  parseResult.sucesso
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50/70 border-amber-200 text-amber-900'
                }`}
              >
                {parseResult.sucesso ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    {parseResult.sucesso
                      ? 'Interpretação Concluída com Sucesso'
                      : 'Atenção na Leitura do Arquivo'}
                  </p>
                  <p className="text-[11px] leading-relaxed opacity-90">
                    {parseResult.sucesso
                      ? 'Confira os valores reconhecidos abaixo. Você pode ajustar qualquer campo manualmente antes de aplicar ao formulário.'
                      : 'O layout do arquivo não continha colunas óbvias. Você pode vincular as linhas manualmente ou apenas guardar o arquivo como anexo.'}
                  </p>
                </div>
              </div>

              {/* Informações Gerais Detectadas */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50/80 p-3 rounded-lg border border-slate-200">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-400" /> Data Identificada
                  </label>
                  <Input
                    type="date"
                    value={sugerirData}
                    onChange={(e) => setSugerirData(e.target.value)}
                    className="h-7 text-xs bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-slate-500">
                    Total Vendas PDV (R$)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={editableTotalPdv}
                    onChange={(e) => setEditableTotalPdv(e.target.value)}
                    placeholder="0,00"
                    className="h-7 text-xs bg-white font-semibold text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-slate-500">
                    Qtd. de Tickets
                  </label>
                  <Input
                    type="number"
                    value={editableTickets}
                    onChange={(e) => setEditableTickets(e.target.value)}
                    placeholder="0"
                    className="h-7 text-xs bg-white"
                  />
                </div>
              </div>

              {/* Tabela de Meios de Pagamento Reconhecidos */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="p-2.5 px-3 bg-slate-100/70 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-700 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-amber-600" />
                    Meios de Pagamento da Loja ({meiosLoja.length})
                  </span>
                  <Badge variant="outline" className="text-[11px] font-mono bg-white">
                    Soma Reconhecida: R${' '}
                    {totalReconhecidoSoma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </Badge>
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {meiosLoja.map((m) => {
                    const val = editableMeios[m.id] ?? ''
                    const itemReconhecido = parseResult.itensMeios.find(
                      (it) => it.meioPagamentoId === m.id,
                    )

                    return (
                      <div
                        key={m.id}
                        className={`p-2.5 px-3 flex items-center justify-between gap-3 text-xs ${
                          val && Number(val) > 0 ? 'bg-amber-50/20' : 'bg-white'
                        }`}
                      >
                        <div className="flex-1 truncate">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-800 truncate">{m.nome}</span>
                            {m.categoria && (
                              <span className="text-[9px] px-1.5 py-0.2 bg-slate-100 text-slate-500 rounded">
                                {m.categoria}
                              </span>
                            )}
                          </div>
                          {itemReconhecido && (
                            <p className="text-[10px] text-emerald-600 truncate mt-0.5">
                              ✓ Mapeado de: "{itemReconhecido.labelDetectado}"
                            </p>
                          )}
                        </div>

                        <div className="w-32 shrink-0 relative">
                          <span className="absolute left-2 top-1.5 text-slate-400 text-[10px]">
                            R$
                          </span>
                          <Input
                            type="number"
                            step="0.01"
                            value={val}
                            onChange={(e) => handleMeioValueChange(m.id, e.target.value)}
                            placeholder="0,00"
                            className="h-7 text-xs pl-6 text-right font-mono font-semibold"
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Colunas / Linhas NÃO reconhecidas — Transparência sem inventar nada */}
              {parseResult.itensNaoReconhecidos.length > 0 && (
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 text-[11px] flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
                      Linhas / Valores Não Reconhecidos Automaticamente (
                      {parseResult.itensNaoReconhecidos.length})
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Nenhum valor foi inventado. Você pode associar manualmente se desejar:
                    </span>
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {parseResult.itensNaoReconhecidos.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-2 bg-white rounded border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="truncate">
                          <span className="font-mono text-slate-400 mr-2">#{item.linha}</span>
                          <strong className="text-slate-800">{item.label}</strong>
                          <span className="ml-2 font-mono text-amber-700 font-semibold">
                            R$ {item.valorNum?.toFixed(2) || item.valorStr}
                          </span>
                        </div>

                        {item.valorNum !== undefined && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              aria-label="Vincular a meio"
                              className="h-6 text-[10px] px-1 rounded border border-slate-200 bg-white"
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value && item.valorNum) {
                                  handleManualBindUnrecognized(e.target.value, item.valorNum)
                                }
                              }}
                            >
                              <option value="">Vincular a meio...</option>
                              {meiosLoja.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.nome}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <FileCheck className="w-3.5 h-3.5 text-slate-400" />
            <span>O arquivo original será guardado como anexo deste fechamento.</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!selectedFile || parsing}
              onClick={handleConfirmApply}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Aplicar ao Fechamento
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default ImportPreviewModal
