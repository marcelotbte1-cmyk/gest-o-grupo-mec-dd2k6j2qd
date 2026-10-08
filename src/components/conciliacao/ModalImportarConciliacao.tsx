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
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Landmark,
  CreditCard,
  UtensilsCrossed,
} from 'lucide-react'
import {
  parseCieloWorkbook,
  parsePixCielo,
  parseRedeWorkbook,
  parseAleloWorkbook,
  parseIfoodConciliacaoWorkbook,
  salvarConciliacaoOperadoraLote,
  ResultadoParseConciliacaoOperadora,
  FonteConciliacaoOperadora,
} from '@/services/conciliacaoOperadorasParser'
import { COLUNAS_MATRIZ, ColunaMatrizKey } from '@/services/conciliacaoMatrizService'

export interface ModalImportarConciliacaoProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  lojas: Array<{ id: string; codigo: string; nome: string; empresa_id?: string }>
  lojaPadraoId?: string
  usuarioId?: string
  onImportadoSucesso?: () => void
}

type FonteOperadora = FonteConciliacaoOperadora

export const ModalImportarConciliacao: React.FC<ModalImportarConciliacaoProps> = ({
  aberto,
  onOpenChange,
  lojas,
  lojaPadraoId,
  usuarioId,
  onImportadoSucesso,
}) => {
  const { toast } = useToast()

  const [fonteAtiva, setFonteAtiva] = useState<FonteOperadora>('cielo')
  // Garante que o lojaSelecionadaId seja sempre o ID real da coleção 'lojas'
  const resolverLojaIdValido = (idOuCodigo?: string): string => {
    if (!idOuCodigo || idOuCodigo === 'todas') {
      return lojas[0]?.id || ''
    }
    const achada = lojas.find((l) => l.id === idOuCodigo || l.codigo === idOuCodigo)
    return achada ? achada.id : lojas[0]?.id || ''
  }

  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(() => {
    return resolverLojaIdValido(lojaPadraoId)
  })

  // Se lojaPadraoId mudar de fora ou lojas forem carregadas
  React.useEffect(() => {
    if (lojas.length > 0) {
      if (lojaPadraoId && lojaPadraoId !== 'todas') {
        const idValido = resolverLojaIdValido(lojaPadraoId)
        if (idValido) setLojaSelecionadaId(idValido)
      } else if (
        !lojaSelecionadaId ||
        lojaSelecionadaId === 'todas' ||
        !lojas.some((l) => l.id === lojaSelecionadaId)
      ) {
        setLojaSelecionadaId(lojas[0].id)
      }
    }
  }, [lojaPadraoId, lojas])

  // Arquivo lido e resultado
  const [arquivoNome, setArquivoNome] = useState<string>('')
  const [resultadoParse, setResultadoParse] = useState<ResultadoParseConciliacaoOperadora | null>(
    null,
  )
  const [lendoArquivo, setLendoArquivo] = useState(false)
  const [gravandoLote, setGravandoLote] = useState(false)

  // Reseta estado quando fecha modal
  const handleFechar = () => {
    if (gravandoLote) return
    setArquivoNome('')
    setResultadoParse(null)
    setLendoArquivo(false)
    onOpenChange(false)
  }

  // Mudança de aba de fonte
  const handleTrocarFonte = (novaFonte: FonteOperadora) => {
    if (novaFonte === fonteAtiva) return
    setFonteAtiva(novaFonte)
    setArquivoNome('')
    setResultadoParse(null)
  }

  // Upload e Parse do XLSX
  const handleUploadArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setArquivoNome(file.name)
    setLendoArquivo(true)
    setResultadoParse(null)

    try {
      const buffer = await file.arrayBuffer()
      let parsed: ResultadoParseConciliacaoOperadora

      if (fonteAtiva === 'pix_rede') {
        parsed = parseRedeWorkbook(buffer)
      } else if (fonteAtiva === 'pix_cielo') {
        parsed = parsePixCielo(buffer)
      } else if (fonteAtiva === 'cielo') {
        parsed = parseCieloWorkbook(buffer)
      } else if (fonteAtiva === 'alelo') {
        parsed = parseAleloWorkbook(buffer)
      } else if (fonteAtiva === 'ifood') {
        parsed = parseIfoodConciliacaoWorkbook(buffer)
      } else {
        parsed = parseCieloWorkbook(buffer)
      }

      if (parsed.dias.length === 0) {
        toast({
          title: 'Nenhum lançamento identificado',
          description: 'A planilha foi lida, mas não continha transações válidas de vendas.',
          variant: 'destructive',
        })
        setResultadoParse(null)
      } else {
        setResultadoParse(parsed)
        toast({
          title: 'Planilha processada com sucesso!',
          description: `${parsed.dias.length} dias identificados no período ${parsed.periodo.dataInicio} a ${parsed.periodo.dataFim}. Total Bruto: R$ ${parsed.totais.totalBruto.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
        })
      }
    } catch (err: any) {
      console.error('Erro ao ler planilha de conciliação:', err)
      toast({
        title: 'Erro ao processar planilha',
        description: err.message || 'Verifique se o arquivo corresponde ao formato da operadora.',
        variant: 'destructive',
      })
      setResultadoParse(null)
    } finally {
      setLendoArquivo(false)
      // Limpa input
      e.target.value = ''
    }
  }

  // Gravação na linha CONCILIAÇÃO com deduplicação
  const handleConfirmarGravacao = async () => {
    if (!resultadoParse || !lojaSelecionadaId) {
      toast({
        title: 'Selecione uma loja',
        description: 'É necessário selecionar a loja de destino para vincular os lançamentos.',
        variant: 'destructive',
      })
      return
    }

    try {
      setGravandoLote(true)
      const res = await salvarConciliacaoOperadoraLote(lojaSelecionadaId, resultadoParse, usuarioId)

      if (res.erros && res.erros.length > 0 && res.diasAtualizados === 0) {
        toast({
          title: 'Erro ao gravar conciliação',
          description: `Falha ao gravar os lançamentos: ${res.erros[0]}`,
          variant: 'destructive',
        })
        return
      }

      toast({
        title: 'Conciliação gravada com sucesso!',
        description: `${res.diasAtualizados} dia(s) gravado(s) na linha CONCILIAÇÃO.${
          res.erros.length > 0 ? ` (${res.erros.length} erros parciais)` : ''
        }`,
      })

      handleFechar()
      if (onImportadoSucesso) {
        await onImportadoSucesso()
      }
    } catch (err: any) {
      console.error('Erro ao gravar conciliação:', err)
      toast({
        title: 'Erro ao salvar conciliação',
        description: err.message || 'Falha ao persistir no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setGravandoLote(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(val || 0)
  }

  const labelColuna = (key: ColunaMatrizKey) => {
    const col = COLUNAS_MATRIZ.find((c) => c.key === key)
    return col?.label || key
  }

  return (
    <Dialog open={aberto} onOpenChange={handleFechar}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-600" />
            Importar Conciliação (Operadoras)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Importação automatizada de relatórios das operadoras para preenchimento da linha{' '}
            <strong>CONCILIAÇÃO</strong> na matriz de auditoria. Utiliza o{' '}
            <strong>valor bruto</strong> das vendas; taxas gravadas à parte para auditoria.
          </DialogDescription>
        </DialogHeader>

        {/* 1. Seleção das 5 Fontes de Operadoras (Abas Lineares Sem Badges) */}
        <div className="flex border-b border-slate-200 gap-1 pt-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTrocarFonte('pix_rede')}
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
              fonteAtiva === 'pix_rede'
                ? 'border-orange-600 text-orange-700 bg-orange-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-4 h-4 text-orange-600" />
            PIX Rede (→ PIX POS)
          </button>

          <button
            type="button"
            onClick={() => handleTrocarFonte('pix_cielo')}
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
              fonteAtiva === 'pix_cielo'
                ? 'border-cyan-600 text-cyan-700 bg-cyan-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-4 h-4 text-cyan-600" />
            PIX TEF (SiTef / Cielo)
          </button>

          <button
            type="button"
            onClick={() => handleTrocarFonte('cielo')}
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
              fonteAtiva === 'cielo'
                ? 'border-blue-600 text-blue-700 bg-blue-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-4 h-4 text-blue-600" />
            Cartão Cielo (→ Cartões TEF)
          </button>

          <button
            type="button"
            onClick={() => handleTrocarFonte('alelo')}
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
              fonteAtiva === 'alelo'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-4 h-4 text-emerald-600" />
            Alelo (→ Alimentação TEF)
          </button>

          <button
            type="button"
            onClick={() => handleTrocarFonte('ifood')}
            className={`px-3 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors ${
              fonteAtiva === 'ifood'
                ? 'border-red-600 text-red-700 bg-red-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <UtensilsCrossed className="w-4 h-4 text-red-600" />
            iFood (→ iFood)
          </button>
        </div>

        {/* 2. Configurações de Loja e Explicação Linear */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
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
            {fonteAtiva === 'pix_rede' && (
              <div>
                <strong>Fonte PIX Rede:</strong> Extrato para Simples Conferência (aba vendas).
                Ignora metadados do cabeçalho, considera transações com status "pago" e grava na
                coluna <strong>PIX POS</strong> da linha CONCILIAÇÃO. Taxas alimentam o cabeçalho de
                taxas.
              </div>
            )}
            {fonteAtiva === 'pix_cielo' && (
              <div>
                <strong>Fonte PIX TEF:</strong> Relatório Transacional SiTef ("RELATÓRIO DE
                TRANSAÇÕES", CSV com ponto-e-vírgula) ou Cielo Portal. Pula metadados, aceita
                transações efetuadas por dia e grava na coluna <strong>PIX TEF</strong> da linha
                CONCILIAÇÃO.
              </div>
            )}
            {fonteAtiva === 'cielo' && (
              <div>
                <strong>Fonte Cartão Cielo:</strong> Agrupa por dia e parcelas → Débito TEF, Créd
                TEF 1x (parcelas=1), Créd TEF Parc (parcelas&gt;1). Grava na coluna{' '}
                <strong>CARTÕES TEF</strong>.
              </div>
            )}
            {fonteAtiva === 'alelo' && (
              <div>
                <strong>Fonte Alelo:</strong> Soma o Valor Bruto de todos os vouchers por dia →
                Coluna <strong>Alimentação TEF</strong>.
              </div>
            )}
            {fonteAtiva === 'ifood' && (
              <div>
                <strong>Fonte iFood:</strong> Soma o Valor Pago pelo Cliente / Total faturado por
                dia → Coluna <strong>iFood</strong>.
              </div>
            )}
          </div>
        </div>

        {/* 3. Área de Upload de Arquivo */}
        <div className="border-2 border-dashed border-slate-300 rounded-lg p-5 text-center bg-slate-50 hover:bg-slate-100/60 transition-colors">
          <Upload className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
          <p className="font-semibold text-slate-800">
            Selecione o arquivo de{' '}
            {fonteAtiva === 'pix_rede'
              ? 'PIX Rede (.xlsx)'
              : fonteAtiva === 'pix_cielo'
                ? 'PIX TEF — SiTef ou Cielo (.csv ou .xlsx)'
                : fonteAtiva === 'cielo'
                  ? 'Cartão Cielo (.xlsx)'
                  : fonteAtiva === 'alelo'
                    ? 'Alelo (.xlsx)'
                    : 'iFood (.xlsx)'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {fonteAtiva === 'pix_rede' &&
              'Extrato para Simples Conferência Rede — aba vendas (.xlsx)'}
            {fonteAtiva === 'pix_cielo' &&
              'Relatório SiTef ("RELATÓRIO DE TRANSAÇÕES") ou Cielo (.csv ou .xlsx)'}
            {fonteAtiva === 'cielo' && 'Relatório Vendas Cielo Histórico Detalhe (.xlsx)'}
            {fonteAtiva === 'alelo' &&
              'Relatório Vendas Parceiros Histórico Detalhe (.xlsx) — extrato Alelo'}
            {fonteAtiva === 'ifood' && 'Relatório de Pedidos do Portal do Parceiro iFood (.xlsx)'}
          </p>

          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            disabled={lendoArquivo || gravandoLote}
            onChange={handleUploadArquivo}
            className="mt-3 text-xs block mx-auto text-slate-600 file:mr-2 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200 cursor-pointer"
          />

          {lendoArquivo && (
            <div className="text-amber-700 font-medium mt-2 flex items-center justify-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Lendo e analisando transações do arquivo...
            </div>
          )}

          {arquivoNome && !lendoArquivo && (
            <div className="text-[11px] text-slate-500 mt-1">
              Arquivo: <strong>{arquivoNome}</strong>
            </div>
          )}
        </div>

        {/* 4. Pré-visualização Dia a Dia Antes de Gravar */}
        {resultadoParse && (
          <div className="space-y-3 border border-slate-200 rounded-lg p-3 bg-white">
            {/* Cabeçalho de Totais e Período */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div className="space-y-0.5">
                <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Pré-visualização da Conciliação ({resultadoParse.periodo.diasTotal} dias
                  encontrados)
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Período: <strong>{resultadoParse.periodo.dataInicio}</strong> até{' '}
                  <strong>{resultadoParse.periodo.dataFim}</strong> • Total de transações:{' '}
                  <strong>{resultadoParse.totais.totalTransacoes}</strong>
                </span>
                {resultadoParse.lojaIdentificada?.cnpj && (
                  <span className="text-[10px] text-slate-400 block">
                    CNPJ / Estabelecimento no arquivo: {resultadoParse.lojaIdentificada.cnpj}{' '}
                    {resultadoParse.lojaIdentificada.estabelecimento
                      ? `(${resultadoParse.lojaIdentificada.estabelecimento})`
                      : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase block">Total Bruto</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatBRL(resultadoParse.totais.totalBruto)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase block">
                    Taxas Gravadas à Parte
                  </span>
                  <span className="font-mono text-amber-700 text-xs">
                    {formatBRL(resultadoParse.totais.totalTaxas)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase block">
                    Líquido Estimado
                  </span>
                  <span className="font-mono text-slate-600 text-xs">
                    {formatBRL(resultadoParse.totais.totalLiquido)}
                  </span>
                </div>
              </div>
            </div>

            {/* Diagnóstico de Linhas Lidas e Descartadas (Texto Linear Sem Badges) */}
            {resultadoParse.estatisticas && (
              <div className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700 space-y-1">
                <div>
                  <strong>Diagnóstico da Planilha:</strong>{' '}
                  {resultadoParse.estatisticas.totalLinhasArquivo} linhas no arquivo, cabeçalho
                  detectado na linha {resultadoParse.estatisticas.linhaCabecalhoIndex + 1}. Linhas
                  analisadas: {resultadoParse.estatisticas.linhasLidas} • Linhas válidas
                  processadas: {resultadoParse.estatisticas.linhasValidas} • Linhas descartadas:{' '}
                  {resultadoParse.estatisticas.linhasDescartadas}.
                </div>
                {resultadoParse.estatisticas.linhasDescartadas > 0 &&
                  Object.keys(resultadoParse.estatisticas.motivosDescarte).length > 0 && (
                    <div className="text-[10px] text-slate-500">
                      Motivos de descarte:{' '}
                      {Object.entries(resultadoParse.estatisticas.motivosDescarte)
                        .map(([motivo, qtd]) => `${motivo} (${qtd})`)
                        .join(' • ')}
                    </div>
                  )}
              </div>
            )}

            {/* Aviso de Deduplicação Determinística */}
            <div className="p-2 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-900 flex items-center justify-between">
              <span>
                <strong>Regra de Deduplicação:</strong> Ao confirmar, os valores desta fonte
                substituirão exatamente as células correspondentes na linha{' '}
                <strong>CONCILIAÇÃO</strong> dos dias listados. As demais fontes e digitações
                manuais (ex.: Dinheiro, E-commerce, Mazza) são preservadas integralmente.
              </span>
            </div>

            {/* Tabela de Dias do Preview */}
            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded text-[11px]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700 sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-1.5 font-bold">Data</th>
                    <th className="p-1.5 font-bold text-center">Transações</th>
                    <th className="p-1.5 font-bold text-right">Valor Bruto</th>
                    <th className="p-1.5 font-bold text-right">Taxas (Operadora)</th>
                    <th className="p-1.5 font-bold text-right">Líquido</th>
                    <th className="p-1.5 font-bold">Colunas Afetadas na Matriz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {resultadoParse.dias.map((d) => {
                    const colunasAfetadas = Object.entries(d.valores)
                      .filter(([_, v]) => (v || 0) > 0)
                      .map(([k, v]) => `${labelColuna(k as ColunaMatrizKey)}: ${formatBRL(v || 0)}`)
                      .join(' | ')

                    return (
                      <tr key={d.dataIso} className="hover:bg-slate-50">
                        <td className="p-1.5 font-bold text-slate-900">{d.dataIso}</td>
                        <td className="p-1.5 text-center text-slate-600">
                          {d.quantidadeTransacoes}
                        </td>
                        <td className="p-1.5 text-right font-bold text-slate-900">
                          {formatBRL(d.totalBrutoDia)}
                        </td>
                        <td className="p-1.5 text-right text-amber-700">
                          {formatBRL(d.taxas.totalTaxas)}
                        </td>
                        <td className="p-1.5 text-right text-slate-600">
                          {formatBRL(d.totalLiquidoDia)}
                        </td>
                        <td className="p-1.5 text-[10px] text-slate-600 font-sans truncate max-w-xs">
                          {colunasAfetadas || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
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
                Gravando na Linha CONCILIAÇÃO...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                Confirmar e Gravar na Linha CONCILIAÇÃO
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarConciliacao
