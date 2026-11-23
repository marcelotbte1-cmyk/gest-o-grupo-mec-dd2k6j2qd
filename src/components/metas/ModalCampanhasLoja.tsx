import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { Sparkles, Trash2, Plus, Calendar, Store, DoorClosed } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Loja, PontoCampanha, TipoCampanhaPonto } from '@/types'
import { listarCampanhas, salvarCampanha, excluirCampanha } from '@/services/ponto'

const ROTULO_TIPO: Record<TipoCampanhaPonto, string> = {
  abertura: 'Loja abre excepcionalmente',
  fechamento: 'Loja NÃO abre neste dia',
}

interface ModalCampanhasLojaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  ano: number
  onSucesso?: () => void
}

export function ModalCampanhasLoja({
  open,
  onOpenChange,
  loja,
  ano,
  onSucesso,
}: ModalCampanhasLojaProps) {
  const { toast } = useToast()
  const [campanhas, setCampanhas] = useState<PontoCampanha[]>([])
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Formulário nova campanha
  const [novaData, setNovaData] = useState<string>('')
  const [novoNome, setNovoNome] = useState<string>('')
  const [novoTipo, setNovoTipo] = useState<TipoCampanhaPonto>('abertura')

  const carregarCampanhas = async () => {
    try {
      setLoading(true)
      const lista = await listarCampanhas(loja.id, ano)
      setCampanhas(lista)
    } catch (err: any) {
      console.error('Erro ao carregar campanhas:', err)
      toast({
        title: 'Erro ao carregar campanhas',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) {
      carregarCampanhas()
      setNovaData('')
      setNovoNome('')
      setNovoTipo('abertura')
    }
  }, [open, loja.id, ano])

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novaData || !novoNome.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe a data e o nome da campanha.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)
      const dataIso = `${novaData} 00:00:00.000Z`
      await salvarCampanha({
        loja_id: loja.id,
        ano,
        data: dataIso,
        nome_campanha: novoNome.trim(),
        tipo: novoTipo,
      })

      toast({
        title: 'Campanha cadastrada',
        description: `Campanha "${novoNome.trim()}" cadastrada com sucesso!`,
      })
      setNovaData('')
      setNovoNome('')
      setNovoTipo('abertura')
      await carregarCampanhas()
      onSucesso?.()
    } catch (err: any) {
      toast({
        title: 'Falha ao salvar',
        description: err.message || 'Erro ao registrar abertura de campanha.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const handleExcluir = async (id: string, nome: string) => {
    if (!confirm(`Deseja remover a campanha "${nome}"?`)) return
    try {
      await excluirCampanha(id)
      toast({
        title: 'Campanha removida',
        description: 'A campanha foi removida com sucesso.',
      })
      await carregarCampanhas()
      onSucesso?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao remover',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            Aberturas de Campanha — {loja.codigo} — {loja.nome}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Cadastre os domingos e feriados em que esta loja abrirá excepcionalmente para campanhas
            (Páscoa, Mães, Namorados, Natal, Black Friday).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Formulário Simples */}
          <form
            onSubmit={handleSalvar}
            className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
          >
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
              Nova Exceção de Campanha ({ano})
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Data</Label>
                <Input
                  type="date"
                  value={novaData}
                  onChange={(e) => setNovaData(e.target.value)}
                  className="text-xs h-8"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Nome da Campanha</Label>
                <Input
                  type="text"
                  placeholder="Ex: Páscoa, Natal, Finados..."
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  className="text-xs h-8"
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Tipo de exceção</Label>
              <Select value={novoTipo} onValueChange={(v) => setNovoTipo(v as TipoCampanhaPonto)}>
                <SelectTrigger className="text-xs h-8 bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="abertura" className="text-xs">
                    Loja abre excepcionalmente
                  </SelectItem>
                  <SelectItem value="fechamento" className="text-xs">
                    Loja NÃO abre neste dia
                  </SelectItem>
                </SelectContent>
              </Select>
              {novoTipo === 'fechamento' && (
                <span className="text-[10px] text-slate-500 block">
                  O dia receberá peso 0 na distribuição diária de metas e a meta mensal será
                  redistribuída entre os dias abertos.
                </span>
              )}
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={salvando}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Cadastrar Abertura
              </Button>
            </div>
          </form>

          {/* Listagem */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">
              Campanhas cadastradas para {ano}:
            </span>
            {loading ? (
              <p className="text-xs text-slate-400 py-3 text-center">Carregando...</p>
            ) : campanhas.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500">
                Nenhuma abertura de campanha cadastrada para esta loja em {ano}.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto border border-slate-200 rounded-lg">
                {campanhas.map((c) => {
                  const dataFormatada = (c.data || '')
                    .substring(0, 10)
                    .split('-')
                    .reverse()
                    .join('/')
                  return (
                    <div
                      key={c.id}
                      className="p-2.5 flex items-center justify-between text-xs hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2">
                        {c.tipo === 'fechamento' ? (
                          <DoorClosed className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <Store className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                        <span className="font-semibold text-slate-900">{dataFormatada}</span>
                        <span className="text-slate-600">— {c.nome_campanha}</span>
                        <span
                          className={`text-[10px] font-medium ${
                            c.tipo === 'fechamento' ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          ({ROTULO_TIPO[c.tipo === 'fechamento' ? 'fechamento' : 'abertura']})
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleExcluir(c.id, c.nome_campanha)}
                        className="h-7 w-7 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                        title="Remover campanha"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="border-t border-slate-100 pt-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
