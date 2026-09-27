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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react'
import type { Loja, MetaModeloOperacao } from '@/types'
import {
  lerWorkbookMetas,
  autoMapearColunas,
  processarLinhasMapeadas,
  type AbaPlanilhaMeta,
  type LinhaMetaImportada,
} from '@/services/metasImportParser'
import { salvarMetaMensal } from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'

interface ModalImportacaoMetasProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  modelo: MetaModeloOperacao | null
  anoPadrao: number
  onSucesso: () => void
}

export const ModalImportacaoMetas: React.FC<ModalImportacaoMetasProps> = ({
  open,
  onOpenChange,
  loja,
  modelo,
  anoPadrao,
  onSucesso,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [etapa, setEtapa] = useState<'upload' | 'mapeamento' | 'preview'>('upload')
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const [nomeArquivo, setNomeArquivo] = useState('')
  const [abas, setAbas] = useState<AbaPlanilhaMeta[]>([])
  const [abaSelecionada, setAbaSelecionada] = useState<string>('')
  const [anoReferencia, setAnoReferencia] = useState<number>(anoPadrao)

  // Mapeamento de colunas do sistema -> coluna da planilha
  const [mapeamento, setMapeamento] = useState<Record<string, string>>({})
  const [linhasProcessadas, setLinhasProcessadas] = useState<LinhaMetaImportada[]>([])

  const camposSistemaDisponiveis = [
    { chave: 'competencia', label: 'Mês/Ano ou Competência (ex: Jan/2024 ou 01/2024)' },
    { chave: 'ano', label: 'Ano (se coluna separada)' },
    { chave: 'meta_1', label: 'Meta 1 (R$)' },
    { chave: 'meta_2', label: 'Meta 2 (R$)' },
    { chave: 'meta_3', label: 'Meta 3 (R$)' },
    { chave: 'meta_mec', label: 'Meta MEC (R$)' },
    { chave: 'meta_cacau', label: 'Meta Cacau (R$)' },
    { chave: 'realizado_faturamento', label: 'Realizado / Faturamento Líquido (R$)' },
    { chave: 'meta_tickets', label: 'Meta de Tickets (qtd)' },
    { chave: 'realizado_tickets', label: 'Realizado Tickets (qtd)' },
    { chave: 'meta_tm', label: 'Meta Ticket Médio (TM) (R$)' },
    { chave: 'realizado_tm', label: 'Realizado Ticket Médio (TM) (R$)' },
    { chave: 'realizado_desconto_valor', label: 'Realizado Desconto Valor (R$)' },
    { chave: 'realizado_desconto_percentual', label: 'Realizado % Desconto' },
    { chave: 'meta_volume', label: 'Meta Volume de Peças' },
    { chave: 'realizado_volume', label: 'Realizado Volume de Peças' },
    { chave: 'meta_pm', label: 'Meta Preço Médio (PM) (R$)' },
    { chave: 'realizado_pm', label: 'Realizado Preço Médio (PM) (R$)' },
    { chave: 'meta_pa', label: 'Meta P/A (Peças por Atendimento)' },
    { chave: 'realizado_pa', label: 'Realizado P/A (Peças por Atendimento)' },
  ]

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setLoading(true)
      setNomeArquivo(file.name)
      const buffer = await file.arrayBuffer()
      const abasLidas = lerWorkbookMetas(buffer)

      if (abasLidas.length === 0) {
        toast({
          title: 'Planilha vazia',
          description: 'Não foi possível encontrar dados ou abas válidas no arquivo.',
          variant: 'destructive',
        })
        return
      }

      setAbas(abasLidas)

      // Seleciona a primeira aba ou tenta encontrar aba pelo nome da loja
      let abaInicial = abasLidas[0].nome
      const codLojaLimpo = (loja.codigo || '').replace(/\D/g, '')
      const matchLoja = abasLidas.find((a) => {
        const n = a.nome.toLowerCase()
        return (
          n.includes(loja.codigo.toLowerCase()) ||
          n.includes(`l${codLojaLimpo}`) ||
          n.includes(loja.nome.toLowerCase())
        )
      })

      if (matchLoja) {
        abaInicial = matchLoja.nome
      }

      setAbaSelecionada(abaInicial)
      aplicarAba(abaInicial, abasLidas)
      setEtapa('mapeamento')
    } catch (err: any) {
      toast({
        title: 'Erro ao ler arquivo',
        description: err.message || 'Falha ao processar arquivo Excel/CSV',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const aplicarAba = (nomeAba: string, listaAbas: AbaPlanilhaMeta[]) => {
    const aba = listaAbas.find((a) => a.nome === nomeAba)
    if (!aba) return

    const auto = autoMapearColunas(aba.colunas, modelo?.codigo || 'cacau_pingo')
    setMapeamento(auto)
  }

  const handleMudarAba = (novaAba: string) => {
    setAbaSelecionada(novaAba)
    aplicarAba(novaAba, abas)
  }

  const handleAtualizarMapeamento = (campoChave: string, colunaPlanilha: string) => {
    setMapeamento((prev) => {
      const copy = { ...prev }
      if (!colunaPlanilha || colunaPlanilha === '__IGNORAR__') {
        delete copy[campoChave]
      } else {
        copy[campoChave] = colunaPlanilha
      }
      return copy
    })
  }

  const handleAvancarParaPreview = () => {
    const aba = abas.find((a) => a.nome === abaSelecionada)
    if (!aba) return

    const linhas = processarLinhasMapeadas(aba.linhasBrutas, mapeamento, anoReferencia)
    setLinhasProcessadas(linhas)
    setEtapa('preview')
  }

  const handleConfirmarImportacao = async () => {
    const validas = linhasProcessadas.filter((l) => l.statusValido)
    if (validas.length === 0) {
      toast({
        title: 'Nenhuma linha válida',
        description: 'Corrija o mapeamento para importar pelo menos um mês válido.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)
      let importadas = 0

      for (const linha of validas) {
        await salvarMetaMensal(
          {
            loja_id: loja.id,
            ano: linha.ano,
            mes: linha.mes,
            meta_1: linha.meta_1,
            meta_2: linha.meta_2,
            meta_3: linha.meta_3,
            meta_mec: linha.meta_mec,
            meta_cacau: linha.meta_cacau,
            meta_tickets: linha.meta_tickets,
            meta_tm: linha.meta_tm,
            meta_volume: linha.meta_volume,
            meta_pm: linha.meta_pm,
            meta_pa: linha.meta_pa,
            realizado_faturamento: linha.realizado_faturamento,
            realizado_tickets: linha.realizado_tickets,
            realizado_tm: linha.realizado_tm,
            realizado_desconto_valor: linha.realizado_desconto_valor,
            realizado_desconto_percentual: linha.realizado_desconto_percentual,
            realizado_volume: linha.realizado_volume,
            realizado_pm: linha.realizado_pm,
            realizado_pa: linha.realizado_pa,
            origem_dados: `importacao_${nomeArquivo}`,
          },
          user?.id,
        )
        importadas++
      }

      toast({
        title: 'Importação concluída com sucesso!',
        description: `${importadas} mês(es) importados para a loja ${loja.codigo} - ${loja.nome}.`,
      })

      onSucesso()
      onOpenChange(false)
      // Reset
      setEtapa('upload')
      setAbas([])
      setLinhasProcessadas([])
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar importação',
        description: err.message || 'Falha ao gravar registros no banco de dados',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const colunasDaAbaAtual = abas.find((a) => a.nome === abaSelecionada)?.colunas || []

  const formatBRL = (v?: number) => {
    if (!v) return '-'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            Importar Histórico e Metas da Loja
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} • {loja.nome} — Modelo:{' '}
            <span className="font-semibold text-slate-800">{modelo?.nome || 'Padrão'}</span>.
            Carregue planilhas do Excel (.xlsx, .xls, .csv) com histórico do ano anterior ou
            planejamento.
          </DialogDescription>
        </DialogHeader>

        {/* Stepper simples em texto */}
        <div className="flex items-center gap-4 text-xs font-medium py-2 border-b border-slate-100 text-slate-500">
          <span className={etapa === 'upload' ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
            1. Arquivo
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span
            className={etapa === 'mapeamento' ? 'text-emerald-700 font-bold' : 'text-slate-600'}
          >
            2. Mapeamento de Colunas
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span className={etapa === 'preview' ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
            3. Pré-visualização & Gravação
          </span>
        </div>

        {/* Conteúdo Dinâmico */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {/* ETAPA 1: UPLOAD */}
          {etapa === 'upload' && (
            <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl p-10 hover:border-slate-300 transition-colors">
              <Upload className="w-10 h-10 text-slate-400 mb-3" />
              <p className="text-sm font-semibold text-slate-700">
                Selecione a planilha de Metas (Excel ou CSV)
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md text-center">
                Você pode usar o arquivo modelo do Grupo MeC (com abas de lojas L1 a L12 e histórico
                mensal).
              </p>

              <label className="mt-5 cursor-pointer">
                <Input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  disabled={loading}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs pointer-events-none"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                      Lendo planilha...
                    </>
                  ) : (
                    'Escolher Arquivo do Computador'
                  )}
                </Button>
              </label>
            </div>
          )}

          {/* ETAPA 2: MAPEAMENTO */}
          {etapa === 'mapeamento' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div className="text-xs">
                  <span className="text-slate-500">Arquivo:</span>{' '}
                  <strong className="text-slate-800">{nomeArquivo}</strong>
                </div>

                <div className="flex items-center gap-4">
                  {abas.length > 1 && (
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-slate-600">Aba / Planilha:</Label>
                      <Select value={abaSelecionada} onValueChange={handleMudarAba}>
                        <SelectTrigger className="w-48 text-xs h-8 bg-white">
                          <SelectValue placeholder="Selecione a aba" />
                        </SelectTrigger>
                        <SelectContent>
                          {abas.map((a) => (
                            <SelectItem key={a.nome} value={a.nome}>
                              {a.nome} ({a.linhasBrutas.length} linhas)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-slate-600">Ano Padrão:</Label>
                    <Input
                      type="number"
                      value={anoReferencia}
                      onChange={(e) => setAnoReferencia(parseInt(e.target.value, 10) || anoPadrao)}
                      className="w-24 text-xs h-8 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 w-1/2">Campo do Sistema</th>
                      <th className="p-2.5 w-1/2">Coluna Correspondente na Planilha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {camposSistemaDisponiveis.map((campo) => {
                      const valorMapeado = mapeamento[campo.chave] || '__IGNORAR__'

                      return (
                        <tr key={campo.chave} className="hover:bg-slate-50/70">
                          <td className="p-2.5 font-medium text-slate-800">
                            {campo.label}
                            {campo.chave === 'competencia' && (
                              <span className="text-rose-600 ml-1 font-bold">*</span>
                            )}
                          </td>
                          <td className="p-2">
                            <Select
                              value={valorMapeado}
                              onValueChange={(val) => handleAtualizarMapeamento(campo.chave, val)}
                            >
                              <SelectTrigger className="text-xs h-8 bg-white border-slate-200">
                                <SelectValue placeholder="-- Não importar este campo --" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__IGNORAR__">
                                  -- Não importar este campo --
                                </SelectItem>
                                {colunasDaAbaAtual.map((col) => (
                                  <SelectItem key={col} value={col}>
                                    {col}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ETAPA 3: PREVIEW */}
          {etapa === 'preview' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div>
                  Total detectado: <strong>{linhasProcessadas.length}</strong> meses | Válidos para
                  gravação:{' '}
                  <strong className="text-emerald-700">
                    {linhasProcessadas.filter((l) => l.statusValido).length}
                  </strong>{' '}
                  | Inconsistentes:{' '}
                  <strong className="text-amber-700">
                    {linhasProcessadas.filter((l) => !l.statusValido).length}
                  </strong>
                </div>
                <div className="text-slate-500">
                  Ano base: <strong>{anoReferencia}</strong>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-[380px]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="p-2">Status</th>
                      <th className="p-2">Mês/Ano</th>
                      <th className="p-2 text-right">Meta 1</th>
                      <th className="p-2 text-right">Meta 2</th>
                      <th className="p-2 text-right">Meta 3</th>
                      <th className="p-2 text-right">Realizado Fat.</th>
                      <th className="p-2 text-right">Tickets</th>
                      <th className="p-2 text-right">TM</th>
                      {modelo?.codigo === 'under_down' && (
                        <>
                          <th className="p-2 text-right">Desconto R$</th>
                          <th className="p-2 text-right">% Desc</th>
                        </>
                      )}
                      {modelo?.codigo === 'havaianas' && (
                        <>
                          <th className="p-2 text-right">Volume</th>
                          <th className="p-2 text-right">PM</th>
                          <th className="p-2 text-right">P/A</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {linhasProcessadas.map((l) => (
                      <tr
                        key={l.idTemp}
                        className={
                          l.statusValido ? 'hover:bg-slate-50/60' : 'bg-rose-50/50 hover:bg-rose-50'
                        }
                      >
                        <td className="p-2">
                          {l.statusValido ? (
                            <span className="flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Ok
                            </span>
                          ) : (
                            <span
                              className="flex items-center gap-1 text-rose-600 font-medium"
                              title={l.erros.join(', ')}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" /> Erro
                            </span>
                          )}
                        </td>
                        <td className="p-2 font-medium text-slate-800">
                          {l.mesNome} / {l.ano}
                        </td>
                        <td className="p-2 text-right text-slate-700">{formatBRL(l.meta_1)}</td>
                        <td className="p-2 text-right text-slate-700">{formatBRL(l.meta_2)}</td>
                        <td className="p-2 text-right text-slate-700">{formatBRL(l.meta_3)}</td>
                        <td className="p-2 text-right font-medium text-slate-900">
                          {formatBRL(l.realizado_faturamento)}
                        </td>
                        <td className="p-2 text-right text-slate-700">
                          {l.realizado_tickets || '-'}
                        </td>
                        <td className="p-2 text-right text-slate-700">
                          {formatBRL(l.realizado_tm)}
                        </td>

                        {modelo?.codigo === 'under_down' && (
                          <>
                            <td className="p-2 text-right text-slate-700">
                              {formatBRL(l.realizado_desconto_valor)}
                            </td>
                            <td className="p-2 text-right text-slate-700">
                              {l.realizado_desconto_percentual
                                ? `${l.realizado_desconto_percentual}%`
                                : '-'}
                            </td>
                          </>
                        )}

                        {modelo?.codigo === 'havaianas' && (
                          <>
                            <td className="p-2 text-right text-slate-700">
                              {l.realizado_volume || '-'}
                            </td>
                            <td className="p-2 text-right text-slate-700">
                              {formatBRL(l.realizado_pm)}
                            </td>
                            <td className="p-2 text-right text-slate-700">
                              {l.realizado_pa ? l.realizado_pa.toFixed(2) : '-'}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé com Ações */}
        <DialogFooter className="border-t border-slate-100 pt-3 flex items-center justify-between">
          <div>
            {etapa === 'mapeamento' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEtapa('upload')}
                className="text-xs"
              >
                Voltar
              </Button>
            )}
            {etapa === 'preview' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEtapa('mapeamento')}
                className="text-xs"
              >
                Ajustar Mapeamento
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Cancelar
            </Button>

            {etapa === 'mapeamento' && (
              <Button
                size="sm"
                onClick={handleAvancarParaPreview}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                Pré-visualizar Linhas
              </Button>
            )}

            {etapa === 'preview' && (
              <Button
                size="sm"
                onClick={handleConfirmarImportacao}
                disabled={salvando || linhasProcessadas.filter((l) => l.statusValido).length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                {salvando ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                    Gravando no Banco...
                  </>
                ) : (
                  `Gravar no Banco (${linhasProcessadas.filter((l) => l.statusValido).length} meses)`
                )}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
