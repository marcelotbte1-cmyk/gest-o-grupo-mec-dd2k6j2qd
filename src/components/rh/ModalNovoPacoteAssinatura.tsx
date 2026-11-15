import { useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { pb } from '@/lib/pocketbase/client'
import { normalizarNumeroWhatsApp } from '@/services/whatsappMetasHelper'
import type { ModeloDocumentoRH } from '@/types'
import {
  criarPacoteAssinatura,
  montarLinkPacote,
  montarMensagemWhatsAppPacote,
  type PacoteAssinatura,
} from '@/services/pacotesAssinatura'

interface ColaboradorOpcao {
  id: string
  nome_completo: string
  celular?: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelos: ModeloDocumentoRH[]
  colaboradores: ColaboradorOpcao[]
  pacoteCriado: (pacote: PacoteAssinatura) => void
}

/**
 * Criação de pacote de assinatura conjunta: colaborador ativo + modelos marcados
 * por checkbox → um único link de WhatsApp (sem modal de link, só botão que copia).
 */
export function ModalNovoPacoteAssinatura({
  open,
  onOpenChange,
  modelos,
  colaboradores,
  pacoteCriado,
}: Props) {
  const { toast } = useToast()
  const [colaboradorId, setColaboradorId] = useState('')
  const [selecionados, setSelecionados] = useState<Record<string, boolean>>({})
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)

  const idsSelecionados = Object.entries(selecionados)
    .filter(([, v]) => v)
    .map(([k]) => k)
  const podeSalvar = Boolean(colaboradorId) && idsSelecionados.length > 0 && !salvando

  const fechar = useCallback(() => {
    setColaboradorId('')
    setSelecionados({})
    setObservacao('')
    onOpenChange(false)
  }, [onOpenChange])

  const toggleTodos = (valor: boolean) => {
    const mapa: Record<string, boolean> = {}
    modelos.forEach((m) => (mapa[m.id] = valor))
    setSelecionados(mapa)
  }

  const gerarPacote = async () => {
    if (!podeSalvar) return
    setSalvando(true)
    try {
      const colab = colaboradores.find((c) => c.id === colaboradorId)
      const pacote = await criarPacoteAssinatura({
        colaboradorId,
        modeloIds: idsSelecionados,
        observacao: observacao.trim() || undefined,
      })

      // Link único copiado direto; WhatsApp abre com fallback genérico quando sem celular.
      try {
        await navigator.clipboard.writeText(montarLinkPacote(pacote.token))
      } catch {
        // sem permissão de clipboard — link segue visível no toast
      }

      const destino = normalizarNumeroWhatsApp(colab?.celular || '')
      const mensagem = montarMensagemWhatsAppPacote(pacote.token, colab?.nome_completo)
      if (destino) {
        window.open(`https://wa.me/${destino}?text=${mensagem}`, '_blank')
      } else {
        window.open(`https://wa.me/?text=${mensagem}`, '_blank')
        toast({
          title: 'Colaborador sem celular cadastrado',
          description:
            'O link foi copiado. Envie por outro canal — WhatsApp aberto sem destinatário.',
        })
      }

      pacoteCriado(pacote)
      fechar()
    } catch (e: any) {
      toast({
        title: 'Erro ao gerar pacote',
        description: e?.message || 'Não foi possível criar o pacote de assinatura.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(v) : fechar())}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Novo pacote de assinatura conjunta</DialogTitle>
          <DialogDescription>
            Selecione o colaborador e marque os documentos que ele precisa assinar. Um único link de
            WhatsApp é gerado; a rubrica assinada uma única vez vale para todos os documentos.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pacote-colaborador">Colaborador ativo</Label>
            <select
              id="pacote-colaborador"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={colaboradorId}
              onChange={(e) => setColaboradorId(e.target.value)}
            >
              <option value="">Selecione o colaborador…</option>
              {colaboradores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome_completo}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>
                Documentos do pacote ({idsSelecionados.length} de {modelos.length})
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => toggleTodos(idsSelecionados.length !== modelos.length)}
              >
                {idsSelecionados.length === modelos.length ? 'Desmarcar todos' : 'Marcar todos'}
              </Button>
            </div>
            <ScrollArea className="h-52 rounded-md border p-2">
              {modelos.length === 0 && (
                <p className="p-4 text-center text-sm text-muted-foreground">
                  Nenhum modelo disponível.
                </p>
              )}
              <div className="space-y-1">
                {modelos.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={!!selecionados[m.id]}
                      onCheckedChange={(v) => setSelecionados((prev) => ({ ...prev, [m.id]: !!v }))}
                    />
                    <span className="flex-1">{m.nome}</span>
                    {m.categoria && <Badge variant="outline">{m.categoria}</Badge>}
                  </label>
                ))}
              </div>
            </ScrollArea>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pacote-observacao">Observação (opcional)</Label>
            <Input
              id="pacote-observacao"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: assinar antes de sexta-feira"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={fechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={gerarPacote} disabled={!podeSalvar}>
            {salvando ? 'Gerando…' : 'Gerar pacote e abrir WhatsApp'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
