import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  SlidersHorizontal,
  Building,
  Store,
  ShieldCheck,
  Scale,
  DollarSign,
  Info,
} from 'lucide-react'
import { BeneficiosTiposTab } from '@/components/rh/BeneficiosTiposTab'
import { SindicatosTab } from '@/components/rh/SindicatosTab'
import { ParametrosLojaPerfilTab } from '@/components/rh/ParametrosLojaPerfilTab'

export function PoliticaSalarial() {
  const { hasAccessRH } = useAuth()
  const [activeTab, setActiveTab] = useState<'parametros_lojas' | 'beneficios' | 'sindicatos'>(
    'parametros_lojas',
  )

  const { perfil, isAdmin } = useAuth()
  const temAcessoPolitica =
    hasAccessRH || perfil === 'Financeiro' || perfil === 'Administrador' || isAdmin

  if (!temAcessoPolitica) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-slate-300" />
        <h2 className="text-lg font-bold text-slate-800">Acesso Restrito</h2>
        <p className="text-sm text-slate-500 max-w-md">
          Apenas usuários com perfil Administrador, Financeiro ou Recursos Humanos têm permissão
          para gerenciar as políticas salariais e parâmetros de remuneração do Grupo MeC.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Scale className="w-6 h-6 text-amber-600" />
            Política Salarial — Camada 1: Configuração
          </h1>
          <p className="text-xs text-slate-500 mt-1 max-w-3xl">
            Gestão estrutural da política salarial do Grupo MeC (59 colaboradores: 19 lideranças +
            40 funcionários). Parametrização das lojas L01 a L11 + Matriz/Escritório, pisos por
            carga horária (6h/8h), cargo de confiança (40% calculado automaticamente), sindicatos,
            catálogo de benefícios ("por dentro" e "por fora") e regras de bônus.
          </p>
        </div>
      </div>

      {/* Box de Instrução e Regras da Etapa 1 */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-slate-700 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">
            Estrutura da Camada 1 (Configuração da Matriz Salarial)
          </p>
          <p className="text-slate-600">
            • <strong>Catálogo de Benefícios:</strong> 4 tipos de cálculo (fixo mensal, %
            faturamento, por dia trabalhado, por loja gerenciada) e flag tributária (por dentro /
            por fora).
            <br />• <strong>Sindicatos:</strong> Convenções coletivas com pisos 6h/8h, cesta básica
            compulsória, VR diário e VR diferenciado domingo/feriado (L01).
            <br />• <strong>Parâmetros por Loja + Perfil:</strong> Vigência, pisos, adicionais de
            confiança automáticos e regra de bônus PE fixo (R$ 100,00 nas Lojas 04, 09 e 10). Itens
            "a negociar" são campos livres para ajuste contínuo pelo RH.
          </p>
        </div>
      </div>

      {/* Tabs Principais da Camada 1 */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
        <TabsList className="bg-slate-100 p-1 border border-slate-200">
          <TabsTrigger value="parametros_lojas" className="text-xs flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5 text-amber-600" />
            Parâmetros por Loja + Perfil
          </TabsTrigger>
          <TabsTrigger value="beneficios" className="text-xs flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Catálogo de Benefícios / Remuneração
          </TabsTrigger>
          <TabsTrigger value="sindicatos" className="text-xs flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5" />
            Sindicatos e Cláusulas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="parametros_lojas" className="space-y-4">
          <ParametrosLojaPerfilTab />
        </TabsContent>

        <TabsContent value="beneficios" className="space-y-4">
          <BeneficiosTiposTab />
        </TabsContent>

        <TabsContent value="sindicatos" className="space-y-4">
          <SindicatosTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
export default PoliticaSalarial
