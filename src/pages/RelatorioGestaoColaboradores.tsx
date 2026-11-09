import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  FileSpreadsheet,
  Printer,
  Filter,
  Users,
  Building,
  Briefcase,
  Clock,
  Calendar,
  CheckCircle2,
  XCircle,
  HelpCircle,
  AlertTriangle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  listColaboradores,
  listCargos,
  listContratosByColaborador,
  listSituacoesContrato,
  AuxiliarRHItem,
} from '@/services/rh'
import { Colaborador, ContratoTrabalho, Loja, Empresa, Cargo } from '@/types'
import { formatarDataBR, getNomeCurtoLoja, formatarPrimeiroESegundoNome } from '@/lib/formatters'
import { calcularStatusContrato } from '@/lib/contratos'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'

export function RelatorioGestaoColaboradores() {
  const { lojaAtiva, canAccessAllStores, lojasAutorizadas, can, isAdmin } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [contratosMap, setContratosMap] = useState<Map<string, ContratoTrabalho>>(new Map())
  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [situacoesContrato, setSituacoesContrato] = useState<AuxiliarRHItem[]>([])

  // Filtros
  const [filtroStatus, setFiltroStatus] = useFiltroPersistente<'Todos' | 'Ativos' | 'Inativos'>(
    'rh_relatorio_gestao',
    'status',
    'Todos',
  )
  const [filtroEmpresaCnpj, setFiltroEmpresaCnpj] = useFiltroPersistente<string>(
    'rh_relatorio_gestao',
    'empresaCnpj',
    'all',
  )
  const [filtroLojaAtuante, setFiltroLojaAtuante] = useFiltroPersistente<string>(
    'relatorio_gestao_colaboradores',
    'loja_atuante',
    canAccessAllStores ? 'all' : lojaAtiva?.id || 'all',
  )
  const [filtroLojaRegistro, setFiltroLojaRegistro] = useFiltroPersistente<string>(
    'relatorio_gestao_colaboradores',
    'loja_registro',
    canAccessAllStores ? 'all' : lojaAtiva?.id || 'all',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva) {
      if (filtroLojaAtuante === 'all') setFiltroLojaAtuante(lojaAtiva.id)
      if (filtroLojaRegistro === 'all') setFiltroLojaRegistro(lojaAtiva.id)
    }
  }, [
    canAccessAllStores,
    lojaAtiva,
    filtroLojaAtuante,
    filtroLojaRegistro,
    setFiltroLojaAtuante,
    setFiltroLojaRegistro,
  ])

  const [filtroCargo, setFiltroCargo] = useFiltroPersistente<string>(
    'rh_relatorio_gestao',
    'cargo',
    'all',
  )
  const [filtroSituacao, setFiltroSituacao] = useFiltroPersistente<string>(
    'rh_relatorio_gestao',
    'situacao',
    'all',
  )
  const [filtroVinculo, setFiltroVinculo] = useFiltroPersistente<'all' | 'Experiência' | 'Efetivo'>(
    'rh_relatorio_gestao',
    'vinculo',
    'all',
  )
  const [buscaTexto, setBuscaTexto] = useFiltroPersistente<string>(
    'rh_relatorio_gestao',
    'busca',
    '',
  )

  const carregarDados = async () => {
    try {
      setLoading(true)
      const [colabs, cgs, ljList, empList, sitContr] = await Promise.all([
        listColaboradores({ situacao: 'all' }),
        listCargos(false),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        pb.collection('empresas').getFullList<Empresa>({ sort: 'nome_fantasia' }),
        listSituacoesContrato(false),
      ])

      // Buscar contratos vigentes de todos os colaboradores
      const todosContratos = await pb
        .collection('contratos_trabalho')
        .getFullList<ContratoTrabalho>({
          filter: 'excluido_em = null',
          sort: '-data_inicio',
        })

      const mapContratos = new Map<string, ContratoTrabalho>()
      // Atribuir o contrato mais recente não excluído por colaborador
      for (const c of todosContratos) {
        if (!mapContratos.has(c.colaborador_id)) {
          mapContratos.set(c.colaborador_id, c)
        }
      }

      setColaboradores(colabs)
      setContratosMap(mapContratos)
      setCargos(cgs)
      setLojas(ljList)
      setEmpresas(empList)
      setSituacoesContrato(sitContr)
    } catch (err: any) {
      console.error('Erro ao carregar dados do relatório:', err)
      toast({
        title: 'Erro ao carregar relatório',
        description: err?.message || 'Falha ao buscar colaboradores.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  // Filtragem e cálculo de cada linha
  const dadosProcessados = useMemo(() => {
    return colaboradores
      .map((colab) => {
        const contrato = contratosMap.get(colab.id)
        const statusExp = calcularStatusContrato(contrato, colab)

        // Situação única da fonte de verdade
        const situacaoFinal =
          contrato?.situacao === 'Inativo' ||
          colab.situacao === 'Inativo' ||
          contrato?.situacao === 'Rescindido' ||
          statusExp.descricao === 'Inativo'
            ? 'Inativo'
            : contrato?.situacao || colab.situacao || 'Ativo'

        const isInativo = situacaoFinal === 'Inativo' || situacaoFinal === 'Rescindido'
        const lojaAtu = lojas.find((l) => l.id === colab.loja_atuante_id)
        const lojaReg = lojas.find(
          (l) => l.id === (colab.loja_registro_id || colab.loja_atuante_id),
        )
        const empresa = empresas.find(
          (ep) => ep.id === lojaReg?.empresa_id || ep.id === lojaAtu?.empresa_id,
        )

        // Data de término da experiência
        let dataTerminoExp: string | null = null
        if (contrato?.contrato_experiencia) {
          dataTerminoExp = contrato.segunda_prorrogacao || contrato.primeira_prorrogacao || null
        }

        // Dias restantes limpos
        let diasRestantesDesc = statusExp.tipoVinculo === 'Efetivo' ? '-' : statusExp.descricao

        return {
          colaborador: colab,
          contrato,
          statusExp,
          situacaoFinal,
          isInativo,
          tipoVinculo: statusExp.tipoVinculo,
          lojaAtuanteNome: lojaAtu ? `${lojaAtu.codigo} - ${lojaAtu.nome}` : '-',
          lojaRegistroNome: lojaReg ? `${lojaReg.codigo} - ${lojaReg.nome}` : '-',
          empresaCnpj: empresa?.cnpj || '-',
          empresaNome: empresa?.nome_fantasia || '-',
          cargoNome: colab.expand?.cargo_id?.nome || '-',
          dataAdmissaoFormatada: formatarDataBR(colab.data_admissao),
          dataRescisaoFormatada: formatarDataBR(colab.data_rescisao || contrato?.data_rescisao),
          dataTerminoExpFormatada: formatarDataBR(dataTerminoExp),
          diasRestantesDesc,
        }
      })
      .filter((item) => {
        // Filtro Ativos/Inativos/Todos
        if (filtroStatus === 'Ativos' && item.isInativo) return false
        if (filtroStatus === 'Inativos' && !item.isInativo) return false

        // Filtro CNPJ Empresa
        if (filtroEmpresaCnpj !== 'all') {
          if (item.empresaCnpj !== filtroEmpresaCnpj) return false
        }

        // Filtro Loja Atuante
        if (filtroLojaAtuante !== 'all') {
          if (item.colaborador.loja_atuante_id !== filtroLojaAtuante) return false
        }

        // Filtro Loja Registro
        if (filtroLojaRegistro !== 'all') {
          const regId = item.colaborador.loja_registro_id || item.colaborador.loja_atuante_id
          if (regId !== filtroLojaRegistro) return false
        }

        // Filtro Cargo
        if (filtroCargo !== 'all') {
          if (item.colaborador.cargo_id !== filtroCargo) return false
        }

        // Filtro Situação
        if (filtroSituacao !== 'all') {
          if (item.situacaoFinal !== filtroSituacao) return false
        }

        // Filtro Vínculo
        if (filtroVinculo !== 'all') {
          if (item.tipoVinculo !== filtroVinculo) return false
        }

        // Busca por nome
        if (buscaTexto.trim()) {
          const b = buscaTexto.toLowerCase()
          if (!item.colaborador.nome_completo.toLowerCase().includes(b)) return false
        }

        return true
      })
  }, [
    colaboradores,
    contratosMap,
    lojas,
    empresas,
    filtroStatus,
    filtroEmpresaCnpj,
    filtroLojaAtuante,
    filtroLojaRegistro,
    filtroCargo,
    filtroSituacao,
    filtroVinculo,
    buscaTexto,
  ])

  // KPIs de Resumo
  const totalEncontrados = dadosProcessados.length
  const totalAtivos = dadosProcessados.filter((d) => !d.isInativo).length
  const totalInativos = dadosProcessados.filter((d) => d.isInativo).length
  const totalExperiencia = dadosProcessados.filter((d) => d.tipoVinculo === 'Experiência').length
  const totalEfetivos = dadosProcessados.filter((d) => d.tipoVinculo === 'Efetivo').length

  const handleImprimir = () => {
    window.print()
  }

  const temPermissaoRelatorio = isAdmin || can('relatorio_gestao', 'visualizar')

  if (!temPermissaoRelatorio) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-slate-300" />
        <h2 className="text-lg font-bold text-slate-800">Acesso Restrito</h2>
        <p className="text-sm text-slate-500 max-w-md">
          Você não possui permissão para visualizar o Relatório de Gestão de Colaboradores.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto print:p-0 print:m-0 print:max-w-none">
      {/* CABEÇALHO PARA IMPRESSÃO (visível apenas na impressão A4) */}
      <div className="hidden print:block pb-4 mb-4 border-b border-slate-300">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-bold uppercase tracking-tight text-slate-900">
              Grupo MeC — Relatório de Gestão de Colaboradores
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Quadro funcional consolidado | Loja Atuante, Loja Registro, Vínculos e Prazos de
              Experiência
            </p>
          </div>
          <div className="text-right text-xs text-slate-500 font-mono">
            <div>
              Emissão: {new Date().toLocaleDateString('pt-BR')} às{' '}
              {new Date().toLocaleTimeString('pt-BR')}
            </div>
            <div>Total de Registros: {totalEncontrados}</div>
          </div>
        </div>

        {/* Resumo de filtros na impressão */}
        <div className="mt-2 text-[10px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-200 grid grid-cols-4 gap-2">
          <div>
            <strong>Filtro Status:</strong> {filtroStatus}
          </div>
          <div>
            <strong>Vínculo:</strong> {filtroVinculo === 'all' ? 'Todos' : filtroVinculo}
          </div>
          <div>
            <strong>Ativos / Inativos:</strong> {totalAtivos} / {totalInativos}
          </div>
          <div>
            <strong>Experiência / Efetivos:</strong> {totalExperiencia} / {totalEfetivos}
          </div>
        </div>
      </div>

      {/* CABEÇALHO TELA NORMAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-amber-600" />
              Relatório de Gestão de Colaboradores
            </h1>
            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300">
              Auditoria e Controle
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Visão gerencial corporativa com filtros combinados, conferência de lojas
            atuante/registro, prazos de experiência e impressão sem dados sensíveis (LGPD).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handleImprimir}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-9 flex items-center gap-1.5 shadow-sm"
          >
            <Printer className="w-4 h-4" />
            Imprimir Relatório (A4 / PDF)
          </Button>
        </div>
      </div>

      {/* CARDS DE RESUMO / KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 print:grid print:grid-cols-5 print:gap-2">
        <Card className="border-slate-200 shadow-sm bg-white print:border-slate-300">
          <CardContent className="p-3">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">
              Total Geral
            </span>
            <span className="text-xl font-bold text-slate-900">{totalEncontrados}</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm bg-white print:border-slate-300">
          <CardContent className="p-3">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Ativos</span>
            <span className="text-xl font-bold text-emerald-700">{totalAtivos}</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm bg-white print:border-slate-300">
          <CardContent className="p-3">
            <span className="text-[10px] uppercase font-bold text-red-600 block">Inativos</span>
            <span className="text-xl font-bold text-red-700">{totalInativos}</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm bg-white print:border-slate-300">
          <CardContent className="p-3">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">
              Experiência
            </span>
            <span className="text-xl font-bold text-amber-700">{totalExperiencia}</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm bg-white print:border-slate-300">
          <CardContent className="p-3">
            <span className="text-[10px] uppercase font-bold text-blue-600 block">Efetivos</span>
            <span className="text-xl font-bold text-blue-700">{totalEfetivos}</span>
          </CardContent>
        </Card>
      </div>

      {/* FILTROS COMBINÁVEIS (ocultos na impressão) */}
      <Card className="border-slate-200 shadow-sm bg-white print:hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-amber-600" />
            Filtros do Relatório
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFiltroStatus('Todos')
              setFiltroEmpresaCnpj('all')
              setFiltroLojaAtuante('all')
              setFiltroLojaRegistro('all')
              setFiltroCargo('all')
              setFiltroSituacao('all')
              setFiltroVinculo('all')
              setBuscaTexto('')
            }}
            className="text-xs text-slate-500 h-7"
          >
            Limpar Filtros
          </Button>
        </CardHeader>

        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar Colaborador</Label>
              <Input
                placeholder="Nome..."
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                className="text-xs h-8"
              />
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Status</Label>
              <Select value={filtroStatus} onValueChange={(v) => setFiltroStatus(v as any)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Todos">Todos (Ativos + Inativos)</SelectItem>
                  <SelectItem value="Ativos">Apenas Ativos</SelectItem>
                  <SelectItem value="Inativos">Apenas Inativos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Empresa / CNPJ</Label>
              <Select value={filtroEmpresaCnpj} onValueChange={setFiltroEmpresaCnpj}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as empresas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as empresas</SelectItem>
                  {empresas.map((emp) => (
                    <SelectItem key={emp.id} value={emp.cnpj}>
                      {emp.nome_fantasia} ({emp.cnpj})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Tipo de Vínculo</Label>
              <Select value={filtroVinculo} onValueChange={(v) => setFiltroVinculo(v as any)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Vínculos</SelectItem>
                  <SelectItem value="Experiência">Contrato de Experiência</SelectItem>
                  <SelectItem value="Efetivo">Colaborador Efetivo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Loja Atuante</Label>
              <Select value={filtroLojaAtuante} onValueChange={setFiltroLojaAtuante}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as lojas" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="all">Todas as lojas</SelectItem>}
                  {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Loja de Registro</Label>
              <Select value={filtroLojaRegistro} onValueChange={setFiltroLojaRegistro}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as lojas" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="all">Todas as lojas</SelectItem>}
                  {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Cargo</Label>
              <Select value={filtroCargo} onValueChange={setFiltroCargo}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todos os cargos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os cargos</SelectItem>
                  {cargos.map((cg) => (
                    <SelectItem key={cg.id} value={cg.id}>
                      {cg.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Situação Contratual</Label>
              <Select value={filtroSituacao} onValueChange={setFiltroSituacao}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as situações" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as situações</SelectItem>
                  <SelectItem value="Ativo">Ativo</SelectItem>
                  <SelectItem value="Inativo">Inativo</SelectItem>
                  {situacoesContrato.map((sc) => (
                    <SelectItem key={sc.id} value={sc.nome}>
                      {sc.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* TABELA DE DADOS (com suporte a impressão e quebra A4) */}
      <Card className="border-slate-200 shadow-sm bg-white print:border-none print:shadow-none">
        <CardContent className="p-0">
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] print:bg-slate-100 print:text-black">
                <tr className="print:table-header-group">
                  <th className="p-2.5 font-bold">Colaborador</th>
                  <th className="p-2.5 font-bold">Cargo</th>
                  <th className="p-2.5 font-bold">Loja Atuante</th>
                  <th className="p-2.5 font-bold">Loja Registro</th>
                  <th className="p-2.5 font-bold text-center">Vínculo</th>
                  <th className="p-2.5 font-bold text-center">Situação</th>
                  <th className="p-2.5 font-bold text-center">Admissão</th>
                  <th className="p-2.5 font-bold text-center">Rescisão</th>
                  <th className="p-2.5 font-bold text-center">Término Exp.</th>
                  <th className="p-2.5 font-bold text-right">Dias Restantes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 print:divide-slate-300">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-500">
                      Carregando relatório de colaboradores...
                    </td>
                  </tr>
                ) : dadosProcessados.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-500">
                      Nenhum colaborador encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  dadosProcessados.map((item) => (
                    <tr
                      key={item.colaborador.id}
                      className="hover:bg-slate-50 print:hover:bg-transparent print:text-[10px]"
                    >
                      <td className="p-2.5 font-medium text-slate-900">
                        {item.colaborador.nome_completo}
                      </td>
                      <td className="p-2.5 text-slate-600">{item.cargoNome}</td>
                      <td className="p-2.5 text-slate-800">{item.lojaAtuanteNome}</td>
                      <td className="p-2.5 text-slate-600">{item.lojaRegistroNome}</td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            item.tipoVinculo === 'Experiência'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.tipoVinculo}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            item.isInativo
                              ? 'bg-red-600 text-white'
                              : item.situacaoFinal === 'Ativo' || item.situacaoFinal === 'Efetivado'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-600 text-white'
                          }`}
                        >
                          {item.situacaoFinal}
                        </span>
                      </td>
                      <td className="p-2.5 text-center font-mono text-[11px] text-slate-600">
                        {item.dataAdmissaoFormatada}
                      </td>
                      <td className="p-2.5 text-center font-mono text-[11px] text-slate-600">
                        {item.dataRescisaoFormatada || '-'}
                      </td>
                      <td className="p-2.5 text-center font-mono text-[11px] text-slate-600">
                        {item.dataTerminoExpFormatada || '-'}
                      </td>
                      <td className="p-2.5 text-right font-medium text-slate-800">
                        {item.diasRestantesDesc}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default RelatorioGestaoColaboradores
