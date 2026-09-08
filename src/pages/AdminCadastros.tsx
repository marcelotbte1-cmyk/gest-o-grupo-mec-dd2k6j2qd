import React, { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Empresa, Loja, PDV, MeioPagamento, Regra } from '@/types'
import { Settings, Building2, Store, CreditCard, Cpu, Plus, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'

export const AdminCadastros: React.FC = () => {
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [meios, setMeios] = useState<MeioPagamento[]>([])
  const [regras, setRegras] = useState<Regra[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  const carregarTudo = async () => {
    try {
      setLoading(true)
      const [empRes, ljRes, meiosRes, regRes] = await Promise.all([
        pb.collection('empresas').getFullList<Empresa>({ sort: 'cnpj' }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo', expand: 'empresa_id' }),
        pb.collection('meios_pagamento').getFullList<MeioPagamento>({ sort: 'categoria,nome' }),
        pb.collection('regras').getFullList<Regra>({ sort: 'id_regra' }),
      ])
      setEmpresas(empRes)
      setLojas(ljRes)
      setMeios(meiosRes)
      setRegras(regRes)
    } catch (err) {
      console.error('Erro ao carregar cadastros:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarTudo()
  }, [])

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-amber-600" />
          Cadastros Gerais e Motor de Regras
        </h1>
        <p className="text-xs text-slate-500">
          Configuração centralizada dos 11 CNPJs, 11 Lojas, Meios de Pagamento e Catálogo do Motor
          de Regras
        </p>
      </div>

      <Tabs defaultValue="lojas" className="space-y-4">
        <TabsList className="bg-slate-200/80 p-1 text-xs">
          <TabsTrigger value="lojas" className="text-xs">
            11 Lojas
          </TabsTrigger>
          <TabsTrigger value="empresas" className="text-xs">
            11 CNPJs
          </TabsTrigger>
          <TabsTrigger value="meios" className="text-xs">
            Meios de Pagamento
          </TabsTrigger>
          <TabsTrigger value="regras" className="text-xs">
            Motor de Regras
          </TabsTrigger>
        </TabsList>

        {/* Tab Lojas */}
        <TabsContent value="lojas" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Lojas do Grupo MeC ({lojas.length})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Código</th>
                    <th className="p-3">Nome Fantasia</th>
                    <th className="p-3">Segmento</th>
                    <th className="p-3">Tipo / Cidade</th>
                    <th className="p-3">Gerente</th>
                    <th className="p-3 text-center">GIS</th>
                    <th className="p-3 text-center">Módulos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lojas.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{l.codigo}</td>
                      <td className="p-3 font-semibold text-slate-800">{l.nome}</td>
                      <td className="p-3 text-slate-600">{l.segmento}</td>
                      <td className="p-3 text-slate-500 text-[11px]">
                        {l.local_tipo} ({l.cidade})
                      </td>
                      <td className="p-3 text-slate-700">{l.gerente}</td>
                      <td className="p-3 text-center font-mono">
                        {l.percentual_gis ? `${l.percentual_gis * 100}%` : '-'}
                      </td>
                      <td className="p-3 text-center space-x-1">
                        {l.modulo_telemetria && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-amber-700 border-amber-300"
                          >
                            Temperatura
                          </Badge>
                        )}
                        {l.modulo_fornecedor && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-pink-700 border-pink-300"
                          >
                            Fornecedor
                          </Badge>
                        )}
                        {!l.modulo_telemetria && !l.modulo_fornecedor && (
                          <span className="text-slate-400 text-[10px]">Padrão</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Empresas */}
        <TabsContent value="empresas" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Cadastro dos 11 CNPJs
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">CNPJ</th>
                    <th className="p-3">Razão Social</th>
                    <th className="p-3">Nome Fantasia</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3">Observações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {empresas.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-slate-800 font-semibold">{e.cnpj}</td>
                      <td className="p-3 text-slate-700">{e.razao_social}</td>
                      <td className="p-3 font-medium text-slate-900">{e.nome_fantasia}</td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">{e.status}</Badge>
                      </td>
                      <td className="p-3 text-slate-500 text-[11px]">{e.observacoes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Meios de Pagamento */}
        <TabsContent value="meios" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Catálogo Global de Meios de Pagamento ({meios.length})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nome do Meio</th>
                    <th className="p-3">Categoria</th>
                    <th className="p-3">Operador / Adquirente</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {meios.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-900">{m.nome}</td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-[10px]">
                          {m.categoria}
                        </Badge>
                      </td>
                      <td className="p-3 text-slate-600">{m.operador || '-'}</td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">Ativo</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Regras do Motor */}
        <TabsContent value="regras" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Catálogo do Motor de Regras ({regras.length})
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Regras estruturadas com lógica, tolerância e ações parametrizadas (Aba 05_Regras)
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">Módulo</th>
                    <th className="p-3">Nome da Regra</th>
                    <th className="p-3">Lógica do Sistema</th>
                    <th className="p-3 text-center">Tolerância</th>
                    <th className="p-3 text-center">Prioridade</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regras.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-amber-700">{r.id_regra}</td>
                      <td className="p-3 text-slate-600 font-medium">{r.modulo}</td>
                      <td className="p-3 font-semibold text-slate-900">{r.nome}</td>
                      <td className="p-3 text-slate-600 text-[11px] max-w-sm truncate">
                        {r.logica}
                      </td>
                      <td className="p-3 text-center font-mono">
                        {r.tolerancia != null ? `± ${r.tolerancia}` : 'N/A'}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${r.prioridade === 'Crítica' ? 'text-red-700 border-red-300' : 'text-slate-600'}`}
                        >
                          {r.prioridade}
                        </Badge>
                      </td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">{r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
export default AdminCadastros
