import React, { useEffect, useState } from 'react'
import type { Loja } from '@/types'
import {
  listarLogsEnvioMetas,
  dispararEnvioMetasLoteLojas,
  dispararEnvioMetasEmailLoja,
  type MetaEnvioLogItem,
} from '@/services/metasEnvioService'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { Send, RefreshCw, Mail, AlertCircle, CheckCircle2, Clock } from 'lucide-react'

interface PainelAcompanhamentoEnviosMetasProps {
  competencia: string
  lojas: Loja[]
  podeDisparar: boolean
}

const MESES = [
  { num: 1, nome: 'Janeiro' },
  { num: 2, nome: 'Fevereiro' },
  { num: 3, nome: 'Março' },
  { num: 4, nome: 'Abril' },
  { num: 5, nome: 'Maio' },
  { num: 6, nome: 'Junho' },
  { num: 7, nome: 'Julho' },
  { num: 8, nome: 'Agosto' },
  { num: 9, nome: 'Setembro' },
  { num: 10, nome: 'Outubro' },
  { num: 11, nome: 'Novembro' },
  { num: 12, nome: 'Dezembro' },
]

export const PainelAcompanhamentoEnviosMetas: React.FC<PainelAcompanhamentoEnviosMetasProps> = ({
  competencia: competenciaInicial,
  lojas,
  podeDisparar,
}) => {
  const [competencia, setCompetencia] = useState(competenciaInicial)
  const [logs, setLogs] = useState<MetaEnvioLogItem[]>([])
  const [loading, setLoading] = useState(false)
  const [disparandoLote, setDisparandoLote] = useState(false)
  const { toast } = useToast()

  const carregarLogs = async () => {
    setLoading(true)
    try {
      const dados = await listarLogsEnvioMetas(competencia)
      setLogs(dados)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarLogs()
  }, [competencia])

  const handleDispararLote = async () => {
    if (
      !window.confirm(
        `Confirma o disparo de envio das metas de ${competencia} para todas as lojas com e-mail cadastrado?`,
      )
    ) {
      return
    }
    setDisparandoLote(true)
    try {
      const res = await dispararEnvioMetasLoteLojas(competencia)
      toast({
        title: 'Disparo de metas concluído',
        description: `Enviados: ${res.enviados} | Sem e-mail: ${res.sem_email} | Erros: ${res.erros}`,
      })
      await carregarLogs()
    } catch (err: any) {
      toast({
        title: 'Erro ao disparar lote de metas',
        description: err?.message || 'Falha ao processar envio de e-mails.',
        variant: 'destructive',
      })
    } finally {
      setDisparandoLote(false)
    }
  }

  // Agrupa o status mais recente por loja
  // Se não houver log para uma loja no mês, calcula se tem e-mail ou não
  const logsPorLoja = new Map<string, MetaEnvioLogItem>()
  for (const log of logs) {
    if (!logsPorLoja.has(log.loja_id)) {
      logsPorLoja.set(log.loja_id, log)
    }
  }

  return (
    <div className="space-y-4">
      {/* Barra de controle */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-600 font-medium">Competência de Envio:</span>
          <input
            type="month"
            value={competencia}
            onChange={(e) => setCompetencia(e.target.value)}
            className="text-xs h-8 px-2 border border-slate-300 rounded-md bg-white font-mono"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={carregarLogs}
            disabled={loading}
            className="text-xs h-8 gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar status
          </Button>
        </div>

        {podeDisparar && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handleDispararLote}
              disabled={disparandoLote || loading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 gap-1.5 font-medium shadow-sm"
              title="Dispara o envio de e-mail com anexo para todas as lojas que possuem e-mail cadastrado"
            >
              <Send className={`w-3.5 h-3.5 ${disparandoLote ? 'animate-spin' : ''}`} />
              {disparandoLote ? 'Enviando...' : 'Disparar envio do mês agora (todas as lojas)'}
            </Button>
          </div>
        )}
      </div>

      {/* Tabela de Acompanhamento Linear por Loja */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Acompanhamento de Envios de Metas Diárias — {competencia}
            </h2>
            <p className="text-[11px] text-slate-500">
              O job mensal roda automaticamente todo dia 1º às 7h via Gmail conectado do gestor.
            </p>
          </div>
          <div className="text-[11px] text-slate-500">
            Total de Lojas: <strong className="text-slate-800">{lojas.length}</strong>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[10px]">
              <tr>
                <th className="p-2.5">Código</th>
                <th className="p-2.5">Nome da Loja</th>
                <th className="p-2.5">E-mail Cadastrado</th>
                <th className="p-2.5">WhatsApp Cadastrado</th>
                <th className="p-2.5">Status do Envio</th>
                <th className="p-2.5">Último Disparo</th>
                <th className="p-2.5">Detalhe / Mensagem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lojas.map((l) => {
                const log = logsPorLoja.get(l.id)
                const temEmail = Boolean((l.email_envio_metas || '').trim())
                const statusEfetivo = log ? log.status : temEmail ? 'pendente' : 'sem_email'

                let statusTexto = 'sem e-mail'
                let statusCor = 'text-slate-500'

                if (statusEfetivo === 'enviado') {
                  statusTexto = 'enviado'
                  statusCor = 'text-emerald-700 font-semibold'
                } else if (statusEfetivo === 'erro') {
                  statusTexto = 'erro'
                  statusCor = 'text-rose-700 font-semibold'
                } else if (statusEfetivo === 'pendente') {
                  statusTexto = 'não enviado ainda (aguardando job/disparo)'
                  statusCor = 'text-slate-600'
                }

                return (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">{l.codigo}</td>
                    <td className="p-2.5 font-medium text-slate-800">{l.nome}</td>
                    <td
                      className="p-2.5 font-mono text-[11px] text-slate-600 max-w-[220px] truncate"
                      title={l.email_envio_metas || ''}
                    >
                      {l.email_envio_metas || (
                        <span className="text-slate-400 italic">não informado</span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-slate-600">
                      {l.whatsapp_envio_metas || (
                        <span className="text-slate-400 italic">não informado</span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <span className={statusCor}>{statusTexto}</span>
                    </td>
                    <td className="p-2.5 text-[11px] text-slate-500 whitespace-nowrap">
                      {log ? (
                        <span>
                          {new Date(log.disparado_em || log.created).toLocaleString('pt-BR')}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td
                      className="p-2.5 text-[11px] text-slate-600 max-w-xs truncate"
                      title={log?.mensagem || ''}
                    >
                      {log?.mensagem ||
                        (temEmail
                          ? 'Aguardando próximo disparo mensal'
                          : 'Cadastre e-mail da loja em Cadastros Gerais')}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Histórico completo de disparos da competência */}
      {logs.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-2">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Histórico Detalhado de Disparos ({logs.length} registros)
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
            {logs.map((log) => (
              <div
                key={log.id}
                className="py-2 flex items-center justify-between gap-3 text-[11px]"
              >
                <div className="space-x-2">
                  <strong className="text-slate-900">
                    {log.loja_codigo} — {log.loja_nome}
                  </strong>
                  <span className="text-slate-400">|</span>
                  <span
                    className={
                      log.status === 'enviado'
                        ? 'text-emerald-700 font-semibold'
                        : log.status === 'erro'
                          ? 'text-rose-700 font-semibold'
                          : 'text-slate-500'
                    }
                  >
                    {log.status === 'enviado'
                      ? 'enviado'
                      : log.status === 'erro'
                        ? 'erro'
                        : 'sem e-mail'}
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="text-slate-600">{log.destinatarios || 'sem destinatário'}</span>
                </div>
                <div className="text-slate-400 whitespace-nowrap">
                  {new Date(log.disparado_em || log.created).toLocaleString('pt-BR')} (
                  {log.disparado_por})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
