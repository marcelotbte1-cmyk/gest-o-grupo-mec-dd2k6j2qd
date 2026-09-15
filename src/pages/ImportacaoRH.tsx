import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as XLSX from 'xlsx'
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Users,
  Building,
  Briefcase,
  CalendarCheck,
  Palmtree,
  FileText,
  ArrowRight,
  RefreshCw,
  Eye,
  Check,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import type { Cargo, Colaborador, Loja } from '@/types'
import {
  parsePlanilhaRH,
  type PlanilhaRHParseResult,
  type RowColaboradorImport,
  type RowContratoImport,
  type RowFolgaImport,
  type RowFeriasImport,
} from '@/lib/rhParser'
import { paraDataInput } from '@/lib/formatters'
import {
  createCargo,
  createColaborador,
  createContrato,
  createFeriasEvento,
  createFeriasPeriodo,
  createFolgaMovimento,
  getOrCreateCargo,
  listCargos,
  listColaboradores,
} from '@/services/rh'

export const ImportacaoRH: React.FC = () => {
  const { toast } = useToast()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [progresso, setProgresso] = useState<string>('')

  // Dados do Sistema para Reconciliação
  const [lojas, setLojas] = useState<Loja[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [colaboradoresExistentes, setColaboradoresExistentes] = useState<Colaborador[]>([])

  // Arquivo & Resultado
  const [nomeArquivo, setNomeArquivo] = useState<string>('')
  const [parseResult, setParseResult] = useState<PlanilhaRHParseResult | null>(null)

  // Abas de Prévia
  const [activeTab, setActiveTab] = useState<'colaboradores' | 'contratos' | 'folgas' | 'ferias'>(
    'colaboradores',
  )

  const carregarDadosMestre = async () => {
    try {
      const [lList, cList, colabList] = await Promise.all([
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listCargos(),
        listColaboradores(),
      ])
      setLojas(lList)
      setCargos(cList)
      setColaboradoresExistentes(colabList)
    } catch (err) {
      console.error('Erro ao carregar dados mestres para reconciliação:', err)
    }
  }

  useEffect(() => {
    carregarDadosMestre()
  }, [])

  // Processar o arquivo carregado
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setNomeArquivo(file.name)
    setLoading(true)

    const reader = new FileReader()
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true })
        const parsed = parsePlanilhaRH(workbook, lojas, cargos, colaboradoresExistentes)
        setParseResult(parsed)
        toast({
          title: 'Planilha processada com sucesso',
          description: `${parsed.colaboradores.length} colaboradores, ${parsed.contratos.length} contratos, ${parsed.folgas.length} folgas e ${parsed.ferias.length} registros de férias detectados.`,
        })
      } catch (err: any) {
        console.error('Erro ao processar XLSX:', err)
        toast({
          title: 'Erro ao ler arquivo Excel',
          description: err?.message || 'Verifique se o arquivo é um .xlsx válido.',
          variant: 'destructive',
        })
      } finally {
        setLoading(false)
      }
    }
    reader.readAsBinaryString(file)
  }

  // Atualizar colaborador editado na prévia
  const handleUpdateColabRow = (index: number, field: keyof RowColaboradorImport, val: any) => {
    if (!parseResult) return
    const updated = [...parseResult.colaboradores]
    const row = { ...updated[index], [field]: val }

    // Revalidar
    const erros: string[] = []
    if (!row.loja_atuante_id) erros.push('Selecione a loja atuante')
    row.statusValidacao = erros.length > 0 ? 'alerta' : 'valido'
    row.erros = erros

    updated[index] = row
    setParseResult({ ...parseResult, colaboradores: updated })
  }

  // Confirmar Importação e Gravar no Skip Cloud
  const handleConfirmarImportacao = async () => {
    if (!parseResult) return

    setSalvando(true)
    setProgresso('Iniciando importação de dados para o PocketBase...')

    try {
      // 1. Criar ou Reconciliar Cargos
      setProgresso('Verificando e cadastrando cargos...')
      const cargoCache = new Map<string, string>()
      cargos.forEach((c) => cargoCache.set(c.nome.toLowerCase().trim(), c.id))

      for (const colabRow of parseResult.colaboradores) {
        if (!colabRow.cargo_id && colabRow.cargo_nome) {
          const nomeClean = colabRow.cargo_nome.trim()
          if (!cargoCache.has(nomeClean.toLowerCase())) {
            const novoCargo = await createCargo(nomeClean)
            cargoCache.set(nomeClean.toLowerCase(), novoCargo.id)
            colabRow.cargo_id = novoCargo.id
          } else {
            colabRow.cargo_id = cargoCache.get(nomeClean.toLowerCase())
          }
        }
      }

      // 2. Gravar Colaboradores (Cadastro Mestre)
      setProgresso('Gravando colaboradores...')
      const colabMapByCpf = new Map<string, string>() // CPF -> ID
      const colabMapByName = new Map<string, string>() // Nome -> ID

      // Preencher com existentes
      colaboradoresExistentes.forEach((ce) => {
        if (ce.cpf) colabMapByCpf.set(ce.cpf.replace(/\D/g, ''), ce.id)
        colabMapByName.set(ce.nome_completo.toLowerCase().trim(), ce.id)
      })

      let criados = 0
      for (const colabRow of parseResult.colaboradores) {
        const cpfLimpo = colabRow.cpf ? colabRow.cpf.replace(/\D/g, '') : ''
        const nomeTrim = colabRow.nome_completo.toLowerCase().trim()

        let colabId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeTrim)

        if (!colabId) {
          const rec = await createColaborador({
            nome_completo: colabRow.nome_completo,
            situacao: colabRow.situacao,
            cargo_id: colabRow.cargo_id,
            loja_atuante_id: colabRow.loja_atuante_id || lojas[0]?.id,
            loja_registro_id: colabRow.loja_registro_id || colabRow.loja_atuante_id || lojas[0]?.id,
            data_admissao: colabRow.data_admissao || undefined,
            data_nascimento: colabRow.data_nascimento || undefined,
            cpf: colabRow.cpf || undefined,
            rg: colabRow.rg || undefined,
            ctps: colabRow.ctps || undefined,
            pis: colabRow.pis || undefined,
            celular: colabRow.celular || undefined,
            email: colabRow.email || undefined,
            endereco: colabRow.endereco || undefined,
            complemento: colabRow.complemento || undefined,
            bairro: colabRow.bairro || undefined,
            cidade: colabRow.cidade || undefined,
            cep: colabRow.cep || undefined,
            estado_civil: (colabRow.estado_civil as any) || 'Solteiro(a)',
            possui_filhos: colabRow.possui_filhos,
            qtd_filhos: colabRow.qtd_filhos,
            contato_emergencia: colabRow.contato_emergencia || undefined,
            nome_mae: colabRow.nome_mae || undefined,
          })
          colabId = rec.id
          criados++
        }

        if (cpfLimpo) colabMapByCpf.set(cpfLimpo, colabId)
        colabMapByName.set(nomeTrim, colabId)
      }

      // 3. Gravar Contratos de Trabalho
      if (parseResult.contratos.length > 0) {
        setProgresso('Gravando histórico de contratos...')
        for (const contr of parseResult.contratos) {
          const cpfLimpo = contr.cpf ? contr.cpf.replace(/\D/g, '') : ''
          const nomeTrim = contr.nome_colaborador.toLowerCase().trim()
          const colabId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeTrim)

          if (colabId && contr.data_inicio) {
            await createContrato({
              colaborador_id: colabId,
              data_inicio: contr.data_inicio,
              primeira_prorrogacao: contr.primeira_prorrogacao || undefined,
              segunda_prorrogacao: contr.segunda_prorrogacao || undefined,
              contrato_experiencia: contr.contrato_experiencia,
              situacao: contr.situacao,
              data_rescisao: contr.data_rescisao || undefined,
              observacoes: contr.observacoes || undefined,
            })
          }
        }
      }

      // 4. Gravar Livro de Folgas
      if (parseResult.folgas.length > 0) {
        setProgresso('Gravando movimentações de folga...')
        for (const f of parseResult.folgas) {
          const cpfLimpo = f.cpf ? f.cpf.replace(/\D/g, '') : ''
          const nomeTrim = f.nome_colaborador.toLowerCase().trim()
          const colabId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeTrim)

          if (colabId && f.data) {
            await createFolgaMovimento({
              colaborador_id: colabId,
              data: f.data,
              tipo: f.tipo,
              qtd_dias: f.qtd_dias,
              motivo: f.motivo || 'Importado via planilha',
              observacao: f.observacao || undefined,
              responsavel_id: user?.id,
            })
          }
        }
      }

      // 5. Gravar Períodos e Eventos de Férias
      if (parseResult.ferias.length > 0) {
        setProgresso('Gravando períodos e eventos de férias...')
        for (const fer of parseResult.ferias) {
          const cpfLimpo = fer.cpf ? fer.cpf.replace(/\D/g, '') : ''
          const nomeTrim = fer.nome_colaborador.toLowerCase().trim()
          const colabId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeTrim)

          if (colabId && fer.inicio_aquisitivo && fer.fim_aquisitivo) {
            const periodo = await createFeriasPeriodo({
              colaborador_id: colabId,
              inicio_aquisitivo: fer.inicio_aquisitivo,
              fim_aquisitivo: fer.fim_aquisitivo,
              limite_concessao: fer.limite_concessao,
              situacao: fer.situacao,
              dias_direito: 30,
            })

            if (fer.inicio_planejado || fer.inicio_realizado) {
              await createFeriasEvento({
                periodo_id: periodo.id,
                inicio_planejado: fer.inicio_planejado || undefined,
                fim_planejado: fer.fim_planejado || undefined,
                dias_planejados: fer.dias_planejados || undefined,
                venda_abono_dias: fer.venda_abono_dias || undefined,
                inicio_realizado: fer.inicio_realizado || undefined,
                fim_realizado: fer.fim_realizado || undefined,
                dias_realizados: fer.dias_realizados || undefined,
              })
            }
          }
        }
      }

      toast({
        title: 'Importação concluída com sucesso!',
        description: 'Todos os registros foram integrados ao banco de dados do RH.',
      })
      navigate('/rh/colaboradores')
    } catch (err: any) {
      console.error('Erro na importação assistida:', err)
      toast({
        title: 'Erro ao importar dados',
        description: err?.message || 'Falha ao gravar registros.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
      setProgresso('')
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-amber-600" />
            Importação Assistida de Planilha RH
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Suporte para planilhas completas com abas de Cadastro, Contratos, Controle de Folgas e
            Férias.
          </p>
        </div>

        <Link to="/rh/colaboradores">
          <Button variant="outline" size="sm" className="text-xs">
            Voltar aos Colaboradores
          </Button>
        </Link>
      </div>

      {/* Upload Zone */}
      {!parseResult ? (
        <Card className="border-2 border-dashed border-amber-300 bg-amber-50/20 hover:bg-amber-50/40 transition-colors">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Selecione ou arraste a planilha Excel (.xlsx)
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                A importação assistida lê as abas de cadastro, folgas, férias e contratos,
                reconcilia nomes de loja com a coleção existente e normaliza CPF/datas.
              </p>
            </div>

            <div className="inline-block">
              <Input
                type="file"
                id="file_input_rh"
                accept=".xlsx,.xls"
                onChange={handleFileUpload}
                className="hidden"
                disabled={loading}
              />
              <label htmlFor="file_input_rh">
                <Button
                  asChild
                  variant="default"
                  size="sm"
                  disabled={loading}
                  className="bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                >
                  <span>
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Processando Planilha...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 mr-2" /> Escolher Arquivo Excel
                      </>
                    )}
                  </span>
                </Button>
              </label>
            </div>
          </CardContent>
        </Card>
      ) : (
        /* Painel com Prévia Editável e Reconciliação */
        <div className="space-y-4">
          {/* Card Resumo do Parse */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="border-slate-200 shadow-sm bg-white">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Colaboradores
                </span>
                <span className="text-xl font-bold text-slate-900 font-mono">
                  {parseResult.resumo.totalColaboradores}
                </span>
                <span className="text-[10px] text-emerald-600 block mt-0.5">
                  ✓ {parseResult.resumo.colaboradoresValidos} prontos para gravar
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm bg-white">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Contratos Detectados
                </span>
                <span className="text-xl font-bold text-slate-900 font-mono">
                  {parseResult.resumo.totalContratos}
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm bg-white">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Movimentos de Folga
                </span>
                <span className="text-xl font-bold text-slate-900 font-mono">
                  {parseResult.resumo.totalFolgas}
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm bg-white">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Períodos de Férias
                </span>
                <span className="text-xl font-bold text-slate-900 font-mono">
                  {parseResult.resumo.totalFerias}
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Barra de Ações da Importação */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-amber-50/50 border border-amber-200 rounded-lg">
            <div className="text-xs text-amber-900">
              Arquivo: <strong>{nomeArquivo}</strong> — Revise ou edite dados diretamente na tabela
              abaixo antes de gravar.
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setParseResult(null)}
                disabled={salvando}
                className="text-xs"
              >
                Cancelar / Trocar Arquivo
              </Button>

              <Button
                size="sm"
                onClick={handleConfirmarImportacao}
                disabled={salvando}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {salvando ? (
                  <>
                    <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />{' '}
                    {progresso || 'Gravando...'}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 mr-1.5" /> Confirmar e Gravar Dados no Banco
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Tabs com Prévia Editável */}
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as any)}
            className="space-y-4"
          >
            <TabsList className="bg-slate-100 p-1 border border-slate-200">
              <TabsTrigger value="colaboradores" className="text-xs flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                1. Colaboradores ({parseResult.colaboradores.length})
              </TabsTrigger>
              <TabsTrigger value="contratos" className="text-xs flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                2. Contratos ({parseResult.contratos.length})
              </TabsTrigger>
              <TabsTrigger value="folgas" className="text-xs flex items-center gap-1.5">
                <CalendarCheck className="w-3.5 h-3.5" />
                3. Folgas ({parseResult.folgas.length})
              </TabsTrigger>
              <TabsTrigger value="ferias" className="text-xs flex items-center gap-1.5">
                <Palmtree className="w-3.5 h-3.5" />
                4. Férias ({parseResult.ferias.length})
              </TabsTrigger>
            </TabsList>

            {/* ABA 1: PRÉVIA DE COLABORADORES */}
            <TabsContent value="colaboradores" className="space-y-4">
              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5">Linha</th>
                          <th className="p-2.5">Nome Completo</th>
                          <th className="p-2.5">Cargo</th>
                          <th className="p-2.5">Loja Atuante (Reconciliada)</th>
                          <th className="p-2.5">CPF (Texto)</th>
                          <th className="p-2.5">Admissão</th>
                          <th className="p-2.5">Celular</th>
                          <th className="p-2.5 text-center">Situação</th>
                          <th className="p-2.5 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parseResult.colaboradores.map((colab, idx) => (
                          <tr
                            key={idx}
                            className={
                              colab.statusValidacao === 'alerta'
                                ? 'bg-amber-50/50 hover:bg-amber-100/40'
                                : 'hover:bg-slate-50'
                            }
                          >
                            <td className="p-2.5 font-mono text-slate-400 text-[10px]">
                              #{colab.originalIndex}
                            </td>
                            <td className="p-2.5 font-semibold text-slate-800">
                              <Input
                                value={colab.nome_completo}
                                onChange={(e) =>
                                  handleUpdateColabRow(idx, 'nome_completo', e.target.value)
                                }
                                className="h-7 text-xs w-48 font-medium"
                              />
                            </td>
                            <td className="p-2.5">
                              <Input
                                value={colab.cargo_nome}
                                onChange={(e) =>
                                  handleUpdateColabRow(idx, 'cargo_nome', e.target.value)
                                }
                                className="h-7 text-xs w-36"
                              />
                            </td>
                            <td className="p-2.5">
                              <Select
                                value={colab.loja_atuante_id || ''}
                                onValueChange={(val) =>
                                  handleUpdateColabRow(idx, 'loja_atuante_id', val)
                                }
                              >
                                <SelectTrigger className="h-7 text-xs w-40">
                                  <SelectValue placeholder="Selecione a loja" />
                                </SelectTrigger>
                                <SelectContent>
                                  {lojas.map((l) => (
                                    <SelectItem key={l.id} value={l.id}>
                                      {l.codigo} - {l.nome}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="p-2.5 font-mono">
                              <Input
                                value={colab.cpf}
                                onChange={(e) => handleUpdateColabRow(idx, 'cpf', e.target.value)}
                                className="h-7 text-xs w-32 font-mono"
                              />
                            </td>
                            <td className="p-2.5 font-mono">
                              <Input
                                type="date"
                                value={paraDataInput(colab.data_admissao)}
                                onChange={(e) =>
                                  handleUpdateColabRow(idx, 'data_admissao', e.target.value)
                                }
                                className="h-7 text-xs w-32 font-mono"
                              />
                            </td>
                            <td className="p-2.5">
                              <Input
                                value={colab.celular}
                                onChange={(e) =>
                                  handleUpdateColabRow(idx, 'celular', e.target.value)
                                }
                                className="h-7 text-xs w-32"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <Badge
                                variant="outline"
                                className={
                                  colab.situacao === 'Ativo'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-700'
                                }
                              >
                                {colab.situacao}
                              </Badge>
                            </td>
                            <td className="p-2.5 text-center">
                              {colab.statusValidacao === 'valido' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" />
                              ) : (
                                <span
                                  className="inline-flex items-center text-amber-600 text-[10px] font-semibold"
                                  title={colab.erros.join(', ')}
                                >
                                  <AlertTriangle className="w-3.5 h-3.5 mr-1" /> Revisar
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA 2: PRÉVIA DE CONTRATOS */}
            <TabsContent value="contratos" className="space-y-4">
              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5">Colaborador</th>
                          <th className="p-2.5">CPF</th>
                          <th className="p-2.5">Data Início</th>
                          <th className="p-2.5">1ª Prorrogação</th>
                          <th className="p-2.5">2ª Prorrogação</th>
                          <th className="p-2.5">Situação</th>
                          <th className="p-2.5">Observações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parseResult.contratos.map((c, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2.5 font-semibold text-slate-800">
                              {c.nome_colaborador}
                            </td>
                            <td className="p-2.5 font-mono text-slate-600">{c.cpf || '-'}</td>
                            <td className="p-2.5 font-mono text-slate-700">
                              {c.data_inicio || '-'}
                            </td>
                            <td className="p-2.5 font-mono text-slate-700">
                              {c.primeira_prorrogacao || '-'}
                            </td>
                            <td className="p-2.5 font-mono text-slate-700">
                              {c.segunda_prorrogacao || '-'}
                            </td>
                            <td className="p-2.5">
                              <Badge variant="outline">{c.situacao}</Badge>
                            </td>
                            <td className="p-2.5 text-slate-500 truncate max-w-xs">
                              {c.observacoes || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA 3: PRÉVIA DE FOLGAS */}
            <TabsContent value="folgas" className="space-y-4">
              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5">Colaborador</th>
                          <th className="p-2.5">Data</th>
                          <th className="p-2.5">Tipo</th>
                          <th className="p-2.5 text-center">Qtd Dias</th>
                          <th className="p-2.5">Motivo</th>
                          <th className="p-2.5">Observação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parseResult.folgas.map((f, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2.5 font-semibold text-slate-800">
                              {f.nome_colaborador}
                            </td>
                            <td className="p-2.5 font-mono text-slate-700">{f.data}</td>
                            <td className="p-2.5">
                              <Badge variant="outline">{f.tipo}</Badge>
                            </td>
                            <td className="p-2.5 text-center font-mono font-bold">{f.qtd_dias}d</td>
                            <td className="p-2.5 text-slate-700">{f.motivo}</td>
                            <td className="p-2.5 text-slate-500 truncate max-w-xs">
                              {f.observacao || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA 4: PRÉVIA DE FÉRIAS */}
            <TabsContent value="ferias" className="space-y-4">
              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto max-h-[500px]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5">Colaborador</th>
                          <th className="p-2.5">Período Aquisitivo</th>
                          <th className="p-2.5">Limite Concessão</th>
                          <th className="p-2.5">Planejado</th>
                          <th className="p-2.5">Realizado</th>
                          <th className="p-2.5 text-center">Abono Pecuniário</th>
                          <th className="p-2.5 text-center">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parseResult.ferias.map((fer, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2.5 font-semibold text-slate-800">
                              {fer.nome_colaborador}
                            </td>
                            <td className="p-2.5 font-mono text-slate-700">
                              {fer.inicio_aquisitivo} até {fer.fim_aquisitivo}
                            </td>
                            <td className="p-2.5 font-mono text-slate-700">
                              {fer.limite_concessao}
                            </td>
                            <td className="p-2.5 font-mono text-amber-800">
                              {fer.inicio_planejado
                                ? `${fer.inicio_planejado} até ${fer.fim_planejado} (${fer.dias_planejados}d)`
                                : '-'}
                            </td>
                            <td className="p-2.5 font-mono text-emerald-800 font-medium">
                              {fer.inicio_realizado
                                ? `${fer.inicio_realizado} até ${fer.fim_realizado} (${fer.dias_realizados}d)`
                                : '-'}
                            </td>
                            <td className="p-2.5 text-center font-mono">
                              {fer.venda_abono_dias ? `${fer.venda_abono_dias}d` : '-'}
                            </td>
                            <td className="p-2.5 text-center">
                              <Badge variant="outline">{fer.situacao}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  )
}

export default ImportacaoRH
