import React, { useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Upload, FileSpreadsheet, Check, AlertCircle } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  importarCatalogoXlsx,
  processarPlanilhaCatalogoXlsx,
  LinhaPlanilhaItemImport,
  ResultadoImportacaoCatalogo,
} from '@/services/compras'

interface ModalImportarCatalogoXlsxProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  onSucesso: () => void
}

export const ModalImportarCatalogoXlsx: React.FC<ModalImportarCatalogoXlsxProps> = ({
  aberto,
  onOpenChange,
  onSucesso,
}) => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const [arquivoNome, setArquivoNome] = useState('')
  const [linhasLidas, setLinhasLidas] = useState<LinhaPlanilhaItemImport[]>([])
  const [processandoLeitura, setProcessandoLeitura] = useState(false)
  const [importando, setImportando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoImportacaoCatalogo | null>(null)

  const resetar = () => {
    setArquivoNome('')
    setLinhasLidas([])
    setProcessandoLeitura(false)
    setImportando(false)
    setResultado(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setArquivoNome(file.name)
    setResultado(null)
    setProcessandoLeitura(true)

    try {
      const buffer = await file.arrayBuffer()
      const linhas = processarPlanilhaCatalogoXlsx(buffer)
      setLinhasLidas(linhas)

      if (linhas.length === 0) {
        toast({
          title: 'Nenhum item identificado',
          description:
            'A planilha não possui colunas reconhecidas de itens/descrição ou está vazia.',
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Planilha lida com sucesso',
          description: `${linhas.length} item(ns) identificados para importação.`,
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao ler arquivo',
        description: err.message || 'Falha ao processar o formato da planilha.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoLeitura(false)
    }
  }

  const handleConfirmarImportacao = async () => {
    if (linhasLidas.length === 0) return

    try {
      setImportando(true)
      const res = await importarCatalogoXlsx(linhasLidas)
      setResultado(res)

      toast({
        title: 'Importação concluída',
        description: `${res.inseridos} criados, ${res.atualizados} atualizados, ${res.lixoRemovidos} registro(s) de seção removido(s).`,
      })

      onSucesso()
    } catch (err: any) {
      toast({
        title: 'Erro ao importar itens',
        description: err.message || 'Falha durante o salvamento dos itens no banco.',
        variant: 'destructive',
      })
    } finally {
      setImportando(false)
    }
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(ab) => {
        if (!ab) resetar()
        onOpenChange(ab)
      }}
    >
      <DialogContent className="max-w-xl text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Importar Catálogo de Itens via Planilha XLSX
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Carregue uma planilha com itens de compras semanais. O sistema realiza deduplicação por
            nome normalizado, aplica Title Case e vincula as lojas permitidas (L01, L06, L11).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2 text-slate-700">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1 text-[11px]">
            <p className="font-semibold text-slate-800">Instruções de preenchimento:</p>
            <p>
              • Colunas aceitas: Categoria (ou Grupo/Seção), Item (ou Descrição/Produto), Unidade e
              Lojas (ou colunas individuais L01, L06, L11 com &apos;X&apos; ou &apos;Sim&apos;).
            </p>
            <p>
              • Abas nomeadas como L01 ou L06/L11 atribuem os itens automaticamente à respectiva
              loja.
            </p>
            <p>
              • Itens com o mesmo nome são atualizados sem duplicação (deduplicação sem acentos e
              case-insensitive).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
              id="input-file-catalogo"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={processandoLeitura || importando}
              className="h-8 text-xs shrink-0"
            >
              <Upload className="w-3.5 h-3.5 mr-1" />
              Selecionar Arquivo XLSX
            </Button>
            <span className="text-xs text-slate-600 truncate flex-1">
              {arquivoNome || 'Nenhum arquivo selecionado'}
            </span>
          </div>

          {processandoLeitura && (
            <p className="text-xs text-slate-500 italic">
              Lendo e validando estrutura da planilha...
            </p>
          )}

          {linhasLidas.length > 0 && !resultado && (
            <div className="space-y-1.5 border border-slate-200 rounded p-2.5 bg-white max-h-56 overflow-y-auto">
              <p className="text-xs font-semibold text-slate-800">
                Prévia dos itens identificados ({linhasLidas.length} itens):
              </p>
              <div className="divide-y divide-slate-100 text-[11px]">
                {linhasLidas.slice(0, 15).map((l, idx) => (
                  <div key={idx} className="py-1 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 truncate">
                      {l.item} <span className="text-slate-400 font-normal">({l.categoria})</span>
                    </span>
                    <span className="text-slate-500 shrink-0 text-[10px]">
                      {l.unidade} • {l.lojas_codigos.join(', ')}
                    </span>
                  </div>
                ))}
                {linhasLidas.length > 15 && (
                  <p className="pt-1.5 text-center text-slate-400 text-[10px]">
                    ...e mais {linhasLidas.length - 15} itens na lista
                  </p>
                )}
              </div>
            </div>
          )}

          {resultado && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs space-y-1">
              <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-700" />
                Resultado da Importação:
              </p>
              <p className="text-emerald-800">• Total de itens lidos: {resultado.totalLidas}</p>
              <p className="text-emerald-800">• Itens inseridos: {resultado.inseridos}</p>
              <p className="text-emerald-800">• Itens atualizados: {resultado.atualizados}</p>
              {resultado.lixoRemovidos > 0 && (
                <p className="text-emerald-800">
                  • Registros de seção (lixo) removidos: {resultado.lixoRemovidos}
                </p>
              )}
              {resultado.contagensPorAba.length > 0 && (
                <div className="pt-1.5">
                  <p className="font-semibold text-emerald-900">
                    Contagem arquivo × banco por aba:
                  </p>
                  {resultado.contagensPorAba.map((c) => (
                    <p key={c.aba} className="text-[11px] text-emerald-800">
                      • {c.aba}: {c.itensNoBanco} de {c.itensArquivo} item(ns) no banco
                      {c.itensNoBanco < c.itensArquivo ? ' (verificar avisos)' : ''}
                    </p>
                  ))}
                </div>
              )}
              {resultado.erros.length > 0 && (
                <div className="pt-2 text-rose-700 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Avisos / Erros:
                  </p>
                  {resultado.erros.map((e, idx) => (
                    <p key={idx} className="text-[10px]">
                      • {e}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            {resultado ? 'Fechar' : 'Cancelar'}
          </Button>

          {!resultado && (
            <Button
              type="button"
              size="sm"
              disabled={importando || linhasLidas.length === 0 || processandoLeitura}
              onClick={handleConfirmarImportacao}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              {importando ? 'Importando...' : `Confirmar Importação (${linhasLidas.length})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarCatalogoXlsx
