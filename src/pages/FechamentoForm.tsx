import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  Thermometer,
  User,
  Calendar,
  Save,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  ArrowLeft,
  Receipt,
  RotateCcw,
  FileSpreadsheet,
} from 'lucide-react'
import ModalImportarRelatorioPdv from '@/components/fechamento/ModalImportarRelatorioPdv'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import {
  LinhaRecebimentoForm,
  SubLinhaBandeira,
  calcularLinhaRecebimento,
  calcularTotaisRecebimentos,
  gerarLinhasIniciais,
} from '@/types/fechamentoRecebimentos'
import TabelaRecebimentosManual from '@/components/fechamento/TabelaRecebimentosManual'
import { persistirFechamentoManual } from '@/services/fechamentoManualService'
import type { PDV } from '@/types'

export const FechamentoForm: React.FC = () => {
  const { lojaAtiva, lojasAutorizadas, setLojaAtiva, user, isAdmin, canConciliate } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { id: urlId } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()

  // Data do fechamento
  const [dataFechamento, setDataFechamento] = useState<string>(
    searchParams.get('data') || new Date().toISOString().split('T')[0],
  )
  const [responsavelNome, setResponsavelNome] = useState<string>('')
  const [tempLoja, setTempLoja] = useState<string>('')
  const [tempEstoque, setTempEstoque] = useState<string>('')
  const [observacoes, setObservacoes] = useState<string>('')

  // Campos adicionais exigidos
  const [quantidadeTickets, setQuantidadeTickets] = useState<string>('')

  // PDVs da loja e seleção do PDV
  const [pdvsLoja, setPdvsLoja] = useState<PDV[]>([])
  const [pdvSelecionadoId, setPdvSelecionadoId] = useState<string>('')

  // Modal de importação do relatório PDV
  const [modalImportarPdvAberto, setModalImportarPdvAberto] = useState(false)

  // Estados de controle
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [fechamentoExistente, setFechamentoExistente] = useState<any | null>(null)
  const [sucessoSalvo, setSucessoSalvo] = useState(false)

  // Fundo de caixa fixo configurado na loja (soma dos PDVs ou do PDV selecionado)
  const fundoFixoConfigurado = useMemo(() => {
    if (pdvsLoja.length === 0) return 0
    if (pdvSelecionadoId) {
      const pdv = pdvsLoja.find((p) => p.id === pdvSelecionadoId)
      return pdv?.fundo_fixo || 0
    }
    // Soma total dos fundos fixos de todos os PDVs ativos da loja
    return pdvsLoja.reduce((acc, p) => acc + (p.fundo_fixo || 0), 0)
  }, [pdvsLoja, pdvSelecionadoId])

  // Linhas da tabela de recebimentos
  const [linhas, setLinhas] = useState<LinhaRecebimentoForm[]>(() => gerarLinhasIniciais(0))
  // Campo único de cancelamento do dia
  const [cancelamentoManual, setCancelamentoManual] = useState<number | undefined>(undefined)

  // Ref para preservar linhas recém-importadas do PDV mesmo se a data mudar e disparar recarregamento
  const linhasImportadasRef = useRef<{
    dataIso: string
    linhas: LinhaRecebimentoForm[]
  } | null>(null)

  // Totais calculados
  const totais = useMemo(() => {
    return calcularTotaisRecebimentos(linhas, cancelamentoManual)
  }, [linhas, cancelamentoManual])

  // Ticket Médio calculado automaticamente: venda líquida ÷ qtde de tickets
  const ticketMedioCalculado = useMemo(() => {
    const qtd = parseInt(quantidadeTickets, 10) || 0
    if (qtd <= 0 || totais.vendaLiquidaDia <= 0) return 0
    return Math.round((totais.vendaLiquidaDia / qtd) * 100) / 100
  }, [quantidadeTickets, totais.vendaLiquidaDia])

  // Validação da faixa ideal de temperatura (22°C a 24,5°C)
  const checarTemperaturaForaFaixa = useCallback((valorStr: string) => {
    if (!valorStr || !valorStr.trim()) return null
    const num = parseFloat(valorStr.replace(',', '.'))
    if (isNaN(num)) return null
    if (num < 22.0) {
      return `abaixo da faixa ideal (${num.toFixed(1)}°C < 22,0°C)`
    }
    if (num > 24.5) {
      return `acima da faixa ideal (${num.toFixed(1)}°C > 24,5°C)`
    }
    return null
  }, [])

  const avisoTempLoja = useMemo(
    () => checarTemperaturaForaFaixa(tempLoja),
    [tempLoja, checarTemperaturaForaFaixa],
  )
  const avisoTempEstoque = useMemo(
    () => checarTemperaturaForaFaixa(tempEstoque),
    [tempEstoque, checarTemperaturaForaFaixa],
  )

  // Carrega PDVs da loja ativa de forma reutilizável
  const carregarPdvsLoja = useCallback(async () => {
    if (!lojaAtiva?.id) return
    try {
      const pdvs = await pb.collection('pdvs').getFullList<PDV>({
        filter: `loja_id = '${lojaAtiva.id}' && ativo = true`,
        sort: 'codigo',
      })
      setPdvsLoja(pdvs)
      if (pdvs.length === 1) {
        setPdvSelecionadoId(pdvs[0].id)
      }
    } catch (err) {
      console.warn('Aviso ao carregar PDVs:', err)
    }
  }, [lojaAtiva?.id])

  useEffect(() => {
    carregarPdvsLoja()
  }, [carregarPdvsLoja])

  // Atualiza depósito da linha dinheiro quando o fundo fixo for identificado e a linha estiver zerada
  useEffect(() => {
    if (fundoFixoConfigurado > 0) {
      // Se acabou de importar do PDV para esta data, preserva o depósito do relatório (não sobrescreve)
      if (linhasImportadasRef.current && linhasImportadasRef.current.dataIso === dataFechamento) {
        return
      }
      setLinhas((prev) =>
        prev.map((l) => {
          if (l.id === 'dinheiro' && (!l.deposito || l.deposito === 0)) {
            return calcularLinhaRecebimento({
              ...l,
              deposito: fundoFixoConfigurado,
            })
          }
          return l
        }),
      )
    }
  }, [fundoFixoConfigurado, dataFechamento])

  // Handler de alteração de campo em uma linha
  const handleChangeLinha = useCallback(
    (
      linhaId: string,
      campo: keyof LinhaRecebimentoForm,
      novoValor: number | SubLinhaBandeira[],
    ) => {
      setLinhas((prev) =>
        prev.map((linha) => {
          if (linha.id !== linhaId) return linha

          const atualizada: LinhaRecebimentoForm = {
            ...linha,
            [campo]: novoValor,
          }

          return calcularLinhaRecebimento(atualizada)
        }),
      )
      setSucessoSalvo(false)
    },
    [],
  )

  // Ao alterar loja ou data, busca se o dia já foi gravado ou importado
  useEffect(() => {
    if (!lojaAtiva?.id || !dataFechamento) return

    let cancelado = false
    const carregarFechamentoDia = async () => {
      try {
        setLoading(true)

        let record: any = null

        if (urlId) {
          try {
            record = await pb.collection('fechamentos').getOne(urlId)
          } catch {
            /* ignore */
          }
        }

        if (!record) {
          const records = await pb.collection('fechamentos').getFullList({
            filter: `loja_id = '${lojaAtiva.id}' && data ~ '${dataFechamento}'`,
            limit: 1,
          })
          if (records.length > 0) {
            record = records[0]
          }
        }

        if (cancelado) return

        if (record) {
          setFechamentoExistente(record)
          setResponsavelNome(record.responsavel_nome || user?.name || '')
          setTempLoja(
            record.temperatura_loja !== undefined && record.temperatura_loja !== null
              ? String(record.temperatura_loja)
              : '',
          )
          setTempEstoque(
            record.temperatura_estoque !== undefined && record.temperatura_estoque !== null
              ? String(record.temperatura_estoque)
              : '',
          )
          setObservacoes(record.observacoes || '')
          setQuantidadeTickets(record.quantidade_tickets ? String(record.quantidade_tickets) : '')
          if (record.total_cancelamentos !== undefined && record.total_cancelamentos !== null) {
            setCancelamentoManual(Number(record.total_cancelamentos))
          } else {
            setCancelamentoManual(undefined)
          }
          if (record.pdv_id) {
            setPdvSelecionadoId(record.pdv_id)
          }

          // Se acabou de importar do PDV para esta data, PRESERVA o resultado do parser
          // em vez de sobrescrever com os valores salvos anteriormente no banco
          if (
            linhasImportadasRef.current &&
            linhasImportadasRef.current.dataIso === dataFechamento
          ) {
            setLinhas(linhasImportadasRef.current.linhas)
          } else {
            // Se já tem recebimentos gravados no detalhes_conciliacao, restaura a grade
            const recebimentosGravados = record.detalhes_conciliacao?.recebimentos
            if (Array.isArray(recebimentosGravados) && recebimentosGravados.length > 0) {
              const linhasMapeadas = gerarLinhasIniciais(record.fundo_esperado || 0).map(
                (lPadrao) => {
                  const recItem = recebimentosGravados.find(
                    (r: any) =>
                      (r.meioNome &&
                        r.meioNome.toLowerCase() === lPadrao.tipoRecebimento.toLowerCase()) ||
                      (lPadrao.id === 'dinheiro' && r.meioNome?.toLowerCase().includes('dinheiro')),
                  )

                  if (!recItem) return lPadrao

                  const subLinhas = lPadrao.subLinhas?.map((sb) => {
                    const subItem = recItem.bandeiras?.find(
                      (b: any) => b.bandeira?.toLowerCase() === sb.descricao.toLowerCase(),
                    )
                    return {
                      ...sb,
                      valorLiquido: subItem?.valorLiquido || 0,
                    }
                  })

                  return calcularLinhaRecebimento({
                    ...lPadrao,
                    valor: Number(recItem.valor) || 0,
                    deposito:
                      Number(recItem.deposito) ||
                      (lPadrao.id === 'dinheiro' ? record.fundo_esperado || 0 : 0),
                    sangria: Number(recItem.sangria) || 0,
                    taxa: Number(recItem.taxa) || 0,
                    real: Number(recItem.real) || 0,
                    moedas:
                      lPadrao.id === 'dinheiro'
                        ? Number(recItem.moedas || record.total_moedas) || 0
                        : undefined,
                    subLinhas,
                  })
                },
              )
              setLinhas(linhasMapeadas)
            } else {
              // Se veio de importação simplificada, preenche as linhas principais com os totais
              const novasLinhas = gerarLinhasIniciais(
                record.fundo_esperado || fundoFixoConfigurado,
              ).map((l) => {
                if (l.id === 'dinheiro') {
                  return calcularLinhaRecebimento({
                    ...l,
                    valor: record.total_dinheiro || 0,
                    deposito: record.fundo_esperado || fundoFixoConfigurado,
                    sangria: record.total_sangria || 0,
                    real: record.total_dinheiro || 0,
                    moedas: record.total_moedas || 0,
                  })
                }
                if (l.id === 'pix' && record.total_pix > 0) {
                  return calcularLinhaRecebimento({
                    ...l,
                    valor: record.total_pix,
                    real: record.total_pix,
                  })
                }
                if (l.id === 'ifood' && record.total_ifood > 0) {
                  return calcularLinhaRecebimento({
                    ...l,
                    valor: record.total_ifood,
                    real: record.total_ifood,
                  })
                }
                return l
              })
              setLinhas(novasLinhas)
            }
          }
        } else {
          setFechamentoExistente(null)
          setResponsavelNome(user?.name || '')
          setTempLoja('')
          setTempEstoque('')
          setObservacoes('')
          setQuantidadeTickets('')
          setCancelamentoManual(undefined)
          // Se acabou de importar do PDV para esta nova data, PRESERVA o resultado do parser
          // em vez de resetar para grade vazia/zerada
          if (
            linhasImportadasRef.current &&
            linhasImportadasRef.current.dataIso === dataFechamento
          ) {
            setLinhas(linhasImportadasRef.current.linhas)
          } else {
            setLinhas(gerarLinhasIniciais(fundoFixoConfigurado))
          }
        }
      } catch (err) {
        console.warn('Erro ao verificar fechamento do dia:', err)
      } finally {
        if (!cancelado) setLoading(false)
      }
    }

    carregarFechamentoDia()
    return () => {
      cancelado = true
    }
  }, [lojaAtiva?.id, dataFechamento, user?.name, urlId, fundoFixoConfigurado])

  // Limpar grade / restaurar padrões
  const handleLimparGrade = () => {
    if (confirm('Deseja zerar os valores digitados na grade de recebimentos?')) {
      linhasImportadasRef.current = null
      setLinhas(gerarLinhasIniciais(fundoFixoConfigurado))
      setCancelamentoManual(undefined)
      setSucessoSalvo(false)
    }
  }

  // Preencher valores com sugestão a partir da coluna Valor
  const handleSugerirRealDeValor = () => {
    setLinhas((prev) =>
      prev.map((l) => {
        if (l.real === 0 && l.valorLiquido > 0) {
          return calcularLinhaRecebimento({
            ...l,
            real: l.valorLiquido,
          })
        }
        return l
      }),
    )
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!lojaAtiva?.id) {
      toast({
        title: 'Selecione uma loja',
        description: 'É necessário ter uma loja ativa para lançar as informações diárias.',
        variant: 'destructive',
      })
      return
    }

    if (!responsavelNome.trim()) {
      toast({
        title: 'Informe o responsável',
        description: 'Digite o nome do operador ou responsável pelo fechamento.',
        variant: 'destructive',
      })
      return
    }

    const qtdTicketsNum = parseInt(quantidadeTickets, 10) || 0
    if (qtdTicketsNum <= 0 && totais.vendaLiquidaDia > 0) {
      toast({
        title: 'Quantidade de tickets obrigatória',
        description:
          'Informe a quantidade de tickets emitidos no dia para cálculo do ticket médio.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)
      const tLojaNum = tempLoja ? parseFloat(tempLoja.replace(',', '.')) : 0
      const tEstoqueNum = tempEstoque ? parseFloat(tempEstoque.replace(',', '.')) : 0

      // Checa se alguma temperatura lançada está fora da faixa ideal de 22°C a 24,5°C
      const alertasTemperatura: string[] = []
      if (tempLoja && (tLojaNum < 22.0 || tLojaNum > 24.5)) {
        alertasTemperatura.push(`Loja: ${tLojaNum.toFixed(1)}°C (ideal: 22°C a 24,5°C)`)
      }
      if (tempEstoque && (tEstoqueNum < 22.0 || tEstoqueNum > 24.5)) {
        alertasTemperatura.push(`Estoque: ${tEstoqueNum.toFixed(1)}°C (ideal: 22°C a 24,5°C)`)
      }

      const res = await persistirFechamentoManual({
        fechamentoId: fechamentoExistente?.id || urlId,
        lojaId: lojaAtiva.id,
        dataIso: dataFechamento,
        usuarioId: user?.id,
        responsavelNome: responsavelNome.trim(),
        temperaturaLoja: tLojaNum,
        temperaturaEstoque: tEstoqueNum,
        quantidadeTickets: qtdTicketsNum,
        ticketMedio: ticketMedioCalculado,
        observacoes,
        linhas,
        totais,
        total_cancelamentos:
          cancelamentoManual !== undefined && !isNaN(cancelamentoManual)
            ? cancelamentoManual
            : undefined,
        pdvId: pdvSelecionadoId || undefined,
        fundoFixoLoja: fundoFixoConfigurado,
      })

      setSucessoSalvo(true)

      if (alertasTemperatura.length > 0) {
        toast({
          title: 'Fechamento salvo com aviso de temperatura',
          description: `Gravado com sucesso para ${dataFechamento}. Atenção: ${alertasTemperatura.join('; ')}. Temperaturas registradas.`,
          variant: 'default',
        })
      } else {
        toast({
          title: 'Fechamento salvo com sucesso!',
          description: `Dados de recebimentos do dia ${dataFechamento} registrados no padrão Master Retail. Status: ${res.status}.`,
        })
      }

      // Recarrega o registro
      const rec = await pb.collection('fechamentos').getOne(res.id)
      setFechamentoExistente(rec)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar fechamento',
        description: err.message || 'Não foi possível gravar o fechamento.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-24">
      {/* Top Header Linear */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/fechamentos')}
              className="text-slate-600 h-8 px-2"
            >
              <ArrowLeft className="w-4 h-4 mr-1" /> Fechamentos
            </Button>
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-amber-600" />
              {fechamentoExistente ? 'Editar Fechamento Diário' : 'Novo Fechamento Diário da Loja'}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1 pl-2">
            {lojaAtiva
              ? `${lojaAtiva.codigo} • ${lojaAtiva.nome}`
              : 'Nenhuma loja ativa selecionada'}{' '}
            — Formulário de Recebimentos Master Retail (digitação manual do caixa)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botão de IMPORTAÇÃO no topo de /fechamento/novo e /fechamento/editar */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setModalImportarPdvAberto(true)}
            className="text-xs font-semibold text-amber-900 border-amber-300 bg-amber-50 hover:bg-amber-100 h-8 shadow-sm flex items-center gap-1.5"
            title="Importar arquivo XLSX exportado do PDV Master Retail com 3 abas"
          >
            <FileSpreadsheet className="w-4 h-4 text-amber-700" />
            Importar Relatório do PDV
          </Button>

          {/* Seletor rápido de Loja se tiver permissão */}
          {lojasAutorizadas.length > 1 && (
            <select
              aria-label="Loja Ativa"
              value={lojaAtiva?.id || ''}
              onChange={(e) => {
                const lj = lojasAutorizadas.find((l) => l.id === e.target.value)
                if (lj) setLojaAtiva(lj)
              }}
              className="h-8 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
            >
              {lojasAutorizadas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          )}

          {(isAdmin || canConciliate) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/fechamento-auditoria')}
              className="text-xs text-amber-800 border-amber-300 bg-amber-50/50 hover:bg-amber-100 h-8"
            >
              Auditoria Financeira <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          )}
        </div>
      </div>

      {/* Regra de Negócio Linear Informativa */}
      <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/80 text-xs text-slate-800 space-y-1">
        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-slate-600" />
          Regras de Negócio do Fechamento Master Retail:
        </div>
        <ul className="text-slate-600 text-[11px] list-disc list-inside space-y-0.5">
          <li>
            <strong>Depósito (Fundo fixo PDV):</strong> permanece na gaveta do PDV (
            {fundoFixoConfigurado > 0
              ? `configurado em ${formatBRL(fundoFixoConfigurado)}`
              : 'valor fixo por PDV'}
            ) e <u>NÃO compõe a venda líquida diária</u>.
          </li>
          <li>
            <strong>Sangria em Dinheiro:</strong> abate do envelope em dinheiro, permanece no
            faturamento diário e alimenta o Caixinha.
          </li>
          <li>
            <strong>Sangrias em outras formas (TEF, POS, PIX):</strong> representam cancelamentos /
            estornos de venda, <u>deduzem do faturamento líquido</u> e não vão para o Caixinha.
          </li>
          <li>
            <strong>Moedas:</strong> lançadas no dinheiro, alimentam automaticamente o Caixinha como
            entrada e abatem o envelope.
          </li>
          <li>
            <strong>Diferença:</strong> Real − Valor Líquido (sobra/falta em relação ao valor
            líquido apurado).
          </li>
        </ul>
      </div>

      <form onSubmit={handleSalvar} className="space-y-6">
        {/* BLOCO 1: CABEÇALHO DO FECHAMENTO (DATA, PDV, RESPONSÁVEL, TEMPERATURA, TICKETS) */}
        <Card className="border-slate-200 shadow-sm overflow-hidden">
          <CardHeader
            className="p-4 pb-2.5 border-b flex flex-row items-center justify-between transition-colors"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.2))',
              borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
            }}
          >
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Dados Operacionais do Fechamento
            </CardTitle>
            <span className="text-[11px] text-slate-600 font-mono">
              {loading
                ? 'Consultando dia...'
                : fechamentoExistente
                  ? `Status: ${fechamentoExistente.status}`
                  : 'Novo lançamento'}
            </span>
          </CardHeader>
          <CardContent className="p-4 space-y-4 text-xs">
            {/* Linha 1: Data, PDV, Responsável */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  Data do Fechamento *
                </label>
                <Input
                  type="date"
                  value={dataFechamento}
                  onChange={(e) => {
                    linhasImportadasRef.current = null
                    setDataFechamento(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  required
                  className="text-xs h-8 bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">PDV / Caixa (Fundo Fixo)</label>
                <select
                  value={pdvSelecionadoId}
                  onChange={(e) => {
                    setPdvSelecionadoId(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs"
                >
                  <option value="">
                    Todos os PDVs da Loja ({formatBRL(fundoFixoConfigurado)})
                  </option>
                  {pdvsLoja.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigo} {p.fornecedor ? `(${p.fornecedor})` : ''} — Fundo fixo:{' '}
                      {formatBRL(p.fundo_fixo || 0)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  Responsável pelo Caixa *
                </label>
                <Input
                  type="text"
                  placeholder="Nome do operador / conferente"
                  value={responsavelNome}
                  onChange={(e) => {
                    setResponsavelNome(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  required
                  className="text-xs h-8 bg-white"
                />
              </div>
            </div>

            {/* Linha 2: Temperaturas, Quantidade de Tickets e Ticket Médio */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                  Temperatura Loja (°C)
                </label>
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Ex: 23.5"
                  value={tempLoja}
                  onChange={(e) => {
                    setTempLoja(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  className={`text-xs h-8 font-mono bg-white ${
                    avisoTempLoja ? 'border-amber-400 focus:border-amber-500' : ''
                  }`}
                />
                {avisoTempLoja ? (
                  <span className="text-[10px] text-amber-700 font-medium block">
                    Aviso: {avisoTempLoja} (faixa ideal: 22,0°C a 24,5°C)
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 block">
                    Faixa ideal: 22,0°C a 24,5°C
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-blue-600" />
                  Temperatura Estoque (°C)
                </label>
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Ex: 23.0"
                  value={tempEstoque}
                  onChange={(e) => {
                    setTempEstoque(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  className={`text-xs h-8 font-mono bg-white ${
                    avisoTempEstoque ? 'border-amber-400 focus:border-amber-500' : ''
                  }`}
                />
                {avisoTempEstoque ? (
                  <span className="text-[10px] text-amber-700 font-medium block">
                    Aviso: {avisoTempEstoque} (faixa ideal: 22,0°C a 24,5°C)
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 block">
                    Faixa ideal: 22,0°C a 24,5°C
                  </span>
                )}
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Quantidade de Tickets *</label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Ex: 85"
                  value={quantidadeTickets}
                  onChange={(e) => {
                    setQuantidadeTickets(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  className="text-xs h-8 font-mono bg-white"
                />
                <span className="text-[10px] text-slate-400 block">
                  Total de atendimentos do dia
                </span>
              </div>

              <div className="space-y-1 bg-slate-50 p-2 rounded border border-slate-200">
                <span className="font-semibold text-slate-700 block">
                  Ticket Médio (Automático)
                </span>
                <div className="text-base font-bold font-mono text-slate-900 pt-0.5">
                  {formatBRL(ticketMedioCalculado)}
                </div>
                <span className="text-[10px] text-slate-500 block">
                  Venda líquida ÷ qtde tickets
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* BLOCO 2: TABELA DE RECEBIMENTOS MASTER RETAIL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Digite os valores apurados no caixa. Linhas de cartão TEF e POS possuem sub-linhas por
              bandeira expansíveis.
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleSugerirRealDeValor}
                className="text-xs text-slate-700 hover:text-slate-900 h-7"
                title="Copia o Valor Líquido para o campo Real nas linhas ainda não preenchidas"
              >
                Preencher Real c/ Líquido
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLimparGrade}
                className="text-xs text-slate-600 hover:text-slate-900 h-7"
              >
                <RotateCcw className="w-3 h-3 mr-1" /> Limpar Grade
              </Button>
            </div>
          </div>

          <TabelaRecebimentosManual
            linhas={linhas}
            totais={totais}
            cancelamentoManual={cancelamentoManual}
            onAlterarCancelamentoManual={(v) => {
              setCancelamentoManual(v)
              setSucessoSalvo(false)
            }}
            onChangeLinha={handleChangeLinha}
            disabled={salvando}
          />
        </div>

        {/* BLOCO 3: OBSERVAÇÕES E BOTÃO DE GRAVAÇÃO */}
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Observações do Fechamento (opcional)
              </label>
              <textarea
                value={observacoes}
                onChange={(e) => {
                  setObservacoes(e.target.value)
                  setSucessoSalvo(false)
                }}
                placeholder="Observações do caixa, justificativa de eventuais quebras ou trocas de turno..."
                rows={2}
                className="w-full text-xs p-2 rounded-md border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
              />
            </div>

            {sucessoSalvo && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Fechamento do dia <strong>{dataFechamento}</strong> gravado com sucesso!
                    {totais.sangriaDinheiro > 0 || totais.moedasCaixinha > 0
                      ? ' Sangria em dinheiro e moedas foram registradas automaticamente no livro de caixinha.'
                      : ''}
                    {totais.sangriaCancelamentos > 0
                      ? ` ${formatBRL(totais.sangriaCancelamentos)} em cancelamentos/estornos deduzidos do faturamento.`
                      : ''}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/fechamentos')}
                  className="text-xs h-7 border-emerald-300 text-emerald-900"
                >
                  Ver Histórico
                </Button>
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
              <div className="text-xs text-slate-600">
                <span>Venda Líquida Calculada: </span>
                <strong className="text-slate-900 font-mono text-sm">
                  {formatBRL(totais.vendaLiquidaDia)}
                </strong>
                {Math.abs(totais.diferenca) > 0.05 && (
                  <span className="ml-2 text-[11px] text-slate-500">
                    (Diferença:{' '}
                    <span
                      className={`font-bold font-mono ${
                        totais.diferenca > 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {totais.diferenca > 0 ? '+' : ''}
                      {formatBRL(totais.diferenca)}
                    </span>
                    {(() => {
                      const lDinheiro = linhas.find((l) => l.id === 'dinheiro')
                      const difDinheiro = lDinheiro?.diferenca || 0
                      if (Math.abs(difDinheiro) > 0.05) {
                        return (
                          <span className="ml-1 text-slate-600">
                            • Sobra/Falta Dinheiro:{' '}
                            <strong
                              className={difDinheiro > 0 ? 'text-emerald-700' : 'text-rose-700'}
                            >
                              {difDinheiro > 0 ? '+' : ''}
                              {formatBRL(difDinheiro)}
                            </strong>
                          </span>
                        )
                      }
                      return null
                    })()}
                    )
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/fechamentos')}
                  className="text-xs h-9"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={salvando}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 px-6 font-semibold"
                >
                  <Save className="w-3.5 h-3.5 mr-1.5" />
                  {salvando ? 'Salvando Fechamento...' : 'Salvar Fechamento'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
      {/* Modal de Importação do Relatório do PDV Master Retail */}
      <ModalImportarRelatorioPdv
        open={modalImportarPdvAberto}
        onClose={() => setModalImportarPdvAberto(false)}
        lojaAtual={lojaAtiva}
        dataFechamentoAtual={dataFechamento}
        fundoFixoLoja={fundoFixoConfigurado}
        linhasAtuais={linhas}
        pdvsLoja={pdvsLoja}
        onPdvsAtualizados={async () => {
          await carregarPdvsLoja()
        }}
        onConfirmarImportacao={(novasLinhas, dataSugerida) => {
          const dataFinal = dataSugerida || dataFechamento
          // Registra na ref para que o useEffect de carregarFechamentoDia disparado
          // pela mudança de dataFechamento não limpe/descarte os valores importados
          linhasImportadasRef.current = {
            dataIso: dataFinal,
            linhas: novasLinhas,
          }
          setLinhas(novasLinhas)
          // Regra (2) DATA SEMPRE DO RELATÓRIO: data do fechamento é preenchida
          // EXATAMENTE com a data do relatório, sem conflito de datas.
          if (dataSugerida && dataSugerida !== dataFechamento) {
            setDataFechamento(dataSugerida)
          }
          setSucessoSalvo(false)
        }}
      />
    </div>
  )
}

export default FechamentoForm
