import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { FornecedorMovimento } from '@/types'
import { Truck, Plus, ArrowDownRight, ArrowUpRight, FileText, CheckCircle2 } from 'lucide-react'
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

export const Fornecedor: React.FC = () => {
  const { lojaAtiva, canConciliate } = useAuth()
  const [movimentos, setMovimentos] = useState<FornecedorMovimento[]>([])
  const [saldoAtual, setSaldoAtual] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  // Form
  const [tipo, setTipo] = useState<'Entrada' | 'Saída'>('Entrada')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState<number>(0)
  const [comprovante, setComprovante] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const { toast } = useToast()

  const carregarFornecedor = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)
      const res = await pb.collection('fornecedor_movimentos').getFullList<FornecedorMovimento>({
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
      setSaldoAtual(ent - sai)
    } catch (err) {
      console.error('Erro ao carregar fornecedor:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarFornecedor()
  }, [lojaAtiva])

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lojaAtiva || !valor || !descricao) return

    try {
      setSaving(true)
      const formData = new FormData()
      formData.append('loja_id', lojaAtiva.id)
      formData.append('tipo', tipo)
      formData.append('descricao', descricao)
      formData.append('valor', String(valor))
      formData.append('status_conferencia', 'Pendente')
      if (comprovante) formData.append('comprovante', comprovante)

      await pb.collection('fornecedor_movimentos').create(formData)

      toast({
        title: 'Movimentação registrada com sucesso!',
        description: `${tipo} de R$ ${valor.toFixed(2)} cadastrada no módulo de fornecedores.`,
      })

      setModalOpen(false)
      setDescricao('')
      setValor(0)
      setComprovante(null)
      await carregarFornecedor()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleConferir = async (mov: FornecedorMovimento) => {
    try {
      await pb.collection('fornecedor_movimentos').update(mov.id, {
        status_conferencia: 'Conferido',
      })
      toast({
        title: 'Conferência realizada',
        description: 'Movimentação marcada como conferida pelo financeiro.',
      })
      await carregarFornecedor()
    } catch (err: any) {
      toast({
        title: 'Erro na conferência',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  if (!lojaAtiva?.modulo_fornecedor) {
    return (
      <div className="p-8 text-center text-slate-500 text-xs bg-white rounded-lg border border-slate-200">
        O módulo de Fornecedores não está habilitado para a unidade ativa ({lojaAtiva?.codigo}).
        <br />
        <span className="text-[11px] text-slate-400 mt-1 block">
          Configurado prioritariamente para Lojas de Doceria/Cafeteria (Loja 06 e Loja 11 - Regras
          FR01 e FR02).
        </span>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-6 h-6 text-pink-600" />
            Controle de Fornecedores e Doceria (FR01 / FR02)
          </h1>
          <p className="text-xs text-slate-500">
            {lojaAtiva.codigo} • {lojaAtiva.nome} — Registro específico de entradas/saídas de
            suprimentos com conferência financeira
          </p>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="bg-pink-600 hover:bg-pink-700 text-white text-xs h-9 shadow-sm"
        >
          <Plus className="w-4 h-4 mr-1.5" /> Nova Movimentação
        </Button>
      </div>

      {/* Saldo Fornecedor */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-sm p-4 bg-white sm:col-span-3">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Saldo Atual de Fornecedores (FR01 / FR02)
          </span>
          <div className="text-2xl font-bold text-slate-900">{formatBRL(saldoAtual)}</div>
          <span className="text-[11px] text-slate-500">
            Saldo anterior + Entradas − Saídas comprovadas
          </span>
        </Card>
      </div>

      {/* Tabela de Movimentações */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Histórico Fornecedor ({movimentos.length})
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data/Hora</th>
                <th className="p-3">Tipo</th>
                <th className="p-3">Descrição / Fornecedor</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3 text-center">Comprovante</th>
                <th className="p-3 text-center">Conferência Financeira</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Carregando movimentos...
                  </td>
                </tr>
              ) : movimentos.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Nenhum lançamento no módulo fornecedor desta loja.
                  </td>
                </tr>
              ) : (
                movimentos.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {new Date(m.created).toLocaleString('pt-BR')}
                    </td>
                    <td className="p-3">
                      <Badge className={m.tipo === 'Entrada' ? 'bg-emerald-600' : 'bg-pink-600'}>
                        {m.tipo}
                      </Badge>
                    </td>
                    <td className="p-3 font-medium text-slate-800">{m.descricao}</td>
                    <td className="p-3 text-right font-bold text-slate-900">
                      {formatBRL(m.valor)}
                    </td>
                    <td className="p-3 text-center">
                      {m.comprovante ? (
                        <a
                          href={pb.files.getUrl(m as any, m.comprovante)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-pink-700 hover:underline inline-flex items-center gap-1 font-medium text-[11px]"
                        >
                          <FileText className="w-3.5 h-3.5" /> Anexo
                        </a>
                      ) : (
                        <span className="text-slate-400 text-[10px]">Sem anexo</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {m.status_conferencia === 'Conferido' ? (
                        <Badge className="bg-emerald-600 text-white text-[10px]">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Conferido
                        </Badge>
                      ) : (
                        <div className="flex items-center justify-center gap-1">
                          <Badge
                            variant="outline"
                            className="text-amber-700 border-amber-300 text-[10px]"
                          >
                            Pendente
                          </Badge>
                          {canConciliate && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleConferir(m)}
                              className="h-6 text-[10px] text-emerald-700 hover:bg-emerald-50 px-1.5"
                            >
                              Aprovar
                            </Button>
                          )}
                        </div>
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
              Novo Lançamento Fornecedor
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvar} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Tipo de Movimento</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={tipo === 'Entrada' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setTipo('Entrada')}
                  className={`flex-1 text-xs ${tipo === 'Entrada' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}`}
                >
                  <ArrowDownRight className="w-3.5 h-3.5 mr-1" /> Entrada
                </Button>
                <Button
                  type="button"
                  variant={tipo === 'Saída' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setTipo('Saída')}
                  className={`flex-1 text-xs ${tipo === 'Saída' ? 'bg-pink-700 hover:bg-pink-800' : ''}`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 mr-1" /> Saída (Pagamento)
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Fornecedor / Descrição</label>
              <Input
                placeholder="Ex: Fornecedor de doces Finos, insumos..."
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
                Comprovante de Compra / Nota Fiscal
              </label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setComprovante(e.target.files?.[0] || null)}
                className="text-xs h-9 cursor-pointer"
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
                className="bg-pink-600 hover:bg-pink-700 text-white text-xs"
              >
                {saving ? 'Gravando...' : 'Confirmar Lançamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Fornecedor
