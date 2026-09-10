import React, { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { UsuarioLoja, PerfilUsuario } from '@/types'
import { Users, Shield, Lock, CheckCircle2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export const AdminUsuarios: React.FC = () => {
  const [usuarios, setUsuarios] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    pb.collection('users')
      .getFullList({ sort: 'name' })
      .then((res) => {
        setUsuarios(res)
        setLoading(false)
      })
  }, [])

  const matrizPerfis: {
    perfil: PerfilUsuario
    modulo: string
    ver: string
    criar: string
    corrigir: string
    aprovar: string
    conciliar: string
    dadosPessoaisRh: string
    dashGrupo: string
    config: string
  }[] = [
    {
      perfil: 'Funcionário',
      modulo: 'Financeiro (Restrito)',
      ver: 'Própria loja',
      criar: 'Sim',
      corrigir: 'Não',
      aprovar: 'Não',
      conciliar: 'Não',
      dadosPessoaisRh: 'Sem acesso',
      dashGrupo: 'Não',
      config: 'Não',
    },
    {
      perfil: 'Gerente',
      modulo: 'Financeiro (Restrito)',
      ver: 'Própria loja',
      criar: 'Sim',
      corrigir: 'Controlada (R007)',
      aprovar: 'Não',
      conciliar: 'Não',
      dadosPessoaisRh: 'Sem acesso',
      dashGrupo: 'Não',
      config: 'Não',
    },
    {
      perfil: 'Auxiliar financeiro',
      modulo: 'Ambos (RH + Financeiro)',
      ver: 'Todas',
      criar: 'Sim',
      corrigir: 'Controlada (R007)',
      aprovar: 'Não',
      conciliar: 'Não',
      dadosPessoaisRh: 'Visualização Parcial',
      dashGrupo: 'Não',
      config: 'Não',
    },
    {
      perfil: 'Financeiro',
      modulo: 'Ambos (RH + Financeiro)',
      ver: 'Todas',
      criar: 'Sim',
      corrigir: 'Sim',
      aprovar: 'Sim',
      conciliar: 'Sim',
      dadosPessoaisRh: 'Total (Desmascarado)',
      dashGrupo: 'Sim',
      config: 'Não',
    },
    {
      perfil: 'Administrador',
      modulo: 'Todos (RH + Financeiro + Admin)',
      ver: 'Todas',
      criar: 'Sim',
      corrigir: 'Sim',
      aprovar: 'Sim',
      conciliar: 'Sim',
      dadosPessoaisRh: 'Total (Master)',
      dashGrupo: 'Sim',
      config: 'Sim',
    },
  ]

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-6 h-6 text-amber-600" />
          Usuários e Matriz de Permissões
        </h1>
        <p className="text-xs text-slate-500">
          Controle de acesso baseado em papéis (RBAC) e segregação por lojas autorizadas
        </p>
      </div>

      {/* Matriz de Perfis (Projeto Funcional) */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-amber-600" />
            Matriz Oficial de Perfis e Permissões do Grupo MeC
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Perfil</th>
                <th className="p-3">Módulos</th>
                <th className="p-3">Visualização</th>
                <th className="p-3 text-center">Criar</th>
                <th className="p-3 text-center">Corrigir</th>
                <th className="p-3 text-center">Aprovar</th>
                <th className="p-3 text-center">Conciliação</th>
                <th className="p-3 text-center">Dados Sensíveis RH</th>
                <th className="p-3 text-center">Configurar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrizPerfis.map((p) => (
                <tr key={p.perfil} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{p.perfil}</td>
                  <td className="p-3">
                    <Badge variant="outline" className="text-[10px] font-normal">
                      {p.modulo}
                    </Badge>
                  </td>
                  <td className="p-3 text-slate-600">{p.ver}</td>
                  <td className="p-3 text-center text-emerald-700 font-semibold">{p.criar}</td>
                  <td className="p-3 text-center font-medium text-slate-700">{p.corrigir}</td>
                  <td className="p-3 text-center">
                    <span
                      className={
                        p.aprovar === 'Sim' ? 'text-emerald-700 font-bold' : 'text-slate-400'
                      }
                    >
                      {p.aprovar}
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    <span
                      className={
                        p.conciliar === 'Sim' ? 'text-emerald-700 font-bold' : 'text-slate-400'
                      }
                    >
                      {p.conciliar}
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    <span
                      className={
                        p.dadosPessoaisRh.includes('Total')
                          ? 'text-emerald-700 font-bold'
                          : p.dadosPessoaisRh.includes('Parcial')
                            ? 'text-amber-700 font-medium'
                            : 'text-red-600'
                      }
                    >
                      {p.dadosPessoaisRh}
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    <span
                      className={p.config === 'Sim' ? 'text-amber-700 font-bold' : 'text-slate-400'}
                    >
                      {p.config}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Lista de Usuários do Sistema */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Usuários Cadastrados ({usuarios.length})
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Nome</th>
                <th className="p-3">E-mail</th>
                <th className="p-3">Data de Criação</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usuarios.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="p-3 font-semibold text-slate-900">{u.name || 'Sem nome'}</td>
                  <td className="p-3 text-slate-600 font-mono text-[11px]">{u.email}</td>
                  <td className="p-3 text-slate-500 text-[11px]">
                    {new Date(u.created).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="p-3 text-center">
                    <Badge className="bg-emerald-600 text-white text-[10px]">Ativo</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
export default AdminUsuarios
