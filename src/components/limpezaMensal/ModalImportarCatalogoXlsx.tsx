import React, { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import {
  ContagemAbaLimpeza,
  ResultadoImportacaoLimpeza,
  UsuarioAuditoria,
  importarCatalogoLimpezaXlsx,
} from '@/services/limpezaMensal'

interface ModalImportarCatalogoXlsxProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  onSucesso: () => void
  auditoria: UsuarioAuditoria
}

export const ModalImportarCatalogoXlsx: React.FC<ModalImportarCatalogoXlsxProps> = ({
  aberto,
  onOpenChange,
  onSucesso,
  auditoria,
}) => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [processando, setProcessando] = useState(false)
  const [progresso, setProgresso] = useState(0)
  const [mensagemProgresso, setMensagemProgresso] = useState('')
  const [resultado, setResultado] = useState<ResultadoImportacaoLimpeza | null>(null)

  const reiniciar = () => {
    setArquivo(null)
    setProcessando(false)
    setProgresso(0)
    setMensagemProgresso('')
    setResultado(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleFechar = () => {
    if (processando) return
    onOpenChange(false)
    // Se a importação teve sucesso, pede recarga ao fechar
    if (resultado?.ok) onSucesso()
    reiniciar()
  }

  const handleImportar = async () => {
    if (!arquivo) {
      toast({ title: 'Selecione um arquivo XLSX', variant: 'destructive' })
      return
    }
    try {
      setProcessando(true)
      setProgresso(15)
      setMensagemProgresso('Lendo a planilha...')
      const res = await importarCatalogoLimpezaXlsx(arquivo, auditoria, (msg) => {
        setMensagemProgresso(msg)
        setProgresso((p) => Math.min(90, p + 20))
      })
      setProgresso(100)
      setResultado(res)
      if (res.ok) {
        toast({ title: 'Importação concluída', description: res.mensagem })
      } else {
        toast({ title: 'Falha na importação', description: res.mensagem, variant: 'destructive' })
      }
    } catch (err: any) {
      console.error('Erro na importação:', err)
      toast({
        title: 'Erro na importação',
        description: err.message || 'Falha ao processar a planilha.',
        variant: 'destructive',
      })
      setResultado({
        ok: false,
        mensagem: err.message || 'Falha ao processar a planilha.',
        itensCriados: 0,
        itensAtualizados: 0,
        itensIgnorados: 0,
        fornecedoresCriados: 0,
        contagensPorAba: [],
      })
    } finally {
      setProcessando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? undefined : handleFechar())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Importar Catálogo (XLSX)</DialogTitle>
          <DialogDescription>
            Selecione a planilha de pedido mensal de Limpeza e Descartável. Colunas de loja L01 a
            L11 no cabeçalho, coluna LOCAL define o fornecedor.
          </DialogDescription>
        </DialogHeader>

        {!resultado ? (
          <div className="grid gap-3 py-1">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => setArquivo(e.target.files?.[0] || null)}
              className="text-sm"
            />
            {processando && (
              <div className="grid gap-1.5">
                <Progress value={progresso} />
                {mensagemProgresso && <p className="text-xs text-slate-500">{mensagemProgresso}</p>}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-3 py-1">
            <p
              className={`text-sm font-medium ${resultado.ok ? 'text-emerald-700' : 'text-rose-700'}`}
            >
              {resultado.mensagem}
            </p>

            {resultado.contagensPorAba.length > 0 && (
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase">
                    <tr>
                      <th className="px-3 py-1.5 text-left border-r border-slate-200">Aba</th>
                      <th className="px-3 py-1.5 text-left border-r border-slate-200">Categoria</th>
                      <th className="px-3 py-1.5 text-right border-r border-slate-200">
                        No arquivo
                      </th>
                      <th className="px-3 py-1.5 text-right">No banco</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultado.contagensPorAba.map((c: ContagemAbaLimpeza) => (
                      <tr key={`${c.aba}-${c.categoria}`}>
                        <td className="px-3 py-1.5 border-r border-slate-200">{c.aba}</td>
                        <td className="px-3 py-1.5 border-r border-slate-200">{c.categoria}</td>
                        <td className="px-3 py-1.5 text-right border-r border-slate-200 font-semibold">
                          {c.itensNoArquivo}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold">{c.itensNoBanco}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-xs text-slate-500">
              Criados: {resultado.itensCriados} • Atualizados: {resultado.itensAtualizados} •
              Fornecedor(es) cadastrado(s): {resultado.fornecedoresCriados} • Ignorados:{' '}
              {resultado.itensIgnorados}
            </p>
          </div>
        )}

        <DialogFooter>
          {resultado?.ok ? (
            <Button
              onClick={handleFechar}
              className="bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Fechar
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleFechar} disabled={processando}>
                Cancelar
              </Button>
              <Button
                onClick={handleImportar}
                disabled={!arquivo || processando}
                className="bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                {processando ? 'Importando...' : 'Importar'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalImportarCatalogoXlsx
