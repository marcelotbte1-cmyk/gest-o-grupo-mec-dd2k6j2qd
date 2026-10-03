import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  Thermometer,
  User,
  Calendar,
  Save,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  ArrowRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const FechamentoForm: React.FC = () => {
  const { lojaAtiva, user, isAdmin, can } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [dataFechamento, setDataFechamento] = useState<string>(
    new Date().toISOString().split('T')[0],
  )
  const [responsavelNome, setResponsavelNome] = useState<string>('')
  const [tempLoja, setTempLoja] = useState<string>('')
  const [tempEstoque, setTempEstoque] = useState<string>('')
  const [observacoes, setObservacoes] = useState<string>('')

  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [fechamentoExistente, setFechamentoExistente] = useState<any | null>(null)
  const [sucessoSalvo, setSucessoSalvo] = useState(false)

  // Ao alterar loja ou data, busca se o dia já foi importado pelo Master Retail ou já existe
  useEffect(() => {
    if (!lojaAtiva?.id || !dataFechamento) return

    let cancelado = false
    const carregarFechamentoDia = async () => {
      try {
        setLoading(true)
        const records = await pb.collection('fechamentos').getFullList({
          filter: `loja_id = '${lojaAtiva.id}' && data ~ '${dataFechamento}'`,
          limit: 1,
        })

        if (!cancelado) {
          if (records.length > 0) {
            const rec = records[0]
            setFechamentoExistente(rec)
            setResponsavelNome(rec.responsavel_nome || user?.name || '')
            setTempLoja(rec.temperatura_loja ? String(rec.temperatura_loja) : '')
            setTempEstoque(rec.temperatura_estoque ? String(rec.temperatura_estoque) : '')
            setObservacoes(rec.observacoes || '')
          } else {
            setFechamentoExistente(null)
            setResponsavelNome(user?.name || '')
            setTempLoja('')
            setTempEstoque('')
            setObservacoes('')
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
  }, [lojaAtiva?.id, dataFechamento, user?.name])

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
        description: 'Digite o nome do responsável pelo fechamento do dia.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)
      const dataIso = `${dataFechamento} 00:00:00.000Z`
      const tLojaNum = tempLoja ? parseFloat(tempLoja.replace(',', '.')) : 0
      const tEstoqueNum = tempEstoque ? parseFloat(tempEstoque.replace(',', '.')) : 0

      const payload: Record<string, any> = {
        responsavel_nome: responsavelNome.trim(),
        temperatura_loja: tLojaNum,
        temperatura_estoque: tEstoqueNum,
        observacoes: observacoes.trim(),
      }

      if (fechamentoExistente) {
        // Atualiza o fechamento existente
        await pb.collection('fechamentos').update(fechamentoExistente.id, payload)
      } else {
        // Cria um pré-fechamento com os dados da loja aguardando a importação do relatório Master Retail
        payload.loja_id = lojaAtiva.id
        payload.data = dataIso
        payload.usuario_id = user?.id
        payload.status = 'Em preenchimento'
        payload.total_dia = 0
        payload.total_pdv = 0
        payload.status_conciliacao_texto =
          'Informações da loja registradas (aguardando relatório Master Retail)'
        await pb.collection('fechamentos').create(payload)
      }

      setSucessoSalvo(true)
      toast({
        title: 'Dados registrados com sucesso!',
        description: `Informações de fechamento do dia ${dataFechamento} foram salvas.`,
      })
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Não foi possível salvar os dados.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <User className="w-5 h-5 text-amber-600" />
            Registro Diário da Loja • Fechamento
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lojaAtiva
              ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}`
              : 'Nenhuma loja ativa selecionada'}
          </p>
        </div>

        {(isAdmin || can('fechamentos', 'visualizar')) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/fechamento-auditoria')}
            className="text-xs text-amber-800 border-amber-300 bg-amber-50/50 hover:bg-amber-100"
          >
            Ir para Auditoria Financeira <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        )}
      </div>

      {/* Regra de Negócio Explicativa */}
      <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 text-xs text-amber-950 space-y-1">
        <p className="font-semibold flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-amber-700" />
          Novo Modelo Cacau Show: Fonte Única Master Retail
        </p>
        <p className="text-amber-900/90 leading-relaxed text-[11px]">
          A loja não precisa mais digitar valores de vendas, tickets ou cartões. O faturamento e
          meios de pagamento vêm diretamente da importação do relatório da retaguarda Master Retail.
          A loja lança apenas o responsável e as temperaturas máximas observadas no dia.
        </p>
      </div>

      {/* Status da importação do Master Retail para o dia */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-slate-500" />
            Situação do Relatório do Dia ({dataFechamento})
          </CardTitle>
          <span className="text-[11px] text-slate-500 font-mono">
            {fechamentoExistente
              ? fechamentoExistente.status_conciliacao_texto || fechamentoExistente.status
              : 'Sem relatório importado'}
          </span>
        </CardHeader>
        <CardContent className="p-4 text-xs">
          {loading ? (
            <div className="text-slate-400 py-2">Consultando dados do dia...</div>
          ) : fechamentoExistente && fechamentoExistente.total_dia > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Relatório Master Retail importado para este dia: faturamento total de{' '}
                  <strong>
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                      fechamentoExistente.total_dia,
                    )}
                  </strong>
                  .
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                O financeiro auditará a conciliação das bandeiras, envelope e depósito bancário.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-600">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Nenhum relatório Master Retail foi importado ainda para este dia. O financeiro fará
                o upload do arquivo consolidado.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Formulário Mínimo da Loja */}
      <form onSubmit={handleSalvar}>
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-3 border-b border-slate-100">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Dados Complementares da Loja
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Preenchimento rápido pelo operador ou gerente no encerramento do dia
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 space-y-4 text-xs">
            {/* Linha 1: Data e Responsável */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  Data do Fechamento
                </label>
                <Input
                  type="date"
                  value={dataFechamento}
                  onChange={(e) => {
                    setDataFechamento(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  required
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  Responsável pelo Fechamento
                </label>
                <Input
                  type="text"
                  placeholder="Nome do operador / gerente"
                  value={responsavelNome}
                  onChange={(e) => {
                    setResponsavelNome(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  required
                  className="text-xs h-9"
                />
              </div>
            </div>

            {/* Linha 2: Temperaturas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                  Temperatura Máxima da Loja (°C)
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
                  className="text-xs h-9 font-mono"
                />
                <span className="text-[10px] text-slate-400">
                  Ideal para chocolates finos: até 24.8°C
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-blue-600" />
                  Temperatura Máxima do Estoque (°C)
                </label>
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Ex: 22.0"
                  value={tempEstoque}
                  onChange={(e) => {
                    setTempEstoque(e.target.value)
                    setSucessoSalvo(false)
                  }}
                  className="text-xs h-9 font-mono"
                />
                <span className="text-[10px] text-slate-400">
                  Monitoramento diário para conservação
                </span>
              </div>
            </div>

            {/* Linha 3: Observações do dia */}
            <div className="space-y-1.5 pt-2">
              <label className="font-semibold text-slate-700">
                Observações do Fechamento (opcional)
              </label>
              <textarea
                value={observacoes}
                onChange={(e) => {
                  setObservacoes(e.target.value)
                  setSucessoSalvo(false)
                }}
                placeholder="Alguma ocorrência particular, falta de energia, troca de turno..."
                rows={3}
                className="w-full text-xs p-2 rounded-md border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
              />
            </div>

            {sucessoSalvo && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Registro do dia <strong>{dataFechamento}</strong> salvo com sucesso! Os dados já
                  estão disponíveis para a auditoria do financeiro.
                </span>
              </div>
            )}

            <div className="pt-3 flex items-center justify-end gap-3">
              <Button
                type="submit"
                disabled={salvando}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 px-5 font-semibold"
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                {salvando ? 'Salvando dados...' : 'Salvar Registro do Dia'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  )
}

export default FechamentoForm
