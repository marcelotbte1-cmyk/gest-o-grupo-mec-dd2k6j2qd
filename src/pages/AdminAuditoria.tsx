import React, { useEffect, useState, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import type { AuditoriaRegistro } from '@/types'
import { ShieldCheck, Filter, Search, RotateCcw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export const AdminAuditoria: React.FC = () => {
  const [logs, setLogs] = useState<AuditoriaRegistro[]>([])
  const [loading, setLoading] = useState(true)
  const [filtroEntidade, setFiltroEntidade] = useState<string>('todas')
  const [buscaTexto, setBuscaTexto] = useState<string>('')

  const carregarLogs = async () => {
    setLoading(true)
    try {
      const res = await pb.collection('auditoria').getFullList<AuditoriaRegistro>({
        expand: 'usuario_id',
        sort: '-created',
      })
      setLogs(res)
    } catch (err) {
      console.error('Erro ao carregar auditoria:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarLogs()
  }, [])

  // Lista dinâmica de entidades únicas existentes nos registros
  const entidadesDisponiveis = useMemo(() => {
    const set = new Set<string>()
    logs.forEach((l) => {
      if (l.entidade) set.add(l.entidade)
    })
    return Array.from(set).sort()
  }, [logs])

  // Filtragem em memória (entidade + texto de busca)
  const logsFiltrados = useMemo(() => {
    return logs.filter((log) => {
      // Filtro por entidade (campo correto do banco)
      if (filtroEntidade !== 'todas' && log.entidade !== filtroEntidade) {
        return false
      }

      // Filtro por texto
      if (buscaTexto.trim() !== '') {
        const termo = buscaTexto.toLowerCase().trim()
        const entidadeMatch = (log.entidade || '').toLowerCase().includes(termo)
        const campoMatch = (log.campo || '').toLowerCase().includes(termo)
        const userMatch = (log.expand?.usuario_id?.name || '').toLowerCase().includes(termo)
        const justMatch = (log.justificativa || '').toLowerCase().includes(termo)
        const anteriorMatch = (log.valor_anterior || '').toLowerCase().includes(termo)
        const novoMatch = (log.valor_novo || '').toLowerCase().includes(termo)
        const idMatch = (log.registro_id || '').toLowerCase().includes(termo)

        if (
          !entidadeMatch &&
          !campoMatch &&
          !userMatch &&
          !justMatch &&
          !anteriorMatch &&
          !novoMatch &&
          !idMatch
        ) {
          return false
        }
      }

      return true
    })
  }, [logs, filtroEntidade, buscaTexto])

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
        <Button
          variant="outline"
          size="sm"
          onClick={carregarLogs}
          disabled={loading}
          className="text-xs self-start sm:self-auto"
        >
          <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      {/* Barra de Filtros: Filtro por Entidade (campo correto) e busca */}
      <Card className="border-slate-200 bg-white shadow-sm p-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
              <Filter className="w-3 h-3 text-slate-400" />
              Filtrar por Entidade:
            </label>
            <Select value={filtroEntidade} onValueChange={setFiltroEntidade}>
              <SelectTrigger className="h-8 text-xs bg-slate-50">
                <SelectValue placeholder="Todas as entidades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as entidades ({logs.length})</SelectItem>
                {entidadesDisponiveis.map((ent) => (
                  <SelectItem key={ent} value={ent}>
                    {ent} ({logs.filter((l) => l.entidade === ent).length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
              <Search className="w-3 h-3 text-slate-400" />
              Buscar em qualquer campo:
            </label>
            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="Buscar por usuário, ação, justificativa, valores..."
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                className="h-8 text-xs bg-slate-50"
              />
              {(filtroEntidade !== 'todas' || buscaTexto) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFiltroEntidade('todas')
                    setBuscaTexto('')
                  }}
                  className="h-8 text-xs text-slate-500 hover:text-slate-800 px-2"
                >
                  Limpar
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Registros de Auditoria ({logsFiltrados.length} de {logs.length})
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
                <th className="p-3">Ação / Campo</th>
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
              ) : logsFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Nenhum registro encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                logsFiltrados.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                      {new Date(log.created).toLocaleString('pt-BR')}
                    </td>
                    <td className="p-3 whitespace-nowrap font-medium text-slate-800">
                      {log.expand?.usuario_id?.name || 'Sistema'}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className="font-mono text-[11px] font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {log.entidade || '-'}
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-slate-900">{log.campo || 'Geral'}</td>
                    <td
                      className="p-3 text-slate-500 line-through max-w-xs truncate"
                      title={log.valor_anterior || ''}
                    >
                      {log.valor_anterior || '-'}
                    </td>
                    <td
                      className="p-3 text-emerald-700 font-medium max-w-xs truncate"
                      title={log.valor_novo || ''}
                    >
                      {log.valor_novo || '-'}
                    </td>
                    <td
                      className="p-3 text-slate-600 italic text-[11px] max-w-md break-words"
                      title={log.justificativa || ''}
                    >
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
