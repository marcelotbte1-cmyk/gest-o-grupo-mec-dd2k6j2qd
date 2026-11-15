import { useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { normalizarNumeroWhatsApp } from '@/services/whatsappMetasHelper'
import {
  criarPacoteAssinatura,
  montarLinkPacote,
  montarMensagemWhatsAppPacote,
  type PacoteAssinatura,
} from '@/services/pacotesAssinatura'
import { gerarPdfDeTexto } from '@/lib/pdfTexto'
import { preencherPlaceholdersModelo } from '@/services/rh'
import type { Colaborador, Loja, Empresa, ModeloDocumentoRH } from '@/types'

interface ColaboradorOpcao {
  id: string
  nome_completo: string
  celular?: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelos: ModeloDocumentoRH[]
  colaboradores: Colaborador[]
  lojas: Loja[]
  empresas: Empresa[]
  pacoteCriado: (pacote: PacoteAssinatura) => void
}

/**
 * Criação de pacote de assinatura conjunta: colaborador ativo + modelos marcados
 * por checkbox. Para cada modelo marcado é gerado um PDF (pdf-lib, mesmo motor da
 * tela de geração) a partir de conteudo_modelo com os placeholders preenchidos;
 * em seguida cria o pacote e abre o WhatsApp com o link único.
 */
export function ModalNovoPacoteAssinatura({
  open,
  onOpenChange,
  modelos,
  colaboradores,
  lojas,
  empresas,
  pacoteCriado,
}: Props) {
  const { toast } = useToast()
  const [colaboradorId, setColaboradorId] = useState('')
  const [selecionados, setSelecionados] = useState<Record<string, boolean>>({})
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [progresso, setProgresso] = useState('')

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

  /**
   * Resolve o texto base de um modelo (mesma precedência da geração individual:
   * conteudo_modelo preenchido vence; sem texto colado e sem extração de anexo o
   * modelo não participa do pacote).
   */
  const resolverTextoBase = (m: ModeloDocumentoRH): string | null => {
    const colado = m.conteudo_modelo && m.conteudo_modelo.trim() ? m.conteudo_modelo.trim() : ''
    return colado || null
  }

  const gerarPacote = async () => {
    if (!podeSalvar) return
    setSalvando(true)
    try {
      const colab = colaboradores.find((c) => c.id === colaboradorId)
      const lojaAtuante = lojas.find((l) => l.id === colab?.loja_atuante_id) || null
      const lojaRegistro = lojas.find((l) => l.id === colab?.loja_registro_id) || null
      const empresa =
        empresas.find((ep) => ep.id === lojaRegistro?.empresa_id) ||
        empresas.find((ep) => ep.id === lojaAtuante?.empresa_id) ||
        null

      // 1. Gera o PDF de cada modelo selecionado (placeholder preenchido, pdf-lib)
      const itens: Array<{
        modelo_id: string
        titulo: string
        pdf_original: Blob
        nome_arquivo: string
      }> = []
      const pulados: string[] = []
      for (const [indice, modeloId] of idsSelecionados.entries()) {
        const m = modelos.find((mm) => mm.id === modeloId)
        if (!m) continue
        const titulo = (m.nome && m.nome.trim()) || m.categoria || 'Documento'
        const textoBase = resolverTextoBase(m)
        if (!textoBase) {
          pulados.push(titulo)
          continue
        }
        setProgresso(`Gerando PDF ${indice + 1} de ${idsSelecionados.length}: ${titulo}`)
        const textoPreenchido = preencherPlaceholdersModelo(textoBase, {
          colaborador: colab as Colaborador,
          lojaAtuante,
          lojaRegistro,
          empresa,
        })
        const blob = await gerarPdfDeTexto(textoPreenchido, titulo)
        itens.push({
          modelo_id: m.id,
          titulo,
          pdf_original: blob,
          nome_arquivo: `${
            titulo
              .replace(/[^\p{L}\p{N} _-]/gu, '')
              .trim()
              .replace(/\s+/g, '_') || 'documento'
          }.pdf`,
        })
      }

      if (!itens.length) {
        toast({
          title: 'Nenhum modelo com texto cadastrado',
          description:
            'Os modelos marcados não possuem conteúdo em texto (conteudo_modelo). Cadastre o texto do modelo ou gere o PDF individualmente.',
          variant: 'destructive',
        })
        return
      }

      // 2. Cria o pacote (pacote + itens com pdf_original)
      const pacote = await criarPacoteAssinatura({
        colaboradorId,
        celularEnvio: colab?.celular || '',
        observacao: observacao.trim() || undefined,
        itens,
      })

      // 3. Link único copiado + WhatsApp (fallback genérico quando sem celular)
      const link = montarLinkPacote(pacote.token)
      try {
        await navigator.clipboard.writeText(link)
      } catch {
        // sem permissão de clipboard — link segue visível no toast
      }

      const destino = normalizarNumeroWhatsApp(colab?.celular || '')
      const mensagem = montarMensagemWhatsAppPacote(link, colab?.nome_completo || 'Colaborador')
      if (destino.valido) {
        window.open(`https://wa.me/${destino.waPhone}?text=${mensagem}`, '_blank')
      } else {
        window.open(`https://wa.me/?text=${mensagem}`, '_blank')
        toast({
          title: 'Colaborador sem celular cadastrado',
          description:
            'O link foi copiado. Envie por outro canal — WhatsApp aberto sem destinatário.',
        })
      }

      if (pulados.length) {
        toast({
          title: 'Pacote criado com avisos',
          description: `${itens.length} documento(s) incluído(s). Sem texto cadastrado (não incluídos): ${pulados.join(', ')}.`,
        })
      } else {
        toast({
          title: 'Pacote criado',
          description: `${itens.length} documento(s) incluído(s). Link copiado e WhatsApp aberto para envio.`,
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
      setProgresso('')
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
                    <span className="flex-1">{m.nome || m.categoria}</span>
                    {m.categoria && <Badge variant="outline">{m.categoria}</Badge>}
                  </label>
                ))}
              </div>
            </ScrollArea>
            <p className="text-[11px] text-muted-foreground">
              Só entram no pacote os modelos com conteúdo em texto cadastrado — a partir dele o PDF
              é gerado automaticamente com os dados do colaborador.
            </p>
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

          {salvando && progresso && <p className="text-[11px] text-amber-700">{progresso}</p>}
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
