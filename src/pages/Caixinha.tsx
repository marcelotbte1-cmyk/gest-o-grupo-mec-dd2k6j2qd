import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { CaixinhaMovimento } from '@/types'
import { Wallet, Plus, ArrowDownRight, ArrowUpRight, FileText, Download, Coins } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

export const Caixinha: React.FC = () => {
  const { lojaAtiva, user } = useAuth()
  const [movimentos, setMovimentos] = useState<CaixinhaMovimento[]>([])
  const [saldoAtual, setSaldoAtual] = useState<number>(0)
  const [totalEntradas, setTotalEntradas] = useState<number>(0)
  const [totalSaidas, setTotalSaidas] = useState<number>(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  // Form Movimento
  const [tipo, setTipo] = useState<'Entrada' | 'Saída'>('Saída')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState<number>(0)
  const [comprovante, setComprovante] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const { toast } = useToast()

  const carregarCaixinha = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)
      const res = await pb.collection('caixinha_movimentos').getFullList<CaixinhaMovimento>({
        filter: `loja_id = '${lojaAtiva.id}'`,
        sort: '-created',
      })
      setMovimentos(res)

      let ent = 0
      let sai = 0
      res.forEach((m) => {
        if (m.tipo === 'Entrada') ent += m.valor
        else sai += m.valor
      })

      setTotalEntradas(ent)
      setTotalSaidas(sai)
      setSaldoAtual(ent - sai)
    } catch (err) {
      console.error('Erro ao carregar caixinha:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarCaixinha()
  }, [lojaAtiva])

  const handleSalvarMovimento = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lojaAtiva || !valor || !descricao) {
      toast({
        title: 'Dados incompletos',
        description: 'Informe a descrição e o valor da movimentação.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const formData = new FormData()
      formData.append('loja_id', lojaAtiva.id)
      formData.append('tipo', tipo)
      formData.append('descricao', descricao)
      formData.append('valor', String(valor))
      if (user?.id) formData.append('usuario_id', user.id)
      if (comprovante) formData.append('comprovante', comprovante)

      await pb.collection('caixinha_movimentos').create(formData)

      toast({
        title: 'Movimentação registrada com sucesso!',
        description: `${tipo} de R$ ${valor.toFixed(2)} lançada na caixinha.`,
      })

      setModalOpen(false)
      setDescricao('')
      setValor(0)
      setComprovante(null)
      await carregarCaixinha()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Falha ao registrar movimentação.',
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
            <Wallet className="w-6 h-6 text-amber-600" />
            Livro de Caixinha
          </h1>
          <p className="text-xs text-slate-500">
            {lojaAtiva?.codigo} • {lojaAtiva?.nome} — Controle de despesas rápidas, entradas e
            moedas semanais
          </p>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm"
        >
          <Plus className="w-4 h-4 mr-1.5" /> Nova Movimentação
        </Button>
      </div>

      {/* Cards de Saldo R008 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Saldo Atual da Caixinha (R008)
          </span>
          <div
            className={`text-2xl font-bold ${saldoAtual < 0 ? 'text-red-600' : 'text-slate-900'}`}
          >
            {formatBRL(saldoAtual)}
          </div>
          <span className="text-[11px] text-slate-500">Entradas − Saídas acumuladas</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Total de Entradas
          </span>
          <div className="text-xl font-bold text-emerald-600 flex items-center gap-1">
            <ArrowDownRight className="w-5 h-5 text-emerald-500" />
            {formatBRL(totalEntradas)}
          </div>
          <span className="text-[11px] text-slate-500">Reforços de caixa e moedas</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Total de Saídas
          </span>
          <div className="text-xl font-bold text-amber-700 flex items-center gap-1">
            <ArrowUpRight className="w-5 h-5 text-amber-600" />
            {formatBRL(totalSaidas)}
          </div>
          <span className="text-[11px] text-slate-500">Despesas e suprimentos</span>
        </Card>
      </div>

      {/* Aviso R010 Entrada de Moedas */}
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-center gap-2">
        <Coins className="w-4 h-4 text-amber-700 shrink-0" />
        <div>
          <strong>Regra de Moedas (R010):</strong> O recolhimento de moedas do fechamento deve dar
          entrada semanalmente na caixinha mantendo o vínculo com os fechamentos de origem.
        </div>
      </div>

      {/* Tabela de Movimentações */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Histórico de Movimentações ({movimentos.length})
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data/Hora</th>
                <th className="p-3">Tipo</th>
                <th className="p-3">Descrição</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3 text-center">Comprovante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    Carregando caixinha...
                  </td>
                </tr>
              ) : movimentos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    Nenhuma movimentação registrada na caixinha desta loja.
                  </td>
                </tr>
              ) : (
                movimentos.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {new Date(m.created).toLocaleString('pt-BR')}
                    </td>
                    <td className="p-3">
                      <Badge className={m.tipo === 'Entrada' ? 'bg-emerald-600' : 'bg-amber-600'}>
                        {m.tipo}
                      </Badge>
                    </td>
                    <td className="p-3 font-medium text-slate-800">{m.descricao}</td>
                    <td
                      className={`p-3 text-right font-bold ${m.tipo === 'Entrada' ? 'text-emerald-700' : 'text-slate-800'}`}
                    >
                      {m.tipo === 'Entrada' ? '+' : '-'} {formatBRL(m.valor)}
                    </td>
                    <td className="p-3 text-center">
                      {m.comprovante ? (
                        <a
                          href={pb.files.getUrl(m as any, m.comprovante)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-amber-700 hover:underline inline-flex items-center gap-1 font-medium text-[11px]"
                        >
                          <FileText className="w-3.5 h-3.5" /> Ver anexo
                        </a>
                      ) : (
                        <span className="text-slate-400 text-[10px]">Sem anexo</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Nova Movimentação */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Nova Movimentação de Caixinha
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarMovimento} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Tipo de Movimento</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={tipo === 'Saída' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setTipo('Saída')}
                  className={`flex-1 text-xs ${tipo === 'Saída' ? 'bg-amber-700 hover:bg-amber-800' : ''}`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 mr-1" /> Saída (Gasto)
                </Button>
                <Button
                  type="button"
                  variant={tipo === 'Entrada' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setTipo('Entrada')}
                  className={`flex-1 text-xs ${tipo === 'Entrada' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}`}
                >
                  <ArrowDownRight className="w-3.5 h-3.5 mr-1" /> Entrada (Reforço/Moedas)
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Descrição do Movimento</label>
              <Input
                placeholder="Ex: Compra de materiais, troco de moedas..."
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Valor (R$)</label>
              <Input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={valor || ''}
                onChange={(e) => setValor(parseFloat(e.target.value) || 0)}
                className="text-xs h-8 font-semibold"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Comprovante / Recibo (R009)
              </label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setComprovante(e.target.files?.[0] || null)}
                className="text-xs h-9 cursor-pointer"
              />
              <span className="text-[10px] text-slate-400">PDF ou foto do cupom/recibo</span>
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
                {saving ? 'Registrando...' : 'Confirmar Lançamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Caixinha
