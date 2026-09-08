import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Meta, Fechamento } from '@/types'
import { Target, Plus, TrendingUp, CheckCircle, Percent, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

export const Metas: React.FC = () => {
  const { lojaAtiva, canConfigure } = useAuth()
  const [metas, setMetas] = useState<Meta[]>([])
  const [loading, setLoading] = useState(true)
  const [realizadoAcumulado, setRealizadoAcumulado] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)

  // Form
  const [nomeMeta, setNomeMeta] = useState('Meta MEC')
  const [periodo, setPeriodo] = useState(new Date().toISOString().substring(0, 7))
  const [valorMeta, setValorMeta] = useState<number>(0)
  const [tipoRegra, setTipoRegra] = useState<Meta['tipo_regra']>('crescimento_ano_anterior')
  const [percentualEscolhido, setPercentualEscolhido] = useState<number>(10)
  const [saving, setSaving] = useState(false)

  const { toast } = useToast()

  const carregarMetasERealizado = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)

      // 1. Metas do período da loja
      const res = await pb.collection('metas').getFullList<Meta>({
        filter: `loja_id = '${lojaAtiva.id}' && periodo = '${periodo}'`,
        sort: 'nome',
      })
      setMetas(res)

      // 2. Realizado acumulado do período através dos fechamentos
      const fechamentosMes = await pb.collection('fechamentos').getFullList<Fechamento>({
        filter: `loja_id = '${lojaAtiva.id}' && data >= '${periodo}-01' && data <= '${periodo}-31'`,
      })

      const totalAcum = fechamentosMes.reduce((acc, f) => acc + (f.total_dia || 0), 0)
      setRealizadoAcumulado(totalAcum)
    } catch (err) {
      console.error('Erro ao carregar metas:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarMetasERealizado()
  }, [lojaAtiva, periodo])

  const handleSalvarMeta = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lojaAtiva || !valorMeta) return

    try {
      setSaving(true)
      await pb.collection('metas').create({
        loja_id: lojaAtiva.id,
        nome: nomeMeta,
        periodo,
        valor_meta: valorMeta,
        tipo_regra: tipoRegra,
        percentual_min: percentualEscolhido,
        status: 'Ativa',
        responsavel: 'Marcelo',
      })

      // Se for Meta 1 e a loja tiver Ponto de Equilíbrio (PE01-PE04), gerar meta automática de 95%
      if (
        nomeMeta === 'Meta 1' &&
        ['Loja 03', 'Loja 04', 'Loja 09', 'Loja 10'].includes(lojaAtiva.codigo)
      ) {
        await pb.collection('metas').create({
          loja_id: lojaAtiva.id,
          nome: 'Ponto de equilíbrio',
          periodo,
          valor_meta: Math.round(valorMeta * 0.95 * 100) / 100,
          tipo_regra: 'ponto_equilibrio',
          status: 'Ativa',
          responsavel: 'Marcelo',
        })
      }

      toast({
        title: 'Meta cadastrada com sucesso!',
        description: `${nomeMeta} de ${formatBRL(valorMeta)} publicada para ${periodo}.`,
      })

      setModalOpen(false)
      setValorMeta(0)
      await carregarMetasERealizado()
    } catch (err: any) {
      toast({
        title: 'Erro ao cadastrar meta',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Target className="w-6 h-6 text-amber-600" />
            Metas e Indicadores Comerciais
          </h1>
          <p className="text-xs text-slate-500">
            {lojaAtiva?.codigo} • {lojaAtiva?.nome} — Acompanhamento de metas mensais e Ponto de
            Equilíbrio (R015, M01-M26)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="month"
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            className="w-36 text-xs h-9 bg-white"
          />
          {canConfigure && (
            <Button
              onClick={() => setModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1.5" /> Nova Meta
            </Button>
          )}
        </div>
      </div>

      {/* Card Destaque Faturamento Acumulado no Mês */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Realizado Acumulado no Período ({periodo})
          </span>
          <div className="text-2xl font-bold text-slate-900">{formatBRL(realizadoAcumulado)}</div>
          <span className="text-xs text-slate-500">
            Soma de todos os fechamentos submetidos neste mês
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="bg-amber-50 text-amber-900 border-amber-200">
            {lojaAtiva?.segmento}
          </Badge>
        </div>
      </div>

      {/* Grid de Metas do Mês com % de Atingimento R015 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full p-8 text-center text-slate-400 text-xs">
            Carregando metas...
          </div>
        ) : metas.length === 0 ? (
          <div className="col-span-full p-8 text-center text-slate-400 text-xs bg-white rounded-lg border border-slate-200">
            Nenhuma meta cadastrada para o mês selecionado ({periodo}).
          </div>
        ) : (
          metas.map((m) => {
            const atingimento = m.valor_meta > 0 ? (realizadoAcumulado / m.valor_meta) * 100 : 0
            const atingiu = atingimento >= 100

            return (
              <Card key={m.id} className="border-slate-200 shadow-sm">
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      {m.nome}
                    </CardTitle>
                    <Badge
                      variant={atingiu ? 'default' : 'outline'}
                      className={atingiu ? 'bg-emerald-600 text-white' : 'text-slate-600'}
                    >
                      {atingiu ? 'Atingida ✓' : `${Math.round(atingimento)}%`}
                    </Badge>
                  </div>
                  <CardDescription className="text-[11px] text-slate-400">
                    Responsável: {m.responsavel || 'Marcelo'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">Alvo da Meta</span>
                    <strong className="text-lg text-slate-900">{formatBRL(m.valor_meta)}</strong>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
                      <span>Progresso:</span>
                      <span>{Math.round(atingimento)}%</span>
                    </div>
                    <Progress value={Math.min(atingimento, 100)} className="h-2" />
                  </div>

                  <p className="text-[10px] text-slate-400">
                    Falta para bater a meta:{' '}
                    <strong>{formatBRL(Math.max(m.valor_meta - realizadoAcumulado, 0))}</strong>
                  </p>
                </CardContent>
              </Card>
            )
          })
        )}
      </div>

      {/* Modal Nova Meta */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Cadastrar Meta Mensal (M01 - M26)
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarMeta} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Nome da Meta</label>
              <select
                value={nomeMeta}
                onChange={(e) => setNomeMeta(e.target.value)}
                className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white"
              >
                <option value="Meta MEC">Meta MEC</option>
                <option value="Meta Cacau">Meta Cacau</option>
                <option value="Meta 1">Meta 1</option>
                <option value="Meta 2">Meta 2</option>
                <option value="Meta 3">Meta 3</option>
                <option value="Ponto de equilíbrio">Ponto de equilíbrio (PE)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Período de Vigência</label>
              <Input
                type="month"
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value)}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Valor da Meta (R$)</label>
              <Input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={valorMeta || ''}
                onChange={(e) => setValorMeta(parseFloat(e.target.value) || 0)}
                className="text-xs h-8 font-semibold"
                required
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {saving ? 'Publicando...' : 'Publicar Meta'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Metas
