import React, { useState } from 'react'
import { Palette, RotateCcw, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCorCabecalho } from '@/contexts/CorCabecalhoContext'

export const SeletorCorCabecalho: React.FC = () => {
  const { corAtivaId, corAtiva, coresDisponiveis, definirCor, restaurarPadrao } = useCorCabecalho()
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null)

  const handleEscolherCor = (id: string, nome: string) => {
    definirCor(id)
    setMensagemSucesso(`Cor aplicada: ${nome}`)
    setTimeout(() => setMensagemSucesso(null), 3000)
  }

  const handleRestaurar = () => {
    restaurarPadrao()
    setMensagemSucesso('Padrão do sistema restaurado')
    setTimeout(() => setMensagemSucesso(null), 3000)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative h-8 px-2 text-xs font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1.5 border border-transparent hover:border-slate-200"
          title="Seletor de cor dos títulos e subtítulos de seção"
        >
          <Palette className="w-4 h-4 text-amber-600" />
          <span className="hidden lg:inline text-[11px] text-slate-600 font-normal">
            Cor dos Títulos:{' '}
            <strong className="font-semibold text-slate-800">
              {corAtiva ? corAtiva.nome : 'Padrão'}
            </strong>
          </span>
          {corAtiva && (
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
              style={{ backgroundColor: corAtiva.corHex }}
              title={`Cor ativa: ${corAtiva.nome}`}
            />
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-72 p-2 shadow-lg border-slate-200 text-xs">
        <DropdownMenuLabel className="p-1.5 pb-1">
          <div className="flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-amber-600" />
            <span className="font-bold text-slate-800 text-xs">Cor dos Títulos e Subtítulos</span>
          </div>
          <p className="text-[11px] text-slate-500 font-normal mt-0.5 leading-snug">
            Aplica imediatamente aos cabeçalhos de cards, faixas de abas e filtros em todo o
            sistema.
          </p>
        </DropdownMenuLabel>

        {mensagemSucesso && (
          <div className="mx-1 my-1.5 p-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] rounded font-medium text-center">
            {mensagemSucesso}
          </div>
        )}

        <DropdownMenuSeparator className="my-1" />

        <div className="space-y-1 my-1">
          {coresDisponiveis.map((cor) => {
            const isAtiva = corAtivaId === cor.id
            return (
              <DropdownMenuItem
                key={cor.id}
                onClick={() => handleEscolherCor(cor.id, cor.nome)}
                className={`flex items-center justify-between p-2 rounded cursor-pointer transition-colors ${
                  isAtiva
                    ? 'bg-slate-100 font-semibold text-slate-900'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-5 h-5 rounded-md border border-black/20 shadow-xs flex items-center justify-center text-[10px] font-bold shrink-0"
                    style={{
                      backgroundColor: cor.corHex,
                      color: cor.textoHex,
                    }}
                  >
                    A
                  </span>
                  <div>
                    <span className="text-xs">{cor.nome}</span>
                    <span className="text-[10px] text-slate-400 block font-normal">
                      Fonte {cor.textoCor}
                    </span>
                  </div>
                </div>

                {isAtiva && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
              </DropdownMenuItem>
            )
          })}
        </div>

        <DropdownMenuSeparator className="my-1" />

        <DropdownMenuItem
          onClick={handleRestaurar}
          className={`flex items-center gap-2 p-2 rounded cursor-pointer text-xs ${
            !corAtivaId
              ? 'bg-slate-100 font-semibold text-slate-900'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
          <div className="flex-1">
            <span>Voltar ao padrão</span>
            <span className="text-[10px] text-slate-400 block font-normal">
              Visual original do sistema
            </span>
          </div>
          {!corAtivaId && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
