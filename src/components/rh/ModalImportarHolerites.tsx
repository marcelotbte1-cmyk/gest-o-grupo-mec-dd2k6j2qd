import React, { useState, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Loader2,
  Files,
  Building2,
  Store,
} from 'lucide-react'
import type { Colaborador, Loja } from '@/types'
import {
  type HoleriteArquivoPendente,
  competenciaPermite13o,
  extrairCpfDoNomeArquivo,
  limparCpf,
  salvarHolerite,
} from '@/services/holerites'
import {
  fatiarPdfConsolidado,
  type BlocoHoleriteConsolidado,
  type EmpresaBase,
} from '@/services/holeritesPdfParser'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'

interface ModalImportarHoleritesProps {
  aberto: boolean
  onClose: () => void
  lojaSelecionadaId: string
  lojas: Loja[]
  competencia: string
  colaboradoresLoja: Colaborador[]
  usuarioId: string
  onImportadoSucesso: () => void
}

type ModoImportacao = 'consolidado' | 'individuais'

export function ModalImportarHolerites({
  aberto,
  onClose,
  lojaSelecionadaId,
  lojas,
  competencia,
  colaboradoresLoja,
  usuarioId,
  onImportadoSucesso,
}: ModalImportarHoleritesProps) {
  const { toast } = useToast()
  const [modo, setModo] = useState<ModoImportacao>('consolidado')
  const [lojaId, setLojaId] = useState<string>(lojaSelecionadaId)
  const [salvando, setSalvando] = useState(false)
  const [processandoPdf, setProcessandoPdf] = useState(false)
  const [mensagemProgresso, setMensagemProgresso] = useState<string>('')

  // Estado para fluxo individual (PDFs avulsos com CPF)
  const [arquivosPendentesIndividuais, setArquivosPendentesIndividuais] = useState<
    HoleriteArquivoPendente[]
  >([])

  // Estado para fluxo consolidado (PDF único 57 págs com 11 empresas fatiado)
  const [blocosConsolidados, setBlocosConsolidados] = useState<BlocoHoleriteConsolidado[]>([])
  const [nomeArquivoConsolidado, setNomeArquivoConsolidado] = useState<string>('')
  const [resumoImportacao, setResumoImportacao] = useState<{
    totalCriados: number
    porLoja: { lojaNome: string; qtd: number }[]
    manuaisRestantes: number
  } | null>(null)

  // Empresas carregadas do banco para apoio de matching
  const [empresas, setEmpresas] = useState<EmpresaBase[]>([])

  React.useEffect(() => {
    if (aberto) {
      pb.collection('empresas')
        .getFullList<EmpresaBase>({ sort: 'razao_social' })
        .then((res) => setEmpresas(res))
        .catch((err) => console.warn('Aviso: falha ao carregar empresas:', err))
    }
  }, [aberto])

  // Atualizar loja local se a prop mudar
  React.useEffect(() => {
    if (lojaSelecionadaId && lojaSelecionadaId !== 'todas') {
      setLojaId(lojaSelecionadaId)
    } else if (lojas.length > 0 && !lojaId) {
      setLojaId(lojas[0].id)
    }
  }, [lojaSelecionadaId, lojas, lojaId])

  // Colaboradores da loja selecionada para fluxo individual
  const colaboradoresDisponiveisIndividuais = useMemo(() => {
    return colaboradoresLoja.filter(
      (c) =>
        (c.loja_atuante_id === lojaId || c.loja_registro_id === lojaId) && c.situacao !== 'Inativo',
    )
  }, [colaboradoresLoja, lojaId])

  // Colaboradores ativos gerais para o modal
  const todosColaboradoresAtivos = useMemo(() => {
    return colaboradoresLoja.filter((c) => c.situacao !== 'Inativo')
  }, [colaboradoresLoja])

  // Mapa de CPF limpo -> Colaborador
  const mapaCpfColaborador = useMemo(() => {
    const mapa = new Map<string, Colaborador>()
    for (const c of colaboradoresDisponiveisIndividuais) {
      const cpf = limparCpf(c.cpf)
      if (cpf) {
        mapa.set(cpf, c)
      }
    }
    return mapa
  }, [colaboradoresDisponiveisIndividuais])

  // ==================== FLUXO CONSOLIDADO ====================
  const handlePdfConsolidadoSelecionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setNomeArquivoConsolidado(file.name)
    setProcessandoPdf(true)
    setMensagemProgresso('Iniciando leitura do PDF consolidado...')
    setResumoImportacao(null)

    try {
      const blocos = await fatiarPdfConsolidado({
        arquivoConsolidado: file,
        competenciaFallback: competencia,
        colaboradores: todosColaboradoresAtivos,
        empresas,
        lojas,
        onProgresso: (msg) => setMensagemProgresso(msg),
      })

      setBlocosConsolidados(blocos)

      const totalCasados = blocos.filter((b) => Boolean(b.colaboradorIdEscolhido)).length
      const totalManuais = blocos.length - totalCasados

      toast({
        title: 'PDF consolidado processado',
        description: `${blocos.length} holerite(s) fatiado(s). ${totalCasados} colaborador(es) casado(s) automaticamente${
          totalManuais > 0 ? ` e ${totalManuais} pendente(s) de atribuição` : ''
        }.`,
      })
    } catch (err: any) {
      console.error('Erro ao fatiar PDF consolidado:', err)
      toast({
        title: 'Falha ao processar PDF consolidado',
        description: err.message || 'Não foi possível ler o arquivo PDF.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoPdf(false)
      setMensagemProgresso('')
      e.target.value = ''
    }
  }

  const handleAlterarColaboradorBloco = (idTemp: string, colabId: string) => {
    const colab = todosColaboradoresAtivos.find((c) => c.id === colabId) || null
    setBlocosConsolidados((prev) =>
      prev.map((b) => {
        if (b.idTemp !== idTemp) return b
        // Se selecionou colaborador, a loja atuante dele vira a loja principal
        const lojaNova = colab
          ? colab.loja_atuante_id || colab.loja_registro_id || b.lojaIdEscolhida
          : b.lojaIdEscolhida
        return {
          ...b,
          colaboradorIdEscolhido: colabId || null,
          colaboradorSugerido: colab,
          lojaIdEscolhida: lojaNova,
        }
      }),
    )
  }

  const handleAlterarLojaBloco = (idTemp: string, novaLojaId: string) => {
    setBlocosConsolidados((prev) =>
      prev.map((b) => (b.idTemp === idTemp ? { ...b, lojaIdEscolhida: novaLojaId } : b)),
    )
  }

  const removerBloco = (idTemp: string) => {
    setBlocosConsolidados((prev) => prev.filter((b) => b.idTemp !== idTemp))
  }

  // Blocos casados automaticamente vs Atribuir manualmente
  const blocosCasados = useMemo(() => {
    return blocosConsolidados.filter((b) => Boolean(b.colaboradorIdEscolhido && b.lojaIdEscolhida))
  }, [blocosConsolidados])

  const blocosManuais = useMemo(() => {
    return blocosConsolidados.filter((b) => !b.colaboradorIdEscolhido || !b.lojaIdEscolhida)
  }, [blocosConsolidados])

  // Salvar blocos do PDF consolidado (os casados/atribuídos são gravados com a loja atuante, os demais com colaborador em branco para atribuição manual sem loja sugerida)
  const handleSalvarConsolidados = async () => {
    if (blocosConsolidados.length === 0) return

    setSalvando(true)
    let sucessos = 0
    let naoCasadosSalvos = 0
    const erros: string[] = []
    const contagemPorLoja = new Map<string, number>()

    try {
      for (const bloco of blocosConsolidados) {
        try {
          await salvarHolerite({
            lojaId: bloco.lojaIdEscolhida || null,
            competencia: bloco.competencia || competencia,
            colaboradorId: bloco.colaboradorIdEscolhido || null,
            arquivo: bloco.arquivoPdf,
            usuarioId,
            // 13º: em nov/dez o PDF consolidado traz holerites de salário,
            // adiantamento e 13º (integral ou adiantamento de 13º) para o
            // mesmo colaborador — cada bloco cria um holerite, sem substituir.
            forcarNovo: competenciaPermite13o(bloco.competencia || competencia),
          })
          sucessos++
          if (bloco.lojaIdEscolhida) {
            contagemPorLoja.set(
              bloco.lojaIdEscolhida,
              (contagemPorLoja.get(bloco.lojaIdEscolhida) || 0) + 1,
            )
          } else {
            naoCasadosSalvos++
          }
        } catch (err: any) {
          erros.push(`${bloco.nomeFuncionario}: ${err.message || 'falha'}`)
        }
      }

      // Montar resumo do resultado por loja atuante
      const resumoPorLojaArray = Array.from(contagemPorLoja.entries()).map(([lId, qtd]) => {
        const lObj = lojas.find((l) => l.id === lId)
        const lNome = lObj?.codigo ? `${lObj.codigo} (${lObj.nome})` : lObj?.nome || 'Loja'
        return { lojaNome: lNome, qtd }
      })

      if (naoCasadosSalvos > 0) {
        resumoPorLojaArray.push({
          lojaNome: 'Pendente de atribuição (sem loja)',
          qtd: naoCasadosSalvos,
        })
      }

      setResumoImportacao({
        totalCriados: sucessos,
        porLoja: resumoPorLojaArray,
        manuaisRestantes: naoCasadosSalvos,
      })

      if (sucessos > 0) {
        toast({
          title: 'Importação concluída com sucesso',
          description: `${sucessos} holerites criados e organizados por loja atuante${naoCasadosSalvos > 0 ? ` (${naoCasadosSalvos} para atribuir manualmente)` : ''}.`,
        })
        onImportadoSucesso()
      }

      if (erros.length > 0) {
        toast({
          title: 'Ocorreram erros parciais',
          description: erros.slice(0, 3).join(' | '),
          variant: 'destructive',
        })
      }
    } finally {
      setSalvando(false)
    }
  }

  // ==================== FLUXO INDIVIDUAL (LEGADO/CPF) ====================
  const handleArquivosIndividuaisSelecionados = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    const novosPendentes: HoleriteArquivoPendente[] = files.map((file) => {
      const cpf = extrairCpfDoNomeArquivo(file.name)
      const colab = cpf ? mapaCpfColaborador.get(cpf) || null : null

      return {
        arquivo: file,
        nomeArquivo: file.name,
        cpfDetectado: cpf,
        colaboradorSugerido: colab,
        colaboradorIdEscolhido: colab ? colab.id : null,
        jaExiste: false,
      }
    })

    setArquivosPendentesIndividuais((prev) => [...prev, ...novosPendentes])
    e.target.value = ''
  }

  const handleSalvarIndividuais = async () => {
    if (!lojaId) {
      toast({
        title: 'Selecione uma loja',
        description: 'É necessário selecionar a loja de destino dos holerites.',
        variant: 'destructive',
      })
      return
    }

    const totalArquivos = arquivosPendentesIndividuais.length
    const totalCasados = arquivosPendentesIndividuais.filter((a) =>
      Boolean(a.colaboradorIdEscolhido),
    ).length
    if (totalCasados !== totalArquivos) {
      toast({
        title: 'Arquivos pendentes de atribuição',
        description: 'Atribua um colaborador para todos os arquivos antes de importar.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    let sucessos = 0
    const erros: string[] = []

    try {
      for (const item of arquivosPendentesIndividuais) {
        if (!item.colaboradorIdEscolhido) continue
        try {
          await salvarHolerite({
            lojaId,
            competencia,
            colaboradorId: item.colaboradorIdEscolhido,
            arquivo: item.arquivo,
            usuarioId,
            // 13º: em nov/dez cada arquivo pode ser um holerite distinto
            // (salário, adiantamento, 13º ou adiantamento de 13º).
            forcarNovo: competenciaPermite13o(competencia),
          })
          sucessos++
        } catch (err: any) {
          erros.push(`${item.nomeArquivo}: ${err.message || 'erro ao salvar'}`)
        }
      }

      if (sucessos > 0) {
        toast({
          title: 'Importação individual concluída',
          description: `${sucessos} holerite(s) importado(s) com sucesso para ${competencia}.`,
        })
        onImportadoSucesso()
        onClose()
        setArquivosPendentesIndividuais([])
      }

      if (erros.length > 0) {
        toast({
          title: 'Erros parciais na importação',
          description: erros.slice(0, 3).join(' | '),
          variant: 'destructive',
        })
      }
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(open) => !salvando && !processandoPdf && !open && onClose()}
    >
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-slate-900">
            Importar Holerites ({competencia})
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Importe o PDF consolidado mensal da contabilidade (dividido por funcionário e loja
            atuante) ou múltiplos PDFs individuais com CPF no nome do arquivo.
          </DialogDescription>
        </DialogHeader>

        {/* Alternância de Modo */}
        <div className="flex items-center gap-2 border-b pb-3">
          <Button
            type="button"
            size="sm"
            variant={modo === 'consolidado' ? 'default' : 'outline'}
            onClick={() => setModo('consolidado')}
            disabled={salvando || processandoPdf}
            className={`text-xs ${modo === 'consolidado' ? 'bg-slate-900 text-white' : ''}`}
          >
            <FileText className="w-3.5 h-3.5 mr-1.5" />
            PDF Único Consolidado (Mensal / Todas Lojas)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={modo === 'individuais' ? 'default' : 'outline'}
            onClick={() => setModo('individuais')}
            disabled={salvando || processandoPdf}
            className={`text-xs ${modo === 'individuais' ? 'bg-slate-900 text-white' : ''}`}
          >
            <Files className="w-3.5 h-3.5 mr-1.5" />
            PDFs Individuais (com CPF no nome)
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
          {/* ========================================================= */}
          {/* CONTEÚDO MODO CONSOLIDADO */}
          {/* ========================================================= */}
          {modo === 'consolidado' && (
            <div className="space-y-4">
              {/* Upload do PDF Único */}
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:bg-slate-50 transition-colors">
                <input
                  type="file"
                  id="input-holerite-consolidado"
                  accept="application/pdf"
                  className="hidden"
                  onChange={handlePdfConsolidadoSelecionado}
                  disabled={salvando || processandoPdf}
                />
                <label
                  htmlFor="input-holerite-consolidado"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                >
                  {processandoPdf ? (
                    <Loader2 className="w-8 h-8 text-slate-500 animate-spin" />
                  ) : (
                    <Upload className="w-8 h-8 text-slate-400" />
                  )}
                  <div className="text-sm font-medium text-slate-700">
                    {processandoPdf
                      ? mensagemProgresso || 'Processando e fatiando PDF...'
                      : nomeArquivoConsolidado
                        ? `Arquivo selecionado: ${nomeArquivoConsolidado} (clique para trocar)`
                        : 'Clique para selecionar o PDF consolidado mensal (ex.: CACAUS HOLERITES 10.pdf)'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Detecta empresas/CNPJs, junta as 2 vias do recibo de cada colaborador e
                    direciona para a loja atuante
                  </div>
                </label>
              </div>

              {/* Resumo da Importação Pós-Salvar */}
              {resumoImportacao && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-900 text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>
                      Resumo da importação: {resumoImportacao.totalCriados} holerite(s) criados com
                      sucesso!
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                    {resumoImportacao.porLoja.map((item, idx) => (
                      <div
                        key={idx}
                        className="bg-white p-2 rounded border border-emerald-100 text-slate-700"
                      >
                        <span className="font-medium">{item.lojaNome}:</span>{' '}
                        <span className="font-semibold text-emerald-800">
                          {item.qtd} holerite(s)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Indicadores de Processamento dos Blocos */}
              {blocosConsolidados.length > 0 && !resumoImportacao && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">
                      Total fatiado: {blocosConsolidados.length} holerites em{' '}
                      {new Set(blocosConsolidados.map((b) => b.lojaIdEscolhida)).size} loja(s)
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-emerald-700 font-medium">
                        {blocosCasados.length} casado(s) automaticamente
                      </span>
                      {blocosManuais.length > 0 && (
                        <span className="text-amber-800 font-medium">
                          {blocosManuais.length} para atribuir manualmente
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tabela de correlação detalhada de cada bloco extraído */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <div className="bg-slate-50 px-3 py-2 border-b flex items-center justify-between text-xs text-slate-700 font-medium">
                      <span>Correlação dos Blocos do Holerite com o Cadastro Ativo</span>
                      <span className="text-slate-500 font-normal">
                        Total de {blocosConsolidados.length} bloco(s) lido(s)
                      </span>
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y text-xs">
                      {blocosConsolidados.map((bloco, idx) => {
                        const colabCasado = todosColaboradoresAtivos.find(
                          (c) => c.id === bloco.colaboradorIdEscolhido,
                        )
                        const lojaObj = lojas.find((l) => l.id === bloco.lojaIdEscolhida)
                        const estaCasado = Boolean(bloco.colaboradorIdEscolhido)

                        return (
                          <div
                            key={bloco.idTemp}
                            className={`p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 ${
                              estaCasado ? 'hover:bg-slate-50' : 'bg-amber-50/50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-400">
                                  #{idx + 1}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">
                                  {bloco.nomeFuncionario}
                                </span>
                                {estaCasado ? (
                                  <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-1 shrink-0">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    Casado: {colabCasado?.nome_completo}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-amber-800 font-medium flex items-center gap-1 shrink-0">
                                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                    Colaborador não encontrado
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1">
                                {bloco.codigoFuncionario && (
                                  <span>CC: {bloco.codigoFuncionario}</span>
                                )}
                                {bloco.cpf && <span>CPF: {bloco.cpf}</span>}
                                {bloco.cargo && <span>Cargo: {bloco.cargo}</span>}
                                {bloco.razaoSocial && (
                                  <span className="truncate max-w-xs" title={bloco.razaoSocial}>
                                    Empresa: {bloco.razaoSocial}
                                  </span>
                                )}
                                <span className="font-medium text-slate-700">
                                  Loja Atuante:{' '}
                                  {lojaObj?.codigo
                                    ? `${lojaObj.codigo} (${lojaObj.nome})`
                                    : lojaObj?.nome || 'Sem loja (atribuição manual)'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {/* Seletor de Colaborador */}
                              <div className="w-52">
                                <Select
                                  value={bloco.colaboradorIdEscolhido || ''}
                                  onValueChange={(val) =>
                                    handleAlterarColaboradorBloco(bloco.idTemp, val)
                                  }
                                  disabled={salvando}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="Atribuir colaborador..." />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-56">
                                    {todosColaboradoresAtivos.map((c) => (
                                      <SelectItem key={c.id} value={c.id} className="text-xs">
                                        {c.nome_completo} {c.cpf ? `(${c.cpf})` : ''}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              {/* Seletor de Loja */}
                              <div className="w-40">
                                <Select
                                  value={bloco.lojaIdEscolhida || ''}
                                  onValueChange={(val) => handleAlterarLojaBloco(bloco.idTemp, val)}
                                  disabled={salvando}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="Loja atuante..." />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-56">
                                    {lojas.map((l) => (
                                      <SelectItem key={l.id} value={l.id} className="text-xs">
                                        {l.codigo ? `${l.codigo} - ${l.nome}` : l.nome}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removerBloco(bloco.idTemp)}
                                disabled={salvando}
                                className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
                                title="Descartar este holerite"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Seção 2: Holerites Casados Automaticamente */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                      <span>
                        Holerites prontos para importação ({blocosCasados.length}) — agrupados por
                        Loja Atuante
                      </span>
                    </div>

                    <div className="border rounded divide-y max-h-64 overflow-y-auto bg-white">
                      {blocosCasados.map((bloco) => {
                        const lojaObj = lojas.find((l) => l.id === bloco.lojaIdEscolhida)
                        return (
                          <div
                            key={bloco.idTemp}
                            className="p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-slate-900 truncate">
                                  {bloco.colaboradorSugerido?.nome_completo ||
                                    bloco.nomeFuncionario}
                                </span>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span>CPF: {bloco.colaboradorSugerido?.cpf || 'Cadastrado'}</span>
                                {bloco.cargo && <span>Cargo: {bloco.cargo}</span>}
                                <span className="font-mono text-slate-700">
                                  Mês: {bloco.competencia}
                                </span>
                                <span>({bloco.paginasIndices.length} vias unificadas)</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {/* Loja Atuante */}
                              <div className="flex items-center gap-1 text-[11px] bg-slate-100 text-slate-700 px-2.5 py-1 rounded">
                                <Store className="w-3.5 h-3.5 text-slate-500" />
                                <span className="font-medium">
                                  {lojaObj?.codigo
                                    ? `${lojaObj.codigo} (${lojaObj.nome})`
                                    : lojaObj?.nome || 'Loja'}
                                </span>
                              </div>

                              {/* Troca de Loja caso o usuário queira ajustar */}
                              <div className="w-36">
                                <Select
                                  value={bloco.lojaIdEscolhida || ''}
                                  onValueChange={(val) => handleAlterarLojaBloco(bloco.idTemp, val)}
                                  disabled={salvando}
                                >
                                  <SelectTrigger className="h-7 text-[11px]">
                                    <SelectValue placeholder="Trocar loja..." />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-56">
                                    {lojas.map((l) => (
                                      <SelectItem key={l.id} value={l.id} className="text-xs">
                                        {l.codigo ? `${l.codigo}` : l.nome}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removerBloco(bloco.idTemp)}
                                disabled={salvando}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                                title="Descartar este holerite"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* CONTEÚDO MODO INDIVIDUAIS (LEGADO / CPF NO NOME) */}
          {/* ========================================================= */}
          {modo === 'individuais' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-medium text-slate-700">Loja de destino</Label>
                  <Select value={lojaId} onValueChange={setLojaId} disabled={salvando}>
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Selecione a loja" />
                    </SelectTrigger>
                    <SelectContent>
                      {lojas.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo ? `${l.codigo} - ${l.nome}` : l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs font-medium text-slate-700">Competência</Label>
                  <div className="mt-1 px-3 py-2 border rounded-md bg-slate-50 text-sm text-slate-700 font-mono">
                    {competencia}
                  </div>
                </div>
              </div>

              {/* Upload de múltiplos PDFs com CPF */}
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:bg-slate-50 transition-colors">
                <input
                  type="file"
                  id="input-holerites-individuais"
                  accept="application/pdf"
                  multiple
                  className="hidden"
                  onChange={handleArquivosIndividuaisSelecionados}
                  disabled={salvando}
                />
                <label
                  htmlFor="input-holerites-individuais"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                >
                  <Upload className="w-8 h-8 text-slate-400" />
                  <div className="text-sm font-medium text-slate-700">
                    Clique para selecionar ou arraste os arquivos PDFs de holerites individuais
                  </div>
                  <div className="text-xs text-slate-500">
                    O sistema identifica o colaborador pelo CPF no nome do arquivo (ex.:
                    12345678901.pdf)
                  </div>
                </label>
              </div>

              {/* Lista de Arquivos Individuais */}
              {arquivosPendentesIndividuais.length > 0 && (
                <div className="space-y-2">
                  <div className="border rounded divide-y max-h-72 overflow-y-auto bg-white">
                    {arquivosPendentesIndividuais.map((item, index) => (
                      <div
                        key={`${item.nomeArquivo}-${index}`}
                        className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          <div className="truncate">
                            <p
                              className="font-medium text-slate-800 truncate"
                              title={item.nomeArquivo}
                            >
                              {item.nomeArquivo}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {item.cpfDetectado
                                ? `CPF identificado: ${item.cpfDetectado}`
                                : 'CPF não identificado no nome'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.colaboradorIdEscolhido ? (
                            <div className="flex items-center gap-1 text-emerald-700 text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Casado</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-amber-700 text-[11px]">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Pendente</span>
                            </div>
                          )}

                          <div className="w-56">
                            <Select
                              value={item.colaboradorIdEscolhido || ''}
                              onValueChange={(val) =>
                                setArquivosPendentesIndividuais((prev) =>
                                  prev.map((it, i) =>
                                    i === index ? { ...it, colaboradorIdEscolhido: val } : it,
                                  ),
                                )
                              }
                              disabled={salvando}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Atribuir colaborador..." />
                              </SelectTrigger>
                              <SelectContent className="max-h-56">
                                {colaboradoresDisponiveisIndividuais.map((c) => (
                                  <SelectItem key={c.id} value={c.id} className="text-xs">
                                    {c.nome_completo} {c.cpf ? `(${c.cpf})` : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setArquivosPendentesIndividuais((prev) =>
                                prev.filter((_, i) => i !== index),
                              )
                            }
                            disabled={salvando}
                            className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
                            title="Remover arquivo da lista"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t flex flex-row items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={salvando || processandoPdf}
            className="text-xs"
          >
            Fechar
          </Button>

          {modo === 'consolidado' ? (
            <Button
              type="button"
              onClick={handleSalvarConsolidados}
              disabled={salvando || processandoPdf || blocosConsolidados.length === 0}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
            >
              {salvando && <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />}
              Importar{' '}
              {blocosConsolidados.length > 0
                ? `Todos (${blocosConsolidados.length} holerites)`
                : ''}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleSalvarIndividuais}
              disabled={
                salvando ||
                arquivosPendentesIndividuais.length === 0 ||
                arquivosPendentesIndividuais.some((a) => !a.colaboradorIdEscolhido)
              }
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
            >
              {salvando && <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />}
              Importar Individuais ({arquivosPendentesIndividuais.length})
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
