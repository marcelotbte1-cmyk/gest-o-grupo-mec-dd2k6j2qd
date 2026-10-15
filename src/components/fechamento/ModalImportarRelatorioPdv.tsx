import React, { useState, useRef, useEffect } from 'react'
import {
  UploadCloud,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Info,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  parseRelatorioPdvXlsx,
  ResultadoImportacaoPDV,
} from '@/services/importacaoPdvRelatorioService'
import { listarFormasPagamentoAdicionais } from '@/services/lojaFormasPagamentoAdicionaisService'
import type { FormaPagamentoAdicional } from '@/types'
import {
  identificarLojaArquivo,
  ResultadoIdentificacaoLoja,
} from '@/services/lojaIdentificacaoService'
import { LinhaRecebimentoForm } from '@/types/fechamentoRecebimentos'
import type { Loja, PDV } from '@/types'
import {
  calcularPlanejamentoRateioFundo,
  aplicarAtualizacaoFundoPdvs,
  type PlanejamentoRateioFundo,
} from '@/services/fundoCaixaPdvService'

export interface ModalImportarRelatorioPdvProps {
  open: boolean
  onClose: () => void
  lojaAtual: Loja | null
  dataFechamentoAtual: string // YYYY-MM-DD
  fundoFixoLoja: number
  linhasAtuais: LinhaRecebimentoForm[]
  pdvsLoja?: PDV[]
  onPdvsAtualizados?: () => Promise<void> | void
  onConfirmarImportacao: (novasLinhas: LinhaRecebimentoForm[], dataSugerida?: string) => void
}

export const ModalImportarRelatorioPdv: React.FC<ModalImportarRelatorioPdvProps> = ({
  open,
  onClose,
  lojaAtual,
  dataFechamentoAtual,
  fundoFixoLoja,
  linhasAtuais,
  pdvsLoja = [],
  onPdvsAtualizados,
  onConfirmarImportacao,
}) => {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [arquivoNome, setArquivoNome] = useState<string>('')
  const [analisando, setAnalisando] = useState<boolean>(false)
  const [resultadoParse, setResultadoParse] = useState<ResultadoImportacaoPDV | null>(null)

  // Cache de todas as lojas conhecidas do sistema
  const [todasLojas, setTodasLojas] = useState<Loja[]>([])
  // Formas adicionais cadastradas para a loja ativa
  const [formasAdicionaisLoja, setFormasAdicionaisLoja] = useState<FormaPagamentoAdicional[]>([])

  // PDVs da loja ativa em cache
  const [pdvsAtuais, setPdvsAtuais] = useState<PDV[]>(pdvsLoja)

  // Planejamento de atualização do fundo fixo
  const [planejamentoFundo, setPlanejamentoFundo] = useState<PlanejamentoRateioFundo | null>(null)
  const [atualizandoFundo, setAtualizandoFundo] = useState<boolean>(false)

  // Resultado da identificação da loja por apelido/código/nome
  const [resultadoIdentificacao, setResultadoIdentificacao] =
    useState<ResultadoIdentificacaoLoja | null>(null)
  // Alerta de bloqueio por loja divergente
  const [lojaDivergenteErro, setLojaDivergenteErro] = useState<string | null>(null)
  // Alerta com confirmação de loja (ambiguidade ou não identificada)
  const [lojaConfirmacaoAviso, setLojaConfirmacaoAviso] = useState<string | null>(null)
  const [usuarioConfirmouLoja, setUsuarioConfirmouLoja] = useState<boolean>(false)

  // Alerta não-bloqueante por data divergente
  const [dataDivergenteAviso, setDataDivergenteAviso] = useState<string | null>(null)

  // Controle de confirmação de sobreescrita de valores já digitados no formulário
  const [exibirConfirmacaoSobrescrita, setExibirConfirmacaoSobrescrita] = useState<boolean>(false)

  // Sincroniza pdvsLoja recebidos via prop
  useEffect(() => {
    if (pdvsLoja && pdvsLoja.length > 0) {
      setPdvsAtuais(pdvsLoja)
    } else if (pdvsLoja && pdvsLoja.length === 0) {
      setPdvsAtuais([])
    }
  }, [pdvsLoja])

  // Carrega lista de lojas para validação com apelidos e PDVs se necessário
  useEffect(() => {
    if (!open) return
    let ativo = true
    const carregarDados = async () => {
      try {
        const promessas: [Promise<Loja[]>, Promise<FormaPagamentoAdicional[]>, Promise<PDV[]>] = [
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          lojaAtual?.id ? listarFormasPagamentoAdicionais(lojaAtual.id) : Promise.resolve([]),
          lojaAtual?.id && pdvsLoja.length === 0
            ? pb.collection('pdvs').getFullList<PDV>({
                filter: `loja_id = '${lojaAtual.id}' && ativo = true`,
                sort: 'codigo',
              })
            : Promise.resolve(pdvsLoja),
        ]
        const [registrosLojas, formas, pdvsBuscados] = await Promise.all(promessas)
        if (ativo) {
          setTodasLojas(registrosLojas)
          setFormasAdicionaisLoja(formas)
          if (pdvsBuscados.length > 0) {
            setPdvsAtuais(pdvsBuscados)
          }
        }
      } catch (e) {
        console.error('Erro ao carregar lojas, formas adicionais ou PDVs:', e)
      }
    }
    carregarDados()
    return () => {
      ativo = false
    }
  }, [open, lojaAtual?.id, pdvsLoja])

  // Verifica se o formulário atual já possui valores digitados
  const formularioPossuiValores = React.useMemo(() => {
    return linhasAtuais.some((l) => (l.valor || 0) > 0 || (l.real || 0) > 0 || (l.sangria || 0) > 0)
  }, [linhasAtuais])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const handleReset = () => {
    setArquivoNome('')
    setAnalisando(false)
    setResultadoParse(null)
    setPlanejamentoFundo(null)
    setResultadoIdentificacao(null)
    setLojaDivergenteErro(null)
    setLojaConfirmacaoAviso(null)
    setUsuarioConfirmouLoja(false)
    setDataDivergenteAviso(null)
    setExibirConfirmacaoSobrescrita(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleModalClose = () => {
    handleReset()
    onClose()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setArquivoNome(file.name)
    setAnalisando(true)
    setResultadoParse(null)
    setPlanejamentoFundo(null)
    setResultadoIdentificacao(null)
    setLojaDivergenteErro(null)
    setLojaConfirmacaoAviso(null)
    setUsuarioConfirmouLoja(false)
    setDataDivergenteAviso(null)
    setExibirConfirmacaoSobrescrita(false)

    try {
      const buffer = await file.arrayBuffer()
      // Se lojaAtual já possui formas adicionais carregadas, passa para o parse.
      // Se ainda não carregou, tenta buscar sob demanda.
      let formasParaParse = formasAdicionaisLoja
      if (formasParaParse.length === 0 && lojaAtual?.id) {
        try {
          formasParaParse = await listarFormasPagamentoAdicionais(lojaAtual.id)
          setFormasAdicionaisLoja(formasParaParse)
        } catch {
          /* intentionally ignored */
        }
      }

      // Garante lista fresca de PDVs da loja
      let pdvsReferencia = pdvsAtuais
      if (lojaAtual?.id && pdvsReferencia.length === 0) {
        try {
          pdvsReferencia = await pb.collection('pdvs').getFullList<PDV>({
            filter: `loja_id = '${lojaAtual.id}' && ativo = true`,
            sort: 'codigo',
          })
          setPdvsAtuais(pdvsReferencia)
        } catch {
          /* intentionally ignored */
        }
      }

      const parse = parseRelatorioPdvXlsx(buffer, fundoFixoLoja, formasParaParse)

      // Identificação da loja usando Apelidos (aliases), Código e Nome
      if (parse.lojaArquivo && lojaAtual) {
        // Usa lista de todas as lojas conhecidas (com fallback incluindo lojaAtual)
        const listaReferencia = todasLojas.length > 0 ? todasLojas : [lojaAtual]
        const idResult = identificarLojaArquivo(parse.lojaArquivo, lojaAtual, listaReferencia)
        setResultadoIdentificacao(idResult)

        if (idResult.bloquearImportacao) {
          // Arquivo pertence a outra loja conhecida -> Bloqueio estrito
          setLojaDivergenteErro(
            idResult.mensagem ||
              `O arquivo pertence à ${parse.lojaArquivo}, mas o fechamento atual é da ${lojaAtual.codigo} (${lojaAtual.nome}). Por segurança, a importação foi bloqueada.`,
          )
          setResultadoParse(parse)
          setAnalisando(false)
          return
        } else if (idResult.precisaConfirmacao) {
          // Múltipla correspondência ou não identificada -> Pede confirmação do usuário
          setLojaConfirmacaoAviso(
            idResult.mensagem ||
              `O rótulo do arquivo ("${parse.lojaArquivo}") não foi identificado com precisão. Confirme se deseja prosseguir para a ${lojaAtual.codigo} (${lojaAtual.nome}).`,
          )
        }
      }
      // Regra (2) DATA SEMPRE DO RELATÓRIO: quando o relatório importado traz data (ex. 12/10/2026)
      // divergente da data selecionada na tela (13/10/2026), a data do fechamento deve ser preenchida
      // EXATAMENTE com a data do relatório (equivalente ao dia do fechamento do arquivo), sem ambiguidade —
      // o fechamento fica na data do relatório, com aviso claro informando o ajuste.
      if (parse.dataRelatorioSugerida) {
        const dtRelatorioFormatada = parse.dataRelatorioSugerida.split('-').reverse().join('/')
        if (dataFechamentoAtual && parse.dataRelatorioSugerida !== dataFechamentoAtual) {
          const dtAtualFormatada = dataFechamentoAtual.split('-').reverse().join('/')
          setDataDivergenteAviso(
            `A data do relatório (${dtRelatorioFormatada}) difere da data selecionada na tela (${dtAtualFormatada}). O fechamento será preenchido exatamente com a data do relatório (${dtRelatorioFormatada}).`,
          )
        }
      } else if (parse.datasEncontradas.length === 0) {
        // Se a data não puder ser lida na planilha, avisar que a data da tela será mantida
        setDataDivergenteAviso(
          'Aviso: Não foi possível identificar a data de abertura/fechamento na aba movimentos do arquivo. A data selecionada na tela será mantida.',
        )
      }

      // Regra (1) e (2): Calcula planejamento de atualização do fundo fixo dos PDVs
      // a partir do Depósito da linha Dinheiro extraído do relatório
      const plan = calcularPlanejamentoRateioFundo(
        parse.fundoRelatorioTotal,
        pdvsReferencia,
        parse.fundosPorPdv,
      )
      setPlanejamentoFundo(plan)

      setResultadoParse(parse)
    } catch (err: any) {
      toast({
        title: 'Erro ao processar relatório do PDV',
        description: err.message || 'Não foi possível ler o arquivo XLSX selecionado.',
        variant: 'destructive',
      })
    } finally {
      setAnalisando(false)
    }
  }

  const handleProsseguir = async () => {
    if (!resultadoParse || !resultadoParse.sucesso) return
    if (lojaDivergenteErro) return

    const dataSugerida = resultadoParse.dataRelatorioSugerida

    // Se houver aviso de confirmação de loja (ambiguidade ou não identificada) e ainda não confirmou:
    if (lojaConfirmacaoAviso && !usuarioConfirmouLoja) {
      setUsuarioConfirmouLoja(true)
      // Se não tiver valores já digitados, prossegue diretamente
      if (!formularioPossuiValores) {
        await aplicarFundoEFinalizar(dataSugerida)
        return
      }
    }

    // Se o formulário já tiver valores digitados, pergunta antes de sobrescrever
    if (formularioPossuiValores && !exibirConfirmacaoSobrescrita) {
      setExibirConfirmacaoSobrescrita(true)
      return
    }

    await aplicarFundoEFinalizar(dataSugerida)
  }

  const aplicarFundoEFinalizar = async (dataSugerida?: string) => {
    if (!resultadoParse) return

    // Regras (1), (2) e (4): Atualiza o cadastro de PDVs caso o fundo do relatório difira do configurado
    if (planejamentoFundo?.necessitaAtualizacao && lojaAtual) {
      try {
        setAtualizandoFundo(true)
        const resGrava = await aplicarAtualizacaoFundoPdvs(
          planejamentoFundo,
          lojaAtual,
          dataSugerida || dataFechamentoAtual,
        )
        if (resGrava.sucesso && resGrava.totalAtualizado > 0) {
          if (onPdvsAtualizados) {
            await onPdvsAtualizados()
          }
          toast({
            title: 'Fundo de caixa do PDV atualizado!',
            description: `Cadastro atualizado: ${formatBRL(planejamentoFundo.valorAnteriorTotal)} → ${formatBRL(planejamentoFundo.valorNovoTotal)}, extraído do relatório (${resGrava.auditoriasCriadas} registro(s) de auditoria).`,
          })
        }
      } catch (err: any) {
        console.error('Erro ao atualizar fundo fixo dos PDVs:', err)
        toast({
          title: 'Aviso na atualização do fundo do PDV',
          description: err.message || 'Não foi possível gravar o novo fundo fixo no cadastro.',
          variant: 'destructive',
        })
      } finally {
        setAtualizandoFundo(false)
      }
    }

    // Aplica importação garantindo data do relatório e depósito fiel à coluna Depósito
    onConfirmarImportacao(resultadoParse.linhas, dataSugerida)
    toast({
      title: 'Relatório do PDV importado com sucesso!',
      description:
        dataSugerida && dataSugerida !== dataFechamentoAtual
          ? `Os campos de Recebimentos foram preenchidos e a data do fechamento foi ajustada para ${dataSugerida.split('-').reverse().join('/')} (data do relatório). Preencha agora Moedas, Quantidade de Tickets e Temperaturas.`
          : 'Os campos de Recebimentos foram preenchidos automaticamente. Preencha agora Moedas, Quantidade de Tickets e Temperaturas.',
    })
    handleModalClose()
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleModalClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <DialogHeader className="border-b border-slate-200 pb-3">
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-600" />
            Importar Relatório do PDV (Master Retail)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Preencha automaticamente os recebimentos a partir do XLSX exportado do PDV (abas
            movimentos, recebimentos e ocorrências).
          </DialogDescription>
        </DialogHeader>

        {/* Upload de Arquivo */}
        {!resultadoParse && (
          <div className="space-y-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-amber-500 rounded-lg p-8 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-amber-50/20"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
              />
              <UploadCloud className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700">
                {analisando
                  ? 'Lendo e analisando abas do arquivo...'
                  : 'Clique para selecionar o XLSX exportado do PDV'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Arquivo com 3 abas: "movimentos", "recebimentos" e "ocorrências"
              </p>
            </div>

            {/* Informações lineares das regras */}
            <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs text-slate-600 space-y-1">
              <span className="font-semibold text-slate-800 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-slate-600" />
                Como a importação preenche o formulário:
              </span>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                <li>
                  Localiza a linha de cabeçalho "Tp. Recebimento | Valor | Depósito | Sangria |
                  Valor Bruto | Taxa | Valor Líquido | Real | Diferença" pelo nome.
                </li>
                <li>
                  Preenche Valor, Depósito (fundo de caixa), Sangria, Real e as sub-linhas por
                  bandeira (Elo, Mastercard, Visa, Maestro...).
                </li>
                <li>
                  Valor Bruto, Valor Líquido e Diferença continuam calculados automaticamente.
                </li>
                <li>A taxa permanece editável (coluna vem vazia no relatório).</li>
                <li>
                  <strong>Único preenchimento manual restante:</strong> Moedas, Quantidade de
                  Tickets e Temperaturas.
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* Exibição dos Resultados do Parse */}
        {resultadoParse && (
          <div className="space-y-4 text-xs">
            {/* Arquivo selecionado */}
            <div className="flex items-center justify-between p-2.5 bg-slate-100 rounded border border-slate-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-amber-700" />
                <span className="font-semibold text-slate-800 font-mono text-[11px]">
                  {arquivoNome}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-6 text-[11px] text-slate-600 hover:text-slate-900 px-2"
              >
                Trocar arquivo
              </Button>
            </div>

            {/* BLOQUEIO: Loja Divergente (outra loja conhecida identificada) */}
            {lojaDivergenteErro && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-800 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-rose-900">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  Importação Bloqueada — Arquivo de Outra Loja
                </div>
                <p className="text-xs">{lojaDivergenteErro}</p>
                <p className="text-[11px] text-rose-700 italic">
                  Selecione a loja correspondente no topo da tela ou verifique o arquivo exportado
                  do PDV.
                </p>
              </div>
            )}

            {/* AVISO / CONFIRMAÇÃO: Loja com correspondência múltipla ou não identificada */}
            {lojaConfirmacaoAviso && !lojaDivergenteErro && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Confirmação de Loja Necessária
                </div>
                <p className="text-xs">{lojaConfirmacaoAviso}</p>
                {usuarioConfirmouLoja ? (
                  <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                    ✓ Loja confirmada pelo usuário para importação neste fechamento.
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-800 italic">
                    Clique em "Confirmar Loja e Prosseguir" para aceitar a importação.
                  </p>
                )}
              </div>
            )}

            {/* AVISO: Data Divergente */}
            {dataDivergenteAviso && !lojaDivergenteErro && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-800 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Atenção: Data do Arquivo Divergente
                </div>
                <p className="text-xs">{dataDivergenteAviso}</p>
              </div>
            )}

            {/* AVISO: Erros do Parse */}
            {resultadoParse.erros.length > 0 && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-800 space-y-1">
                <div className="font-bold flex items-center gap-1 text-rose-900">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  Problemas encontrados na leitura do relatório:
                </div>
                <ul className="list-disc list-inside text-xs space-y-0.5">
                  {resultadoParse.erros.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Metadados Identificados (Linear, sem badges) */}
            {resultadoParse.sucesso && !lojaDivergenteErro && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
                <div className="font-semibold text-slate-800">
                  Dados Identificados no Relatório:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-slate-700">
                  <div>
                    <span className="text-slate-500 block">Loja no Arquivo:</span>
                    <strong className="text-slate-900">
                      {resultadoParse.lojaArquivo || 'Não informada na planilha'}
                    </strong>
                    {resultadoIdentificacao?.status === 'correspondencia_unica' &&
                      resultadoIdentificacao.ehLojaAtual && (
                        <span className="block text-[10px] text-emerald-700 font-normal">
                          (Correspondência confirmada via apelido)
                        </span>
                      )}
                  </div>
                  <div>
                    <span className="text-slate-500 block">Data(s) no Arquivo:</span>
                    <strong className="text-slate-900">
                      {resultadoParse.datasEncontradas.length > 0 ? (
                        <>
                          {resultadoParse.datasEncontradas
                            .map((d) => d.split('-').reverse().join('/'))
                            .join(', ')}
                          {dataFechamentoAtual &&
                            !resultadoParse.datasEncontradas.includes(dataFechamentoAtual) && (
                              <span className="block text-[10px] text-amber-700 font-normal">
                                (Será ajustada no formulário)
                              </span>
                            )}
                        </>
                      ) : (
                        <span className="text-amber-800">Não identificada</span>
                      )}
                    </strong>
                  </div>{' '}
                  <div>
                    <span className="text-slate-500 block">Movimentos PDV:</span>
                    <strong className="text-slate-900">
                      {resultadoParse.movimentos.length} registro(s) de turno/caixa
                    </strong>
                  </div>
                </div>

                {/* Sub-linhas por bandeira identificadas */}
                {(() => {
                  const bandeirasLidas: string[] = []
                  resultadoParse.linhas.forEach((l) => {
                    l.subLinhas?.forEach((sb) => {
                      if (sb.valorLiquido > 0) {
                        bandeirasLidas.push(`${sb.descricao}: ${formatBRL(sb.valorLiquido)}`)
                      }
                    })
                  })
                  if (bandeirasLidas.length === 0) return null
                  return (
                    <div className="pt-2 border-t border-slate-200 text-[11px]">
                      <span className="text-slate-500 block">
                        Sub-linhas por Bandeira Mapeadas ({bandeirasLidas.length}):
                      </span>
                      <p className="text-slate-800 font-mono text-[10px] mt-0.5">
                        {bandeirasLidas.join(' • ')}
                      </p>
                    </div>
                  )
                })()}

                {/* Sobra / Falta em Dinheiro Apurada no Relatório (Linear, sem badges) */}
                {resultadoParse.sobraDinheiro && (
                  <div className="pt-2 border-t border-slate-200 text-[11px] flex items-center justify-between">
                    <div>
                      <span className="text-slate-500 block">Sobra / Falta em Dinheiro:</span>
                      <span className="text-slate-700 text-[10px]">
                        Diferença apurada na linha Dinheiro (Real{' '}
                        {formatBRL(resultadoParse.sobraDinheiro.real)} − Líquido{' '}
                        {formatBRL(resultadoParse.sobraDinheiro.valorLiquido)})
                      </span>
                    </div>
                    <div className="text-right font-mono">
                      <span
                        className={`font-bold text-xs ${
                          resultadoParse.sobraDinheiro.tipo === 'sobra'
                            ? 'text-emerald-700'
                            : resultadoParse.sobraDinheiro.tipo === 'falta'
                              ? 'text-rose-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {resultadoParse.sobraDinheiro.valor > 0 ? '+' : ''}
                        {formatBRL(resultadoParse.sobraDinheiro.valor)}
                      </span>
                      <span className="block text-[10px] text-slate-500 font-sans">
                        {resultadoParse.sobraDinheiro.tipo === 'sobra'
                          ? 'Sobra em dinheiro apurada no caixa'
                          : resultadoParse.sobraDinheiro.tipo === 'falta'
                            ? 'Falta em dinheiro apurada no caixa'
                            : 'Conferência exata (0,00)'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ATUALIZAÇÃO DO FUNDO DE CAIXA (Regras 1, 2, 3 e 4) - Linear, sem badges/balões */}
            {planejamentoFundo && !lojaDivergenteErro && (
              <div
                className={`p-3 rounded border text-xs space-y-1.5 ${
                  planejamentoFundo.necessitaAtualizacao
                    ? 'bg-amber-50/70 border-amber-300 text-slate-800'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <div className="font-semibold text-slate-900 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-slate-600 shrink-0" />
                    {planejamentoFundo.necessitaAtualizacao
                      ? 'Atualização de Fundo de Caixa dos PDVs'
                      : 'Fundo de Caixa dos PDVs em Conformidade'}
                  </span>
                  <span className="font-mono text-xs">
                    {formatBRL(planejamentoFundo.valorAnteriorTotal)} →{' '}
                    <strong className="text-slate-900">
                      {formatBRL(planejamentoFundo.valorNovoTotal)}
                    </strong>
                  </span>
                </div>

                {planejamentoFundo.necessitaAtualizacao ? (
                  <>
                    <p className="text-xs text-slate-800 leading-relaxed">
                      Fundo de caixa atualizado: {formatBRL(planejamentoFundo.valorAnteriorTotal)} →{' '}
                      {formatBRL(planejamentoFundo.valorNovoTotal)}, extraído do relatório.
                    </p>
                    <p className="text-[11px] text-slate-600 leading-normal">
                      {planejamentoFundo.mensagemAviso}
                    </p>
                    {/* Detalhamento por PDV se houver PDVs cadastrados */}
                    {planejamentoFundo.detalhePorPdv.length > 0 && (
                      <div className="pt-1.5 border-t border-slate-200 space-y-1 font-mono text-[11px]">
                        <span className="font-sans font-medium text-slate-700 block text-[11px]">
                          Atualização do fundo fixo por caixa (registro com trilha de auditoria):
                        </span>
                        {planejamentoFundo.detalhePorPdv.map((item) => (
                          <div
                            key={item.pdvId}
                            className="flex items-center justify-between bg-white/80 px-2 py-1 rounded border border-slate-200 text-slate-800"
                          >
                            <span className="font-sans text-slate-700">{item.codigo}:</span>
                            <span>
                              {formatBRL(item.valorAnterior)} →{' '}
                              <strong className="text-slate-900">
                                {formatBRL(item.valorNovo)}
                              </strong>
                              {item.alterado && (
                                <span className="ml-1 text-[10px] font-sans text-slate-500">
                                  (ajustado)
                                </span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Fundo de caixa confere: {formatBRL(planejamentoFundo.valorNovoTotal)}, extraído
                    do relatório (igual ao cadastro atual dos PDVs da loja).
                  </p>
                )}
              </div>
            )}

            {/* Formas Não Mapeadas no Relatório (Não podem ser ignoradas silenciosamente) */}
            {resultadoParse.formasNaoMapeadas.length > 0 && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-900 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-rose-900">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  Formas de Pagamento Não Mapeadas no Formulário (
                  {resultadoParse.formasNaoMapeadas.length})
                </div>
                <p className="text-[11px] text-rose-800">
                  As seguintes formas existem na aba recebimentos do arquivo, mas não possuem
                  correspondente fixo no formulário e não puderam ser somadas:
                </p>
                <div className="space-y-1 font-mono text-[11px]">
                  {resultadoParse.formasNaoMapeadas.map((fn, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-white/80 p-1.5 rounded border border-rose-200"
                    >
                      <span className="font-sans font-semibold text-rose-950">{fn.nome}:</span>
                      <span>
                        Valor: <strong>{formatBRL(fn.valor)}</strong> | Real:{' '}
                        <strong>{formatBRL(fn.real)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Validação de Totais: Divergências com a linha "Totais >" */}
            {resultadoParse.divergencias.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 space-y-2">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Validação com a linha Totais do Relatório — Divergência Encontrada
                </div>
                <p className="text-[11px] text-amber-800">
                  O somatório das formas lidas não bate com os totais da planilha. Confira os totais
                  gerais e a conferência detalhada por forma de pagamento:
                </p>
                <div className="space-y-1 pt-1 font-mono text-[11px]">
                  {resultadoParse.divergencias.map((div, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-white/70 p-1 rounded"
                    >
                      <span className="font-sans font-medium">{div.rotulo}:</span>
                      <span>
                        Importado: <strong>{formatBRL(div.valorImportado)}</strong> | Relatório:{' '}
                        <strong>{formatBRL(div.valorRelatorio)}</strong> | Dif:{' '}
                        <span
                          className={`font-bold ${
                            div.diferenca > 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {div.diferenca > 0 ? '+' : ''}
                          {formatBRL(div.diferenca)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                {/* Divergência Detalhada POR FORMA DE PAGAMENTO */}
                {resultadoParse.divergenciasPorForma.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-amber-200">
                    <span className="font-semibold text-amber-950 block text-[11px] mb-1">
                      Conferência Detalhada por Forma de Pagamento (Importado × Relatório ×
                      Diferença):
                    </span>
                    <div className="space-y-1 font-mono text-[10px]">
                      {resultadoParse.divergenciasPorForma.map((df, idx) => {
                        const temDif =
                          Math.abs(df.diferencaValor) > 0.05 || Math.abs(df.diferencaReal) > 0.05
                        return (
                          <div
                            key={idx}
                            className={`p-1 rounded flex items-center justify-between ${
                              temDif ? 'bg-amber-100/70 border border-amber-300' : 'bg-white/50'
                            }`}
                          >
                            <span
                              className="font-sans font-medium text-slate-800 max-w-[200px] truncate"
                              title={df.forma}
                            >
                              {df.forma}
                            </span>
                            <span>
                              Imp: {formatBRL(df.valorImportado)} | Rel:{' '}
                              {formatBRL(df.valorRelatorio)} | Dif:{' '}
                              <strong className={temDif ? 'text-rose-700' : 'text-slate-600'}>
                                {df.diferencaValor > 0 ? '+' : ''}
                                {formatBRL(df.diferencaValor)}
                              </strong>
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* Sucesso na Validação de Totais */}
            {resultadoParse.totaisRelatorio &&
              resultadoParse.divergencias.length === 0 &&
              !lojaDivergenteErro &&
              (() => {
                const sangriaOutrasFormas = resultadoParse.linhas
                  .filter((l) => l.id !== 'dinheiro')
                  .reduce((acc, l) => acc + (l.sangria || 0), 0)
                return (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-800 text-[11px] space-y-1">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-semibold">
                        Validação OK: Todos os somatórios conferem perfeitamente com a linha
                        "Totais" do relatório!
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-700 pl-6">
                      Valor: {formatBRL(resultadoParse.totaisRelatorio.valor)} | Real:{' '}
                      {formatBRL(resultadoParse.totaisRelatorio.real)} | Fundo:{' '}
                      {formatBRL(resultadoParse.totaisRelatorio.deposito)} | Diferença a zero
                      (0,00).
                    </div>
                    {sangriaOutrasFormas > 0 && (
                      <div className="text-[10px] text-amber-900 bg-amber-50/80 p-1.5 rounded border border-amber-200 mt-1 font-mono">
                        Cancelamentos / Estornos de Venda (Sangrias TEF/POS/PIX):{' '}
                        {formatBRL(sangriaOutrasFormas)} deduzidos do faturamento líquido.
                      </div>
                    )}
                  </div>
                )
              })()}
            {/* Confirmação de Sobrescrita se o formulário já tiver dados */}
            {exibirConfirmacaoSobrescrita && (
              <div className="p-3 bg-amber-100 border border-amber-300 rounded text-amber-950 space-y-2">
                <div className="font-bold flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  Confirmar substituição dos dados atuais
                </div>
                <p className="text-xs">
                  O formulário de recebimentos já possui valores preenchidos. Deseja sobrescrever os
                  campos com os dados deste relatório do PDV?
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="border-t border-slate-200 pt-3 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleModalClose}
            className="text-xs h-8"
          >
            Cancelar
          </Button>

          {resultadoParse?.sucesso && !lojaDivergenteErro && (
            <Button
              type="button"
              size="sm"
              disabled={atualizandoFundo}
              onClick={handleProsseguir}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 px-4 font-semibold"
            >
              {atualizandoFundo
                ? 'Atualizando Fundo de Caixa...'
                : exibirConfirmacaoSobrescrita
                  ? 'Sim, Sobrescrever e Preencher'
                  : lojaConfirmacaoAviso && !usuarioConfirmouLoja
                    ? 'Confirmar Loja e Prosseguir'
                    : 'Preencher Formulário'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarRelatorioPdv
