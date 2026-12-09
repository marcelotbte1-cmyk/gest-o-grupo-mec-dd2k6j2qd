/**
 * Cartões de resumo estilo Caixinha + aviso de banco compartilhado — usados
 * pelas telas Fornecedor e Pix Fornecedor (L06 e L11). Quatro cartões lineares
 * (Saldo Inicial, Entradas, Saídas, Saldo Final) seguem o padrão visual do
 * livro da Caixinha (cartão branco, borda slate, valor mono, cores de crédito/
 * débito). Texto linear, sem badges.
 */
import { Card } from '@/components/ui/card'
import { formatarValorBR } from '@/services/pixFornecedor'
import type { LivroCaixaLoja } from '@/services/fornecedorBase'

interface Props {
  livro: LivroCaixaLoja
}

export function CartoesResumoLivro({ livro }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
      <Card className="p-3 border-slate-200 shadow-sm bg-white">
        <span className="text-[10px] text-slate-400 uppercase font-semibold block">
          Saldo Inicial
        </span>
        <div
          className={`text-xl font-bold font-mono ${
            livro.saldoInicial < 0 ? 'text-rose-600' : 'text-slate-900'
          }`}
        >
          {formatarValorBR(livro.saldoInicial)}
        </div>
        <span className="text-[10px] text-slate-500 font-normal">
          Acumulado dos meses anteriores da loja
        </span>
      </Card>
      <Card className="p-3 border-slate-200 shadow-sm bg-white">
        <span className="text-[10px] text-slate-400 uppercase font-semibold block">Entradas</span>
        <div className="text-xl font-bold font-mono text-emerald-700">
          {formatarValorBR(livro.entradas)}
        </div>
        <span className="text-[10px] text-slate-500 font-normal">
          Aportes e recebimentos do mês
        </span>
      </Card>
      <Card className="p-3 border-slate-200 shadow-sm bg-white">
        <span className="text-[10px] text-slate-400 uppercase font-semibold block">Saídas</span>
        <div className="text-xl font-bold font-mono text-slate-800">
          {formatarValorBR(livro.saidas)}
        </div>
        <span className="text-[10px] text-slate-500 font-normal">
          Pagamentos a fornecedores do mês
        </span>
      </Card>
      <Card className="p-3 border-slate-200 shadow-sm bg-white">
        <span className="text-[10px] text-slate-400 uppercase font-semibold block">
          Saldo Final
        </span>
        <div
          className={`text-xl font-bold font-mono ${
            livro.saldoFinal < 0 ? 'text-rose-600' : 'text-slate-900'
          }`}
        >
          {formatarValorBR(livro.saldoFinal)}
        </div>
        <span className="text-[10px] text-slate-500 font-normal">
          Vira o saldo inicial do mês seguinte
        </span>
      </Card>
    </div>
  )
}

/** Aviso linear (fundo âmbar) explicando as regras do livro e o banco único. */
export function AvisoLivroFornecedores() {
  return (
    <div className="p-2.5 bg-amber-50/60 border border-amber-200 rounded text-slate-700 text-xs">
      <span className="font-semibold text-amber-900">Livro por loja e banco único:</span> o livro
      abaixo é da LOJA selecionada — entradas somam, saídas subtraem e o saldo é recalculado linha a
      linha; o saldo final do mês vira o saldo inicial do mês seguinte (livro sem fim). A base de
      fornecedores é ÚNICA para L06 e L11: incluir, editar ou excluir um fornecedor em uma loja vale
      para as duas. Pagamentos via PIX entram no livro só quando marcados como Pago; lançamentos a
      pagar ainda não saíram do caixa.
    </div>
  )
}
