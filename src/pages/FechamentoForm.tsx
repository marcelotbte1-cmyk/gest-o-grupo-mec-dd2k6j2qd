import React, { useEffect, useState, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { PDV, LojaMeioPagamento, Fechamento, FechamentoItem, Anexo } from '@/types'
import {
  Receipt,
  Calendar,
  Save,
  Send,
  AlertCircle,
  CheckCircle2,
  Thermometer,
  DollarSign,
  Truck,
  ArrowLeft,
  Info,
  FileSpreadsheet,
  Paperclip,
  Trash2,
  Download,
  UploadCloud,
  FileText,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { ImportPreviewModal } from '@/components/ImportPreviewModal'

export const FechamentoForm: React.FC = () => {
  const { id } = useParams<{ id?: string }>()
  const { lojaAtiva, user, canCorrect, perfil } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Campos principais
  const [dataFechamento, setDataFechamento] = useState(new Date().toISOString().split('T')[0])
  const [pdvSelecionado, setPdvSelecionado] = useState('')
  const [pdvsLoja, setPdvsLoja] = useState<PDV[]>([])
  const [tickets, setTickets] = useState<number>(0)
  const [totalPdv, setTotalPdv] = useState<number>(0)
  const [fundoContado, setFundoContado] = useState<number>(0)
  const [tempLoja, setTempLoja] = useState<string>('')
  const [tempEstoque, setTempEstoque] = useState<string>('')
  const [fornecedorEntrada, setFornecedorEntrada] = useState<number>(0)
  const [fornecedorSaida, setFornecedorSaida] = useState<number>(0)
  const [observacoes, setObservacoes] = useState('')
  const [justificativa, setJustificativa] = useState('')

  // Meios de pagamento da loja
  const [meiosLoja, setMeiosLoja] = useState<LojaMeioPagamento[]>([])
  const [valoresMeios, setValoresMeios] = useState<{ [meioId: string]: number }>({})

  // Fundo Fixo Configurado
  const [fundoEsperadoTotal, setFundoEsperadoTotal] = useState(0)
  const [contagemPorPdv, setContagemPorPdv] = useState<{ [pdvId: string]: number }>({})
  const [reforcoInformativo, setReforcoInformativo] = useState<number>(0)
  const [sangriaCaixinha, setSangriaCaixinha] = useState<number>(0)

  // Anexos e Importação de Arquivo
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [avisoImportacaoVisivel, setAvisoImportacaoVisivel] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<{ file: File; descricao: string }[]>([])
  const [savedAnexos, setSavedAnexos] = useState<Anexo[]>([])
  const manualFileInputRef = useRef<HTMLInputElement | null>(null)

  // Estado existente se for edição
  const [fechamentoExistente, setFechamentoExistente] = useState<Fechamento | null>(null)

  // Cálculos do Motor de Regras (calculados localmente em tempo real para UX instantânea)
  const [totalDia, setTotalDia] = useState(0)
  const [totalInformado, setTotalInformado] = useState(0)
  const [ticketMedio, setTicketMedio] = useState(0)
  const [valorGis, setValorGis] = useState<number | null>(null)
  const [sobraFalta, setSobraFalta] = useState(0)

  useEffect(() => {
    if (!lojaAtiva) return

    const carregarConfiguracoesLoja = async () => {
      try {
        setLoading(true)

        // 1. Carregar PDVs da loja
        const pdvs = await pb.collection('pdvs').getFullList<PDV>({
          filter: `loja_id = '${lojaAtiva.id}' && ativo = true`,
          sort: 'codigo',
        })
        setPdvsLoja(pdvs)
        if (pdvs.length > 0 && !pdvSelecionado) {
          setPdvSelecionado(pdvs[0].id)
        }

        // Fundo fixo somado dos PDVs
        const fundoTotal = pdvs.reduce((acc, p) => acc + (p.fundo_fixo || 0), 0)
        setFundoEsperadoTotal(fundoTotal)
        const initContagem: { [pdvId: string]: number } = {}
        pdvs.forEach((p) => {
          initContagem[p.id] = p.fundo_fixo || 0
        })
        setContagemPorPdv(initContagem)
        if (!id) {
          setFundoContado(fundoTotal)
        }

        // 2. Carregar Meios de Pagamento da Loja (normalizado)
        const meios = await pb.collection('loja_meios_pagamento').getFullList<LojaMeioPagamento>({
          filter: `loja_id = '${lojaAtiva.id}' && ativo = true`,
          expand: 'meio_pagamento_id',
          sort: 'meio_pagamento_id.categoria,meio_pagamento_id.nome',
        })
        setMeiosLoja(meios)

        // 3. Se for edição ou visualização de fechamento existente
        if (id) {
          const fech = await pb.collection('fechamentos').getOne<Fechamento>(id, {
            expand: 'loja_id,pdv_id',
          })
          setFechamentoExistente(fech)
          setDataFechamento(fech.data.split('T')[0])
          setPdvSelecionado(fech.pdv_id || '')
          setTickets(fech.quantidade_tickets || 0)
          setTotalPdv(fech.total_pdv || 0)
          setFundoContado(fech.fundo_contado || 0)
          if (fech.temperatura_loja != null) setTempLoja(String(fech.temperatura_loja))
          if (fech.temperatura_estoque != null) setTempEstoque(String(fech.temperatura_estoque))
          setObservacoes(fech.observacoes || '')
          setJustificativa(fech.justificativa || '')

          // Carregar itens do fechamento
          const itens = await pb.collection('fechamento_itens').getFullList<FechamentoItem>({
            filter: `fechamento_id = '${fech.id}'`,
          })
          const valoresMap: { [meioId: string]: number } = {}
          itens.forEach((it) => {
            valoresMap[it.meio_pagamento_id] = it.valor
          })
          setValoresMeios(valoresMap)

          // Carregar anexos existentes vinculados ao fechamento
          try {
            const anxList = await pb.collection('anexos').getFullList<Anexo>({
              filter: `entidade_tipo = 'fechamento' && entidade_id = '${fech.id}'`,
              sort: '-created',
            })
            setSavedAnexos(anxList)
          } catch (e) {
            console.warn('Erro ao carregar anexos:', e)
          }
        } else {
          // Inicializar valores zerados
          const initMap: { [meioId: string]: number } = {}
          meios.forEach((m) => {
            initMap[m.meio_pagamento_id] = 0
          })
          setValoresMeios(initMap)
        }
      } catch (err) {
        console.error('Erro ao carregar formulário de fechamento:', err)
        toast({
          title: 'Erro ao carregar dados',
          description: 'Não foi possível carregar as configurações desta loja.',
          variant: 'destructive',
        })
      } finally {
        setLoading(false)
      }
    }

    carregarConfiguracoesLoja()
  }, [lojaAtiva, id])

  // Recalcular Motor de Regras a cada alteração nos valores
  useEffect(() => {
    let diaTotal = 0
    let infTotal = 0

    meiosLoja.forEach((m) => {
      const val = Number(valoresMeios[m.meio_pagamento_id]) || 0
      infTotal += val
      if (m.compoe_venda !== false) {
        diaTotal += val
      }
    })

    setTotalDia(diaTotal)
    setTotalInformado(infTotal)

    // Ticket Médio R002
    const tm = tickets > 0 ? diaTotal / tickets : 0
    setTicketMedio(tm)

    // GIS R-GIS
    if (lojaAtiva?.percentual_gis) {
      setValorGis(diaTotal * lojaAtiva.percentual_gis)
    } else {
      setValorGis(null)
    }

    // Sobra / Falta R004
    setSobraFalta(fundoContado - fundoEsperadoTotal)
  }, [valoresMeios, meiosLoja, tickets, fundoContado, fundoEsperadoTotal, lojaAtiva])

  const handleMeioChange = (meioId: string, valStr: string) => {
    const val = parseFloat(valStr.replace(',', '.')) || 0
    setValoresMeios((prev) => ({ ...prev, [meioId]: val }))
  }

  // Recebe dados confirmados do modal de importação de arquivo Cacau
  const handleApplyParsedData = (data: {
    file: File
    itensValores: { [meioId: string]: number }
    totalPdv?: number
    tickets?: number
    fundoContado?: number
    dataSugerida?: string
    nomeArquivo: string
  }) => {
    // 1. Atualizar valores de meios de pagamento
    setValoresMeios((prev) => ({
      ...prev,
      ...data.itensValores,
    }))

    // 2. Atualizar totais e tickets se reconhecidos
    const reforcoVal = (data as any).reforcoIdentificado || 0
    if (reforcoVal > 0) {
      setReforcoInformativo(reforcoVal)
    }

    if (data.totalPdv !== undefined) {
      // Garante que o totalPdv no formulário nunca inclua o reforço
      setTotalPdv(data.totalPdv)
    }
    if (data.tickets !== undefined) {
      setTickets(data.tickets)
    }
    if (data.fundoContado !== undefined) {
      setFundoContado(data.fundoContado)
    }
    if ((data as any).sangriaCaixinhaIdentificada !== undefined) {
      setSangriaCaixinha((data as any).sangriaCaixinhaIdentificada)
    }
    if (data.dataSugerida && !id) {
      setDataFechamento(data.dataSugerida)
    }

    // 3. Adicionar arquivo à fila de anexos pendentes
    setPendingFiles((prev) => [
      ...prev,
      {
        file: data.file,
        descricao: `Planilha de Fechamento Diário da Loja (${data.nomeArquivo})`,
      },
    ])

    // 4. Exibir aviso linear pós-importação esclarecendo que dados estão em tela
    setAvisoImportacaoVisivel(true)
  }

  const handleAddManualAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPendingFiles((prev) => [
      ...prev,
      {
        file,
        descricao: `Comprovante / Anexo: ${file.name}`,
      },
    ])
    if (manualFileInputRef.current) {
      manualFileInputRef.current.value = ''
    }
    toast({
      title: 'Arquivo anexado!',
      description: `${file.name} será salvo junto ao fechamento.`,
    })
  }

  const handleRemovePendingFile = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleDeleteSavedAnexo = async (anexoId: string) => {
    if (!window.confirm('Deseja realmente excluir este anexo?')) return
    try {
      await pb.collection('anexos').delete(anexoId)
      setSavedAnexos((prev) => prev.filter((a) => a.id !== anexoId))
      toast({
        title: 'Anexo removido com sucesso!',
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao excluir anexo',
        description: e.message,
        variant: 'destructive',
      })
    }
  }

  const handleSalvar = async (enviar = false) => {
    if (!lojaAtiva) return

    // R005: Validações antes do envio
    if (enviar) {
      if (tickets === 0 && totalDia > 0) {
        const confirmZero = window.confirm(
          'Atenção: Há faturamento lançado mas a quantidade de tickets está 0. Deseja enviar mesmo assim?',
        )
        if (!confirmZero) return
      }
      if (totalPdv === 0 && totalDia > 0) {
        const confirmPdv = window.confirm(
          'Total do PDV está zerado. Deseja enviar o fechamento sem o total do PDV importado/digitado?',
        )
        if (!confirmPdv) return
      }
    }

    // Se estiver editando fechamento já enviado, exige justificativa R007
    if (
      fechamentoExistente &&
      fechamentoExistente.status !== 'Em preenchimento' &&
      !justificativa
    ) {
      toast({
        title: 'Justificativa obrigatória',
        description:
          'Fechamentos já enviados exigem preenchimento de justificativa para auditoria (R007).',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)

      const payload: Partial<Fechamento> = {
        loja_id: lojaAtiva.id,
        data: dataFechamento,
        pdv_id: pdvSelecionado || undefined,
        usuario_id: user?.id,
        status: enviar ? 'Enviado pela loja' : fechamentoExistente?.status || 'Em preenchimento',
        total_dia: Math.round(totalDia * 100) / 100,
        total_pdv: Math.round(totalPdv * 100) / 100,
        quantidade_tickets: tickets,
        ticket_medio: Math.round(ticketMedio * 100) / 100,
        valor_gis: valorGis != null ? Math.round(valorGis * 100) / 100 : undefined,
        temperatura_loja: tempLoja ? parseFloat(tempLoja) : undefined,
        temperatura_estoque: tempEstoque ? parseFloat(tempEstoque) : undefined,
        fundo_esperado: fundoEsperadoTotal,
        fundo_contado: fundoContado,
        sobra_falta: Math.round(sobraFalta * 100) / 100,
        observacoes,
        justificativa: justificativa || undefined,
      }

      let fechRecord: Fechamento

      if (fechamentoExistente) {
        fechRecord = await pb
          .collection('fechamentos')
          .update<Fechamento>(fechamentoExistente.id, payload)
      } else {
        fechRecord = await pb.collection('fechamentos').create<Fechamento>(payload)
      }

      // Salvar os itens de pagamento relacionados (normalização)
      for (const m of meiosLoja) {
        const meioId = m.meio_pagamento_id
        const valor = Number(valoresMeios[meioId]) || 0

        // Verificar se item já existe
        try {
          const itemExistente = await pb
            .collection('fechamento_itens')
            .getFirstListItem<FechamentoItem>(
              `fechamento_id = '${fechRecord.id}' && meio_pagamento_id = '${meioId}'`,
            )
          await pb.collection('fechamento_itens').update(itemExistente.id, { valor })
        } catch (_) {
          if (valor > 0) {
            await pb.collection('fechamento_itens').create({
              fechamento_id: fechRecord.id,
              meio_pagamento_id: meioId,
              valor,
            })
          }
        }
      }

      // Salvar arquivos pendentes na coleção 'anexos' vinculados a este fechamento
      if (pendingFiles.length > 0) {
        for (const item of pendingFiles) {
          try {
            const formData = new FormData()
            formData.append('entidade_tipo', 'fechamento')
            formData.append('entidade_id', fechRecord.id)
            formData.append('arquivo', item.file)
            formData.append('descricao', item.descricao || item.file.name)
            await pb.collection('anexos').create(formData)
          } catch (anxErr) {
            console.error('Erro ao salvar anexo de fechamento:', anxErr)
          }
        }
      }

      // 1. Criar movimento de caixinha se sangria para caixinha informada
      if (sangriaCaixinha > 0) {
        try {
          await pb.collection('caixinha_movimentos').create({
            loja_id: lojaAtiva.id,
            tipo: 'Entrada',
            valor: sangriaCaixinha,
            descricao: `Sangria do caixa para alimentação de caixinha - Fechamento ${dataFechamento}`,
            fechamento_id: fechRecord.id,
          })
        } catch (caixErr) {
          console.warn('Erro ao gerar movimento de caixinha da sangria:', caixErr)
        }
      }

      // 2. Se enviou pela loja, checar divergências de fundo fixo por PDV (> R$ 1,00)
      if (enviar) {
        for (const p of pdvsLoja) {
          const fixo = p.fundo_fixo || 0
          if (fixo > 0) {
            const contado = contagemPorPdv[p.id] ?? fixo
            const diff = Math.abs(contado - fixo)
            if (diff > 1.0) {
              try {
                await pb.collection('ocorrencias').create({
                  loja_id: lojaAtiva.id,
                  tipo: 'Divergência de fundo de troco',
                  categoria: 'Caixa',
                  prioridade: 'Média',
                  origem: 'Automática',
                  valor: diff,
                  descricao: `Divergência de fundo de troco no PDV ${p.codigo}: Fixo R$ ${fixo.toFixed(2)} vs Contado R$ ${contado.toFixed(2)} (dif: R$ ${(contado - fixo).toFixed(2)}) em ${dataFechamento}`,
                  status: 'Aberta',
                  fechamento_id: fechRecord.id,
                })
              } catch (ocFundoErr) {
                console.warn('Erro ao criar ocorrência de divergência de fundo:', ocFundoErr)
              }
            }
          }
        }
      }

      // Se enviou pela loja, criar ocorrência automática se houver sobra/falta de caixa R004
      if (enviar && Math.abs(sobraFalta) > 0.1) {
        try {
          await pb.collection('ocorrencias').create({
            loja_id: lojaAtiva.id,
            tipo: sobraFalta > 0 ? 'Sobra de caixa' : 'Falta de caixa',
            categoria: 'Caixa',
            prioridade: 'Alta',
            origem: 'Automática',
            valor: Math.abs(sobraFalta),
            descricao: `${sobraFalta > 0 ? 'Sobra' : 'Falta'} de R$ ${Math.abs(sobraFalta).toFixed(2)} no fechamento da data ${dataFechamento}`,
            status: 'Aberta',
            fechamento_id: fechRecord.id,
          })
        } catch (e) {
          console.warn('Ocorrência de caixa já registrada ou erro:', e)
        }
      }

      // Registrar auditoria se alteração posterior R007
      if (fechamentoExistente && fechamentoExistente.status !== 'Em preenchimento') {
        try {
          await pb.collection('auditoria').create({
            usuario_id: user?.id,
            entidade: 'fechamentos',
            registro_id: fechRecord.id,
            campo: 'revisão_fechamento',
            valor_anterior: `Total: ${fechamentoExistente.total_dia}`,
            valor_novo: `Total: ${fechRecord.total_dia}`,
            justificativa: justificativa || 'Correção autorizada',
          })
        } catch {
          /* intentionally ignored */
        }
      }

      toast({
        title: enviar ? 'Fechamento enviado com sucesso!' : 'Rascunho salvo!',
        description: enviar
          ? 'O fechamento foi submetido e está aguardando conferência financeira.'
          : 'Os dados foram salvos e podem ser continuados a qualquer momento.',
      })

      navigate(`/fechamento/${fechRecord.id}`)
    } catch (err: any) {
      console.error('Erro ao salvar fechamento:', err)
      toast({
        title: 'Erro ao salvar',
        description:
          err.message ||
          'Verifique se já não existe um fechamento registrado para esta mesma data.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500 text-xs">
        Carregando estrutura e meios de pagamento da loja...
      </div>
    )
  }

  const isReadOnly = fechamentoExistente && fechamentoExistente.status === 'Aprovado' && !canCorrect

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20">
      {/* Top Header & Context */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="text-slate-600">
            <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
          </Button>
          <div>
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-amber-600" />
              {id ? `Fechamento: ${dataFechamento}` : 'Novo Fechamento Diário'}
            </h1>
            <p className="text-xs text-slate-500">
              {lojaAtiva?.codigo} • {lojaAtiva?.nome} ({lojaAtiva?.segmento})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {fechamentoExistente && (
            <Badge className="text-xs">Status: {fechamentoExistente.status}</Badge>
          )}

          {!isReadOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportModalOpen(true)}
              className="bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 text-xs h-8 flex items-center gap-1.5 shadow-sm"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700" />
              Importar Fechamento Diário
            </Button>
          )}
        </div>
      </div>

      {/* Aviso linear claro pós-importação sobre persistência */}
      {avisoImportacaoVisivel && (
        <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg text-amber-950 text-xs flex items-start justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-900">
                Os dados estão preenchidos na tela — clique em "Salvar Rascunho" para guardar ou
                "Enviar para Conferência" para concluir.
              </p>
              <p className="text-[11px] text-amber-800/90 mt-0.5">
                A importação da planilha carrega os valores em memória para sua conferência. A
                gravação oficial no banco só ocorre após o clique em um dos botões de salvamento
                abaixo.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAvisoImportacaoVisivel(false)}
            className="text-amber-800 hover:text-amber-950 text-xs h-6 px-2"
          >
            Entendido
          </Button>
        </div>
      )}

      {/* Alerta de Edição Pós-Envio */}
      {fechamentoExistente && fechamentoExistente.status !== 'Em preenchimento' && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Modo de Correção Auditado (R007):</strong> Este fechamento já foi
            enviado/processado. Toda alteração salvará o valor anterior, novo valor e a
            justificativa fornecida na trilha de auditoria.
          </div>
        </div>
      )}

      {/* Grid Dados Iniciais e Resumo Operacional */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Coluna 1 e 2: Formulário Operacional */}
        <div className="md:col-span-2 space-y-6">
          {/* Banner de Importação Rápida de Fechamento Diário */}
          {!isReadOnly && (
            <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-800 text-white flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    Importar Fechamento Diário
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Formatos aceitos: .xlsx multi-aba ou .csv de fechamento diário de loja.
                    Pré-preenche automaticamente tickets, total de vendas e formas de pagamento. O
                    arquivo original será registrado como anexo oficial.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-3 shrink-0 shadow-sm font-medium w-full sm:w-auto"
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                Importar Fechamento
              </Button>
            </div>
          )}

          {/* Seção 1: Dados Gerais e PDV */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                1. Informações Básicas do Turno
              </CardTitle>
              {!isReadOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setImportModalOpen(true)}
                  className="text-amber-800 text-[11px] h-6 px-2 hover:bg-amber-50"
                >
                  <Paperclip className="w-3 h-3 mr-1" />
                  Importar arquivo de fechamento
                </Button>
              )}
            </CardHeader>{' '}
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Data do Fechamento</label>
                <Input
                  type="date"
                  value={dataFechamento}
                  disabled={Boolean(id)}
                  onChange={(e) => setDataFechamento(e.target.value)}
                  className="text-xs h-8 bg-slate-50"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">PDV Responsável</label>
                <select
                  value={pdvSelecionado}
                  onChange={(e) => setPdvSelecionado(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full text-xs h-8 px-2 rounded-md border border-slate-200 bg-white"
                >
                  {pdvsLoja.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigo} ({p.fornecedor})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Qtd. de Tickets</label>
                <Input
                  type="number"
                  min="0"
                  value={tickets}
                  disabled={isReadOnly}
                  onChange={(e) => setTickets(parseInt(e.target.value) || 0)}
                  placeholder="0"
                  className="text-xs h-8"
                  required
                />
              </div>

              <div className="sm:col-span-3 space-y-1 pt-1">
                <label className="text-xs font-medium text-slate-700">
                  Total de Vendas no PDV (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={totalPdv}
                  disabled={isReadOnly}
                  onChange={(e) => setTotalPdv(parseFloat(e.target.value) || 0)}
                  placeholder="0,00"
                  className="text-xs h-8 font-semibold text-slate-800"
                />
                <span className="text-[10px] text-slate-400">
                  Total obtido do relatório de vendas do PDV (usado na conciliação R003)
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Seção 2: Meios de Pagamento Dinâmicos da Loja */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  2. Meios de Pagamento ({meiosLoja.length} ativos)
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Informe os valores apurados nas maquinetas, TEF, dinheiro e comprovantes
                </CardDescription>
              </div>
              <Badge variant="outline" className="text-xs font-mono bg-slate-50">
                Soma: {formatBRL(totalInformado)}
              </Badge>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {meiosLoja.map((m) => {
                  const meioInfo = m.expand?.meio_pagamento_id
                  const valorAtual = valoresMeios[m.meio_pagamento_id] || ''
                  const compoe = m.compoe_venda !== false

                  return (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-lg border transition-colors ${
                        compoe
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-50/70 border-dashed border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-800 truncate pr-2">
                          {meioInfo?.nome}
                        </label>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            compoe
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {compoe ? 'Venda' : 'Não compõe'}
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-medium">
                          R$
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          disabled={isReadOnly}
                          value={valorAtual}
                          onChange={(e) => handleMeioChange(m.meio_pagamento_id, e.target.value)}
                          placeholder="0,00"
                          className="pl-8 text-xs h-8 font-semibold text-slate-900"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Bloco Informativo de Reforço de Caixa / Fundo de Troco */}
          {reforcoInformativo > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div className="font-bold text-slate-800 flex items-center justify-between">
                <span>Fundo de Troco em PDVs (Informativo)</span>
                <span className="font-mono text-slate-900 font-bold">
                  {formatBRL(reforcoInformativo)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Reforço de caixa / fundo de troco identificado na importação. Não compõe o
                faturamento de vendas do dia e não gera lançamento de caixinha.
              </p>
            </div>
          )}

          {/* Sangria para caixinha */}
          <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-lg text-xs flex items-center justify-between gap-3">
            <div>
              <span className="font-bold text-amber-950 block">Sangria para Caixinha</span>
              <span className="text-[11px] text-amber-800/80">
                Alimentação de despesas miúdas. Reduz o dinheiro em espécie a recolher, sem abater o
                faturamento de vendas.
              </span>
            </div>
            <div className="w-36 shrink-0">
              <Input
                type="number"
                step="0.01"
                disabled={isReadOnly}
                value={sangriaCaixinha || ''}
                onChange={(e) => setSangriaCaixinha(parseFloat(e.target.value) || 0)}
                placeholder="0,00"
                className="h-8 text-xs font-mono font-bold text-right"
              />
            </div>
          </div>

          {/* Seção 3: Conferência do Fundo de Troco Fixo por PDV */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  3. Conferência do Fundo de Troco por PDV
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Comparação Fixo × Contado por PDV. Divergências acima de R$ 1,00 geram ocorrência
                  automática.
                </CardDescription>
              </div>
              <div className="text-xs text-slate-700">
                Total Loja:{' '}
                <span className="font-mono font-bold text-slate-900">
                  {formatBRL(fundoContado)}
                </span>{' '}
                / {formatBRL(fundoEsperadoTotal)}
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-2">PDV</th>
                      <th className="p-2 text-right">Fundo Fixo</th>
                      <th className="p-2 text-right">Contado (R$)</th>
                      <th className="p-2 text-right">Diferença</th>
                      <th className="p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pdvsLoja.map((p) => {
                      const fixo = p.fundo_fixo || 0
                      const contado = contagemPorPdv[p.id] ?? fixo
                      const diff = contado - fixo
                      const semFundo = fixo === 0

                      return (
                        <tr key={p.id}>
                          <td className="p-2 font-bold text-slate-800">
                            {p.codigo}
                            {p.fornecedor && (
                              <span className="text-[10px] text-slate-400 font-normal ml-1">
                                ({p.fornecedor})
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-right font-mono text-slate-700">
                            {semFundo ? '-' : formatBRL(fixo)}
                          </td>
                          <td className="p-2 text-right">
                            {semFundo ? (
                              <span className="text-slate-400 text-[11px] italic">sem fundo</span>
                            ) : (
                              <Input
                                type="number"
                                step="0.01"
                                disabled={isReadOnly}
                                value={contado}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0
                                  setContagemPorPdv((prev) => {
                                    const next = { ...prev, [p.id]: val }
                                    const sum = pdvsLoja.reduce(
                                      (acc, curr) =>
                                        acc + (next[curr.id] ?? (curr.fundo_fixo || 0)),
                                      0,
                                    )
                                    setFundoContado(sum)
                                    return next
                                  })
                                }}
                                className="w-24 h-7 text-xs font-mono font-semibold text-right inline-block"
                              />
                            )}
                          </td>
                          <td className="p-2 text-right font-mono">
                            {semFundo ? (
                              '-'
                            ) : (
                              <span
                                className={
                                  Math.abs(diff) > 1
                                    ? diff > 0
                                      ? 'text-emerald-700 font-semibold'
                                      : 'text-red-700 font-semibold'
                                    : 'text-slate-600'
                                }
                              >
                                {diff > 0 ? `+${formatBRL(diff)}` : formatBRL(diff)}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-center text-[11px]">
                            {semFundo ? (
                              <span className="text-slate-400">Dispensado</span>
                            ) : Math.abs(diff) <= 1 ? (
                              <span className="text-emerald-700">Conferido</span>
                            ) : (
                              <span className="text-red-700 font-medium">Divergente</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Seção 4: Regras Especiais (Temperatura para lojas de chocolate) */}
          {lojaAtiva.modulo_telemetria && (
            <Card className="border-amber-200 bg-amber-50/20 shadow-sm">
              <CardHeader className="p-4 pb-2 border-b border-amber-100">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <Thermometer className="w-4 h-4 text-amber-700" />
                  Controle de Temperatura Obrigatório (T01 - T05)
                </CardTitle>
                <CardDescription className="text-[11px] text-amber-800/80">
                  Faixa normal: 22,0°C a 24,8°C. Fora desta faixa registrará irregularidade
                  operacional.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Temp. Máxima da Loja (°C)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    disabled={isReadOnly}
                    value={tempLoja}
                    onChange={(e) => setTempLoja(e.target.value)}
                    placeholder="Ex: 23.5"
                    className="text-xs h-8 bg-white"
                  />
                  {tempLoja && (
                    <span
                      className={`text-[10px] font-semibold ${
                        parseFloat(tempLoja) >= 22 && parseFloat(tempLoja) <= 24.8
                          ? 'text-emerald-600'
                          : 'text-red-600'
                      }`}
                    >
                      {parseFloat(tempLoja) >= 22 && parseFloat(tempLoja) <= 24.8
                        ? '✓ Faixa Normal'
                        : '⚠ Irregular'}
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Temp. Máxima do Estoque (°C)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    disabled={isReadOnly}
                    value={tempEstoque}
                    onChange={(e) => setTempEstoque(e.target.value)}
                    placeholder="Ex: 22.8"
                    className="text-xs h-8 bg-white"
                  />
                  {tempEstoque && (
                    <span
                      className={`text-[10px] font-semibold ${
                        parseFloat(tempEstoque) >= 22 && parseFloat(tempEstoque) <= 24.8
                          ? 'text-emerald-600'
                          : 'text-red-600'
                      }`}
                    >
                      {parseFloat(tempEstoque) >= 22 && parseFloat(tempEstoque) <= 24.8
                        ? '✓ Faixa Normal'
                        : '⚠ Irregular'}
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Observações & Justificativa */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Observações do Fechamento
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <textarea
                value={observacoes}
                disabled={isReadOnly}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Insira detalhes adicionais sobre o turno ou ocorrências..."
                rows={2}
                className="w-full text-xs p-2.5 rounded-md border border-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />

              {fechamentoExistente && fechamentoExistente.status !== 'Em preenchimento' && (
                <div className="space-y-1 pt-2">
                  <label className="text-xs font-bold text-red-700 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Justificativa da Alteração (Obrigatória
                    para auditoria)
                  </label>
                  <Input
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                    placeholder="Descreva o motivo da correção deste fechamento..."
                    className="text-xs h-8 border-red-300 bg-red-50/20"
                    required
                  />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Seção 5: Gestão de Anexos do Fechamento */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-amber-600" />
                  Anexos e Comprovantes do Fechamento ({savedAnexos.length + pendingFiles.length})
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Planilhas das lojas, cupons fiscais, borderôs e relatórios vinculados à entidade
                  de fechamento
                </CardDescription>
              </div>

              {!isReadOnly && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => manualFileInputRef.current?.click()}
                    className="text-xs h-7 px-2.5 text-slate-700"
                  >
                    <Paperclip className="w-3 h-3 mr-1" />
                    Anexar Arquivo
                  </Button>
                  <input
                    ref={manualFileInputRef}
                    type="file"
                    onChange={handleAddManualAttachment}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setImportModalOpen(true)}
                    className="text-xs h-7 px-2.5 bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                  >
                    <FileSpreadsheet className="w-3 h-3 mr-1" />
                    Importar Planilha
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="p-4 space-y-2">
              {/* Arquivos Já Salvos no Banco */}
              {savedAnexos.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    Anexos Registrados no Sistema
                  </span>
                  {savedAnexos.map((anx) => (
                    <div
                      key={anx.id}
                      className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                        <div className="truncate">
                          <p className="font-semibold text-slate-800 truncate">
                            {anx.descricao || anx.arquivo}
                          </p>
                          <span className="text-[10px] text-slate-400">
                            Enviado em {new Date(anx.created).toLocaleString('pt-BR')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={pb.files.getUrl(anx as any, anx.arquivo)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-100/60 hover:bg-amber-200 px-2 py-1 rounded"
                        >
                          <Download className="w-3 h-3" />
                          Baixar
                        </a>
                        {!isReadOnly && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteSavedAnexo(anx.id)}
                            className="text-slate-400 hover:text-red-600 h-7 w-7 p-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Arquivos Pendentes de Envio nesta sessão */}
              {pendingFiles.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-bold uppercase text-amber-600 tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Novos Anexos a Serem Salvos ({pendingFiles.length})
                  </span>
                  {pendingFiles.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 bg-amber-50/60 border border-amber-200 rounded-lg flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                        <div className="truncate">
                          <p className="font-semibold text-slate-800 truncate">
                            {item.descricao || item.file.name}
                          </p>
                          <span className="text-[10px] text-slate-500">
                            {item.file.name} ({(item.file.size / 1024).toFixed(1)} KB)
                          </span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemovePendingFile(idx)}
                        className="text-slate-400 hover:text-red-600 h-7 w-7 p-0 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {savedAnexos.length === 0 && pendingFiles.length === 0 && (
                <div className="text-center py-5 border border-dashed border-slate-200 rounded-lg text-slate-400 space-y-1">
                  <Paperclip className="w-5 h-5 mx-auto text-slate-300" />
                  <p className="text-xs">Nenhum anexo associado a este fechamento.</p>
                  <p className="text-[11px] text-slate-400">
                    Use o botão "Importar Planilha" acima para carregar o arquivo diário da loja.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Coluna 3: Painel Lateral com Indicadores do Motor de Regras (Tempo Real) */}
        <div className="space-y-4">
          <Card className="border-amber-200/80 bg-white shadow-md sticky top-20">
            <CardHeader className="p-4 pb-3 bg-amber-950/5 border-b border-amber-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                Motor de Regras (Cálculo Automático)
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-3 text-xs">
              <div className="space-y-1 pb-2 border-b border-slate-100">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Total do Dia (R001)
                </span>
                <div className="text-2xl font-bold text-slate-900">{formatBRL(totalDia)}</div>
                <p className="text-[10px] text-slate-500">
                  Soma de {meiosLoja.filter((m) => m.compoe_venda !== false).length} meios
                  configurados que compõem venda
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-100">
                <div>
                  <span className="text-[10px] text-slate-400 block font-medium">
                    Ticket Médio (R002)
                  </span>
                  <strong className="text-sm text-slate-800">{formatBRL(ticketMedio)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-medium">Tickets</span>
                  <strong className="text-sm text-slate-800">{tickets}</strong>
                </div>
              </div>

              {valorGis != null && (
                <div className="pb-2 border-b border-slate-100">
                  <span className="text-[10px] text-slate-400 block font-medium">
                    GIS ({lojaAtiva.percentual_gis ? lojaAtiva.percentual_gis * 100 : 70}%)
                  </span>
                  <strong className="text-sm text-slate-800">{formatBRL(valorGis)}</strong>
                </div>
              )}

              <div className="space-y-1 pb-2 border-b border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">
                  Sobra / Falta de Caixa (R004)
                </span>
                <div
                  className={`text-base font-bold ${sobraFalta < 0 ? 'text-red-600' : sobraFalta > 0 ? 'text-emerald-600' : 'text-slate-800'}`}
                >
                  {sobraFalta < 0
                    ? `Falta: ${formatBRL(Math.abs(sobraFalta))}`
                    : sobraFalta > 0
                      ? `Sobra: ${formatBRL(sobraFalta)}`
                      : 'R$ 0,00 (Exato)'}
                </div>
                {Math.abs(sobraFalta) > 0.1 && (
                  <p className="text-[10px] text-amber-700 bg-amber-50 p-1.5 rounded">
                    ⚠ Fora da tolerância de R$ 0,10. Gerará ocorrência automática ao enviar.
                  </p>
                )}
              </div>

              <div className="space-y-1 pb-2">
                <span className="text-[10px] text-slate-400 block font-medium">
                  Divergência PDV x Fechamento (R003)
                </span>
                <div className="text-xs font-semibold text-slate-800">
                  Diferença: {formatBRL(totalDia - totalPdv)}
                </div>
                {Math.abs(totalDia - totalPdv) > 1.0 && (
                  <p className="text-[10px] text-red-700 bg-red-50 p-1.5 rounded">
                    ⚠ Acima da tolerância de R$ 1,00. Status resultará em Divergência.
                  </p>
                )}
              </div>

              {/* Botões de Ação */}
              <div className="pt-3 space-y-2">
                {!isReadOnly && (
                  <>
                    <Button
                      onClick={() => handleSalvar(false)}
                      disabled={saving}
                      variant="outline"
                      className="w-full text-xs h-9 justify-center"
                    >
                      <Save className="w-3.5 h-3.5 mr-1.5" />
                      Salvar Rascunho
                    </Button>

                    <Button
                      onClick={() => handleSalvar(true)}
                      disabled={saving}
                      className="w-full bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs h-9 justify-center shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5 mr-1.5" />
                      Enviar para Conferência
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Importação com Prévia Tolerante */}
      <ImportPreviewModal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        meiosLoja={meiosLoja.map((m) => ({
          id: m.meio_pagamento_id,
          nome: m.expand?.meio_pagamento_id?.nome || 'Meio sem nome',
          categoria: m.expand?.meio_pagamento_id?.categoria,
          adquirente: m.adquirente,
        }))}
        onApplyParsedData={handleApplyParsedData}
      />
    </div>
  )
}
export default FechamentoForm
