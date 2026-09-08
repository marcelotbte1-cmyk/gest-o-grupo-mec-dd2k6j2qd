import React, { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { AuditoriaRegistro } from '@/types'
import { ShieldCheck, Filter, Clock, User, FileText } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export const AdminAuditoria: React.FC = () => {
  const [logs, setLogs] = useState<AuditoriaRegistro[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    pb.collection('auditoria')
      .getFullList<AuditoriaRegistro>({
        expand: 'usuario_id',
        sort: '-created',
      })
      .then((res) => {
        setLogs(res)
        setLoading(false)
      })
  }, [])

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-amber-600" />
          Trilha de Auditoria Imutável (R007)
        </h1>
        <p className="text-xs text-slate-500">
          Registro legal e histórico de todas as alterações, transições de status e justificativas
          no sistema
        </p>
      </div>

      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Registros de Auditoria ({logs.length})
          </CardTitle>
          <span className="text-[10px] text-slate-400">Somente Leitura • Gravação Automática</span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Data e Hora</th>
                <th className="p-3">Usuário</th>
                <th className="p-3">Entidade</th>
                <th className="p-3">Campo Alterado</th>
                <th className="p-3">Valor Anterior</th>
                <th className="p-3">Valor Novo</th>
                <th className="p-3">Justificativa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Carregando trilha de auditoria...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Nenhum registro de auditoria gravado até o momento.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                      {new Date(log.created).toLocaleString('pt-BR')}
                    </td>
                    <td className="p-3 whitespace-nowrap font-medium text-slate-800">
                      {log.expand?.usuario_id?.name || 'Sistema'}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px] text-slate-700">
                        {log.entidade}
                      </Badge>
                    </td>
                    <td className="p-3 font-semibold text-slate-900">{log.campo || 'Geral'}</td>
                    <td className="p-3 text-slate-500 line-through">{log.valor_anterior || '-'}</td>
                    <td className="p-3 text-emerald-700 font-medium">{log.valor_novo || '-'}</td>
                    <td className="p-3 text-slate-600 italic text-[11px] max-w-xs truncate">
                      {log.justificativa || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
export default AdminAuditoria
