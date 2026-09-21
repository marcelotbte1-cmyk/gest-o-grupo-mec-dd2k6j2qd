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
  updateColaborador,
  createContrato,
  createFeriasEvento,
  createFeriasPeriodo,
  createFolgaMovimento,
  getOrCreateCargo,
  listCargos,
  listColaboradores,
  deduplicarColaboradoresBanco,
} from '@/services/rh'

export const ImportacaoRH: React.FC = () => {
  const { toast } = useToast()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [progresso, setProgresso] = useState<string>('')

  // Resumo pós-importação
  interface ImportSummaryResult {
    colaboradoresCriados: number
    colaboradoresPreservados: number
    contratosCriados: number
    folgasCriadas: number
    feriasCriadas: number
    falhas: Array<{ linha: number; identificador: string; motivo: string; aba: string }>
  }
  const [resultadoFinal, setResultadoFinal] = useState<ImportSummaryResult | null>(null)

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
    setResultadoFinal(null)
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

  const reiniciarImportacao = () => {
    setParseResult(null)
    setResultadoFinal(null)
    setNomeArquivo('')
  }

  // Confirmar Importação e Gravar no Skip Cloud de forma resiliente
  const handleConfirmarImportacao = async () => {
    if (!parseResult) return

    setSalvando(true)
    setProgresso('Iniciando importação de dados para o PocketBase...')

    const falhas: Array<{ linha: number; identificador: string; motivo: string; aba: string }> = []
    let colaboradoresCriados = 0
    let colaboradoresPreservados = 0
    let contratosCriados = 0
    let folgasCriadas = 0
    let feriasCriadas = 0

    try {
      // (2) DEDUPLICAÇÃO PRÉVIA: antes de importar, deduplicar registros gêmeos já existentes no banco
      // (mesmo CPF numérico mantendo apenas o mais recente, e transferindo registros filhos)
      setProgresso('Deduplicando registros gêmeos no banco...')
      await deduplicarColaboradoresBanco()

      // Recarregar os dados mestre mais recentes (incluindo colaboradores já gravados e deduplicados)
      const [lList, cList, colabList] = await Promise.all([
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listCargos(),
        listColaboradores(),
      ])

      // 1. Criar ou Reconciliar Cargos
      setProgresso('Verificando e cadastrando cargos...')
      const cargoCache = new Map<string, string>()
      cList.forEach((c) => cargoCache.set(c.nome.toLowerCase().trim(), c.id))

      for (const colabRow of parseResult.colaboradores) {
        if (!colabRow.cargo_id && colabRow.cargo_nome) {
          const nomeClean = colabRow.cargo_nome.trim()
          if (!cargoCache.has(nomeClean.toLowerCase())) {
            try {
              const novoCargo = await createCargo(nomeClean)
              cargoCache.set(nomeClean.toLowerCase(), novoCargo.id)
              colabRow.cargo_id = novoCargo.id
            } catch (errCargo: any) {
              console.warn(`Erro ao criar cargo "${nomeClean}":`, errCargo)
            }
          } else {
            colabRow.cargo_id = cargoCache.get(nomeClean.toLowerCase())
          }
        }
      }

      // 2. Gravar/Reconciliar Colaboradores (Cadastro Mestre)
      // REQUISITO (2): Colaborador existente = SEMPRE preservado e ignorado, NUNCA atualizar!
      // Comparar CPF normalizado (somente dígitos) de ambos os lados e também nome completo normalizado.
      setProgresso('Reconciliando e gravando colaboradores (preservando existentes)...')
      const colabMapByCpf = new Map<string, string>() // CPF (somente dígitos) -> ID
      const colabMapByName = new Map<string, string>() // Nome normalizado -> ID

      colabList.forEach((ce) => {
        const cpfDigitos = (ce.cpf || '').replace(/\D/g, '')
        if (cpfDigitos) colabMapByCpf.set(cpfDigitos, ce.id)
        const nNorm = ce.nome_completo
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
        colabMapByName.set(nNorm, ce.id)
      })

      for (const colabRow of parseResult.colaboradores) {
        const cpfLimpo = colabRow.cpf ? colabRow.cpf.replace(/\D/g, '') : ''
        const nomeNorm = colabRow.nome_completo
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()

        let existingId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeNorm)

        if (existingId) {
          // REQUISITO (2): NUNCA atualizar colaborador existente! Preserva 100% dos dados já no sistema.
          colaboradoresPreservados++
          continue
        }

        // Se NÃO existe: CRIAR novo colaborador
        const lojaAtuanteDefinida = colabRow.loja_atuante_id || lList[0]?.id
        const lojaRegistroDefinida =
          colabRow.loja_registro_id || colabRow.loja_atuante_id || lList[0]?.id

        const payloadColab: Record<string, any> = {
          nome_completo: colabRow.nome_completo,
          situacao: colabRow.situacao,
          cargo_id: colabRow.cargo_id || undefined,
          loja_atuante_id: lojaAtuanteDefinida,
          loja_registro_id: lojaRegistroDefinida,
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
          possui_filhos: Boolean(colabRow.possui_filhos),
          qtd_filhos: Number(colabRow.qtd_filhos) || 0,
          contato_emergencia: colabRow.contato_emergencia || undefined,
          nome_mae: colabRow.nome_mae || undefined,
        }

        if (colabRow.estado_civil) {
          payloadColab.estado_civil = colabRow.estado_civil
        } else {
          payloadColab.estado_civil = ''
        }

        try {
          const rec = await createColaborador(payloadColab)
          existingId = rec.id
          colaboradoresCriados++

          if (cpfLimpo) colabMapByCpf.set(cpfLimpo, existingId)
          colabMapByName.set(nomeNorm, existingId)
        } catch (errColab: any) {
          console.error(`Erro ao gravar colaborador linha ${colabRow.originalIndex}:`, errColab)
          const msg =
            errColab?.data?.message ||
            errColab?.message ||
            JSON.stringify(errColab?.data?.data || {}) ||
            'Erro 400 ao gravar dados'
          falhas.push({
            linha: colabRow.originalIndex,
            identificador: colabRow.nome_completo || colabRow.cpf || 'Colaborador',
            motivo: msg,
            aba: 'Cadastro de Funcionários',
          })
        }
      }

      // 3. Gravar Contratos de Trabalho
      if (parseResult.contratos.length > 0) {
        setProgresso('Gravando histórico de contratos...')
        for (const contr of parseResult.contratos) {
          const cpfLimpo = contr.cpf ? contr.cpf.replace(/\D/g, '') : ''
          const nomeTrim = contr.nome_colaborador.toLowerCase().trim()
          const colabId = (cpfLimpo && colabMapByCpf.get(cpfLimpo)) || colabMapByName.get(nomeTrim)

          if (colabId && contr.data_inicio) {
            try {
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
              contratosCriados++
            } catch (errContr: any) {
              console.error(`Erro contrato linha ${contr.originalIndex}:`, errContr)
              falhas.push({
                linha: contr.originalIndex,
                identificador: contr.nome_colaborador,
                motivo: errContr?.message || 'Falha ao criar contrato',
                aba: 'Contratos',
              })
            }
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
            try {
              await createFolgaMovimento({
                colaborador_id: colabId,
                data: f.data,
                tipo: f.tipo,
                qtd_dias: f.qtd_dias,
                motivo: f.motivo || 'Importado via planilha',
                observacao: f.observacao || undefined,
                responsavel_id: user?.id,
              })
              folgasCriadas++
            } catch (errFolga: any) {
              console.error(`Erro folga linha ${f.originalIndex}:`, errFolga)
              falhas.push({
                linha: f.originalIndex,
                identificador: f.nome_colaborador,
                motivo: errFolga?.message || 'Falha ao registrar folga',
                aba: 'Folgas',
              })
            }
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
            try {
              const periodo = await createFeriasPeriodo({
                colaborador_id: colabId,
                inicio_aquisitivo: fer.inicio_aquisitivo,
                fim_aquisitivo: fer.fim_aquisitivo,
                limite_concessao: fer.limite_concessao,
                situacao: fer.situacao,
                dias_direito: 30,
              })
              feriasCriadas++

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
            } catch (errFer: any) {
              console.error(`Erro férias linha ${fer.originalIndex}:`, errFer)
              falhas.push({
                linha: fer.originalIndex,
                identificador: fer.nome_colaborador,
                motivo: errFer?.message || 'Falha ao registrar período de férias',
                aba: 'Férias',
              })
            }
          }
        }
      }

      // Atualizar dados mestres pós importação
      await carregarDadosMestre()

      const summary: ImportSummaryResult = {
        colaboradoresCriados,
        colaboradoresPreservados,
        contratosCriados,
        folgasCriadas,
        feriasCriadas,
        falhas,
      }
      setResultadoFinal(summary)

      if (falhas.length === 0) {
        toast({
          title: 'Importação concluída com sucesso!',
          description: `${colaboradoresCriados} colaboradores criados, ${colaboradoresPreservados} existentes preservados.`,
        })
      } else {
        toast({
          title: 'Importação concluída com avisos',
          description: `${colaboradoresCriados} criados, ${colaboradoresPreservados} preservados, com ${falhas.length} falha(s). Veja o resumo.`,
          variant: 'default',
        })
      }
    } catch (err: any) {
      console.error('Erro na importação assistida:', err)
      toast({
        title: 'Erro inesperado na importação',
        description: err?.message || 'Falha geral ao processar dados.',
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

      {/* Resumo Final Pós-Importação */}
      {resultadoFinal && (
        <Card className="border-emerald-200 bg-emerald-50/30 shadow-sm">
          <CardHeader className="pb-3 border-b border-emerald-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <CardTitle className="text-base text-slate-900">
                  Resumo do Processamento da Planilha
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={reiniciarImportacao}
                  className="text-xs"
                >
                  Importar Outra Planilha
                </Button>
                <Button
                  size="sm"
                  onClick={() => navigate('/rh/colaboradores')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  Ver Colaboradores
                </Button>
              </div>
            </div>
            <CardDescription className="text-xs text-slate-600">
              A importação foi processada de forma resiliente, linha a linha, sem interrupção.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 bg-white rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Colaboradores Criados
                </span>
                <span className="text-lg font-bold text-emerald-600 font-mono">
                  +{resultadoFinal.colaboradoresCriados}
                </span>
              </div>
              <div className="p-3 bg-white rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Colaboradores Preservados
                </span>
                <span className="text-lg font-bold text-slate-700 font-mono">
                  {resultadoFinal.colaboradoresPreservados}
                </span>
              </div>
              <div className="p-3 bg-white rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Contratos Registrados
                </span>
                <span className="text-lg font-bold text-slate-800 font-mono">
                  {resultadoFinal.contratosCriados}
                </span>
              </div>
              <div className="p-3 bg-white rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Folgas Registradas
                </span>
                <span className="text-lg font-bold text-slate-800 font-mono">
                  {resultadoFinal.folgasCriadas}
                </span>
              </div>
              <div className="p-3 bg-white rounded-lg border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Linhas com Falha
                </span>
                <span
                  className={`text-lg font-bold font-mono ${
                    resultadoFinal.falhas.length > 0 ? 'text-red-600' : 'text-slate-400'
                  }`}
                >
                  {resultadoFinal.falhas.length}
                </span>
              </div>
            </div>

            {/* Tabela de Falhas se houver */}
            {resultadoFinal.falhas.length > 0 ? (
              <div className="border border-red-200 rounded-lg overflow-hidden bg-white">
                <div className="bg-red-50 p-2.5 border-b border-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <span className="text-xs font-semibold text-red-900">
                    Detalhes das Linhas com Inconsistência ({resultadoFinal.falhas.length})
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="p-2">Linha</th>
                        <th className="p-2">Aba</th>
                        <th className="p-2">Identificador</th>
                        <th className="p-2">Motivo da Rejeição</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultadoFinal.falhas.map((f, i) => (
                        <tr key={i} className="hover:bg-red-50/30">
                          <td className="p-2 font-mono text-slate-500">#{f.linha}</td>
                          <td className="p-2 font-medium text-slate-700">{f.aba}</td>
                          <td className="p-2 font-semibold text-slate-800">{f.identificador}</td>
                          <td className="p-2 text-red-600 font-mono text-[11px]">{f.motivo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-emerald-100/50 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Nenhum erro encontrado! Todos os dados da planilha foram reconciliados e gravados
                perfeitamente.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Upload Zone */}
      {!parseResult ? (
        !resultadoFinal && (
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
                          <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Processando
                          Planilha...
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
        )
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
                onClick={reiniciarImportacao}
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
                          <th className="p-2.5">Ação Prevista</th>
                          <th className="p-2.5">Nome Completo</th>
                          <th className="p-2.5">Cargo</th>
                          <th className="p-2.5">Loja Atuante</th>
                          <th className="p-2.5">CPF</th>
                          <th className="p-2.5">Estado Civil</th>
                          <th className="p-2.5">Filhos</th>
                          <th className="p-2.5">Admissão</th>
                          <th className="p-2.5 text-center">Situação</th>
                          <th className="p-2.5 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parseResult.colaboradores.map((colab, idx) => {
                          const cpfDigits = colab.cpf ? colab.cpf.replace(/\D/g, '') : ''
                          const nomeNorm = colab.nome_completo
                            .toLowerCase()
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .trim()

                          const jaExiste = colaboradoresExistentes.some((ce) => {
                            const ceCpfDigits = (ce.cpf || '').replace(/\D/g, '')
                            if (cpfDigits && ceCpfDigits && ceCpfDigits === cpfDigits) return true
                            const ceNomeNorm = (ce.nome_completo || '')
                              .toLowerCase()
                              .normalize('NFD')
                              .replace(/[\u0300-\u036f]/g, '')
                              .trim()
                            return ceNomeNorm === nomeNorm
                          })

                          return (
                            <tr
                              key={idx}
                              className={
                                jaExiste
                                  ? 'bg-slate-50/70 hover:bg-slate-100/60 opacity-90'
                                  : colab.statusValidacao === 'alerta'
                                    ? 'bg-amber-50/50 hover:bg-amber-100/40'
                                    : 'hover:bg-slate-50'
                              }
                            >
                              <td className="p-2.5 font-mono text-slate-400 text-[10px]">
                                #{colab.originalIndex}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                {jaExiste ? (
                                  <Badge
                                    variant="secondary"
                                    className="bg-slate-200 text-slate-700 border-slate-300 text-[10px] font-semibold"
                                  >
                                    Preservado
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold"
                                  >
                                    Criar Novo
                                  </Badge>
                                )}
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
                              <td className="p-2.5">
                                <Select
                                  value={colab.estado_civil || 'nenhum'}
                                  onValueChange={(val) =>
                                    handleUpdateColabRow(
                                      idx,
                                      'estado_civil',
                                      val === 'nenhum' ? '' : val,
                                    )
                                  }
                                >
                                  <SelectTrigger className="h-7 text-xs w-32">
                                    <SelectValue placeholder="Não informado" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="nenhum">Não informado</SelectItem>
                                    <SelectItem value="Solteiro(a)">Solteiro(a)</SelectItem>
                                    <SelectItem value="Casado(a)">Casado(a)</SelectItem>
                                    <SelectItem value="Divorciado(a)">Divorciado(a)</SelectItem>
                                    <SelectItem value="Viúvo(a)">Viúvo(a)</SelectItem>
                                    <SelectItem value="União Estável">União Estável</SelectItem>
                                    <SelectItem value="Outro">Outro</SelectItem>
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="p-2.5 whitespace-nowrap text-[11px] text-slate-600">
                                {colab.possui_filhos ? (
                                  <span className="font-semibold text-slate-800">
                                    Sim ({colab.qtd_filhos})
                                  </span>
                                ) : (
                                  <span className="text-slate-400">Não (0)</span>
                                )}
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
                          )
                        })}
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
