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
import { Upload, FileText, CheckCircle2, AlertCircle, Trash2, Loader2 } from 'lucide-react'
import type { Colaborador, Loja } from '@/types'
import {
  type HoleriteArquivoPendente,
  extrairCpfDoNomeArquivo,
  limparCpf,
  salvarHolerite,
} from '@/services/holerites'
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
  const [lojaId, setLojaId] = useState<string>(lojaSelecionadaId)
  const [arquivosPendentes, setArquivosPendentes] = useState<HoleriteArquivoPendente[]>([])
  const [salvando, setSalvando] = useState(false)

  // Atualizar loja local se a prop mudar
  React.useEffect(() => {
    if (lojaSelecionadaId && lojaSelecionadaId !== 'todas') {
      setLojaId(lojaSelecionadaId)
    } else if (lojas.length > 0 && !lojaId) {
      setLojaId(lojas[0].id)
    }
  }, [lojaSelecionadaId, lojas])

  // Colaboradores da loja selecionada para match e select
  const colaboradoresDisponiveis = useMemo(() => {
    return colaboradoresLoja.filter(
      (c) =>
        (c.loja_atuante_id === lojaId || c.loja_registro_id === lojaId) && c.situacao !== 'Inativo',
    )
  }, [colaboradoresLoja, lojaId])

  // Mapa de CPF limpo -> Colaborador
  const mapaCpfColaborador = useMemo(() => {
    const mapa = new Map<string, Colaborador>()
    for (const c of colaboradoresDisponiveis) {
      const cpf = limparCpf(c.cpf)
      if (cpf) {
        mapa.set(cpf, c)
      }
    }
    return mapa
  }, [colaboradoresDisponiveis])

  const handleArquivosSelecionados = (e: React.ChangeEvent<HTMLInputElement>) => {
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

    setArquivosPendentes((prev) => [...prev, ...novosPendentes])
    e.target.value = ''
  }

  const removerArquivo = (index: number) => {
    setArquivosPendentes((prev) => prev.filter((_, i) => i !== index))
  }

  const handleAlterarColaborador = (index: number, colabId: string) => {
    setArquivosPendentes((prev) =>
      prev.map((item, i) => (i === index ? { ...item, colaboradorIdEscolhido: colabId } : item)),
    )
  }

  const totalArquivos = arquivosPendentes.length
  const totalCasados = arquivosPendentes.filter((a) => Boolean(a.colaboradorIdEscolhido)).length
  const todosAtribuidos = totalArquivos > 0 && totalCasados === totalArquivos

  const handleSalvarTodos = async () => {
    if (!lojaId) {
      toast({
        title: 'Selecione uma loja',
        description: 'É necessário selecionar a loja de destino dos holerites.',
        variant: 'destructive',
      })
      return
    }

    if (!competencia) {
      toast({
        title: 'Competência inválida',
        description: 'Selecione uma competência (ex.: 2026-11).',
        variant: 'destructive',
      })
      return
    }

    if (!todosAtribuidos) {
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
      for (const item of arquivosPendentes) {
        if (!item.colaboradorIdEscolhido) continue
        try {
          await salvarHolerite({
            lojaId,
            competencia,
            colaboradorId: item.colaboradorIdEscolhido,
            arquivo: item.arquivo,
            usuarioId,
          })
          sucessos++
        } catch (err: any) {
          erros.push(`${item.nomeArquivo}: ${err.message || 'erro ao salvar'}`)
        }
      }

      if (sucessos > 0) {
        toast({
          title: 'Importação concluída',
          description: `${sucessos} holerite(s) importado(s) com sucesso para ${competencia}.`,
        })
        onImportadoSucesso()
        onClose()
        setArquivosPendentes([])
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
    <Dialog open={aberto} onOpenChange={(open) => !salvando && !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-slate-900">
            Importar Holerites em Lote ({competencia})
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Envie múltiplos PDFs. O sistema casa automaticamente o holerite ao colaborador pelo CPF
            no nome do arquivo. Arquivos sem correspondência podem ser atribuídos manualmente.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
          {/* Seleção de Loja */}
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

          {/* Área de Upload */}
          <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:bg-slate-50 transition-colors">
            <input
              type="file"
              id="input-holerites-pdf"
              accept="application/pdf"
              multiple
              className="hidden"
              onChange={handleArquivosSelecionados}
              disabled={salvando}
            />
            <label
              htmlFor="input-holerites-pdf"
              className="cursor-pointer flex flex-col items-center justify-center space-y-2"
            >
              <Upload className="w-8 h-8 text-slate-400" />
              <div className="text-sm font-medium text-slate-700">
                Clique para selecionar ou arraste os arquivos PDFs de holerites
              </div>
              <div className="text-xs text-slate-500">
                Suporta múltiplos arquivos simultâneos (máx. 10MB por arquivo)
              </div>
            </label>
          </div>

          {/* Lista de Arquivos Processados */}
          {arquivosPendentes.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                <span>
                  {totalArquivos} arquivo(s) selecionado(s) — {totalCasados} correspondido(s)
                </span>
                {!todosAtribuidos && (
                  <span className="text-amber-700">
                    Atenção: atribua os colaboradores restantes abaixo
                  </span>
                )}
              </div>

              <div className="border rounded-md divide-y max-h-[300px] overflow-y-auto bg-white">
                {arquivosPendentes.map((item, index) => (
                  <div
                    key={`${item.nomeArquivo}-${index}`}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="truncate">
                        <p className="font-medium text-slate-800 truncate" title={item.nomeArquivo}>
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
                          onValueChange={(val) => handleAlterarColaborador(index, val)}
                          disabled={salvando}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Atribuir colaborador..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-56">
                            {colaboradoresDisponiveis.map((c) => (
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
                        onClick={() => removerArquivo(index)}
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

        <DialogFooter className="pt-2 border-t flex flex-row items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={salvando}
            className="text-xs"
          >
            Cancelar
          </Button>

          <Button
            type="button"
            onClick={handleSalvarTodos}
            disabled={salvando || arquivosPendentes.length === 0 || !todosAtribuidos}
            className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
          >
            {salvando && <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />}
            Importar {totalArquivos > 0 ? `(${totalCasados}/${totalArquivos})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
