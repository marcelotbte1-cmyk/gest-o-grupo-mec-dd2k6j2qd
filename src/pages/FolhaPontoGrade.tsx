import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Clock,
  ArrowLeft,
  Save,
  CheckCircle,
  AlertTriangle,
  Calendar,
  Building2,
  User,
  Coffee,
  ShieldAlert,
  Info,
  CalendarRange,
  Lock,
  Unlock,
  Printer,
  Sparkles,
  Ban,
} from 'lucide-react'
import { Layout } from '@/components/Layout'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import type {
  PontoFolha,
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  Loja,
  StatusFolhaPonto,
} from '@/types'
import {
  obterFolhaPonto,
  listarLancamentosFolha,
  salvarGradePonto,
  obterHorarioLoja,
  listarCampanhas,
} from '@/services/ponto'
import { minutosParaHora, horaParaMinutos, recalcularEValidarGrade } from '@/lib/pontoCalculos'

export function FolhaPontoGrade() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, can, isAdmin } = useAuth()

  const [folha, setFolha] = useState<PontoFolha | null>(null)
  const [lancamentos, setLancamentos] = useState<PontoLancamentoDiario[]>([])
  const [horarioLoja, setHorarioLoja] = useState<PontoLojaHorario | null>(null)
  const [campanhasLoja, setCampanhasLoja] = useState<PontoCampanha[]>([])

  const [carregando, setCarregando] = useState<boolean>(true)
  const [salvando, setSalvando] = useState<boolean>(false)

  // Carrega os dados da folha e lançamentos
  const carregarDados = useCallback(async () => {
    if (!id) return
    setCarregando(true)
    try {
      const f = await obterFolhaPonto(id)
      setFolha(f)

      const l = await listarLancamentosFolha(id)
      setLancamentos(l)

      if (f.loja_atuante_id) {
        const [horario, camp] = await Promise.all([
          obterHorarioLoja(f.loja_atuante_id),
          listarCampanhas(f.loja_atuante_id, f.competencia_ano),
        ])
        setHorarioLoja(horario)
        setCampanhasLoja(camp)
      }
    } catch (err) {
      console.error('Erro ao carregar folha:', err)
      toast.error('Erro ao carregar detalhes da folha de ponto.')
    } finally {
      setCarregando(false)
    }
  }, [id])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  // Recálculo dinâmico na memória a cada digitação de batida ou folga
  const {
    lancamentosAtualizados,
    saldoNormalMinutos,
    saldoFeriadoMinutos,
    totalTrabalhadoMinutos,
    temBloqueio7Dias,
    errosBloqueio,
    totalAlertasVermelhos,
  } = useMemo(() => {
    if (!folha) {
      return {
        lancamentosAtualizados: lancamentos,
        saldoNormalMinutos: 0,
        saldoFeriadoMinutos: 0,
        totalTrabalhadoMinutos: 0,
        temBloqueio7Dias: false,
        errosBloqueio: [],
        totalAlertasVermelhos: 0,
      }
    }

    const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'

    return recalcularEValidarGrade(
      lancamentos,
      folha.tipo_jornada,
      isShopping,
      horarioLoja,
      campanhasLoja,
    )
  }, [lancamentos, folha, horarioLoja, campanhasLoja])

  // Manipulador de alteração de campo em um dia da grade
  const handleAlterarCampo = (index: number, campo: keyof PontoLancamentoDiario, valor: any) => {
    setLancamentos((prev) => {
      const novos = [...prev]
      novos[index] = {
        ...novos[index],
        [campo]: valor,
      }
      return novos
    })
  }

  // Preencher horário padrão de acordo com a loja e escala
  const handlePreencherPadrao = (index: number) => {
    const item = lancamentos[index]
    if (!item || !folha) return

    // Padrão do turno: 15min antes da abertura da loja e 15min após o fechamento, ou jornada prevista
    const eh6h = folha.tipo_jornada === '6h'

    if (eh6h) {
      // 6h diárias com 30min de intervalo
      handleAlterarCampo(index, 'eh_folga', false)
      handleAlterarCampo(index, 'entrada', '10:00')
      handleAlterarCampo(index, 'intervalo1_saida', '13:00')
      handleAlterarCampo(index, 'intervalo1_retorno', '13:30')
      handleAlterarCampo(index, 'intervalo2_saida', '')
      handleAlterarCampo(index, 'intervalo2_retorno', '')
      handleAlterarCampo(index, 'saida', '16:30')
    } else {
      // 8h diárias (7h20 de trabalho em shopping ou 8h em rua) + 1h de intervalo
      const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'
      handleAlterarCampo(index, 'eh_folga', false)

      if (isShopping) {
        // Shopping: 7h20 de trabalho + 1h almoço = 8h20 permanência
        handleAlterarCampo(index, 'entrada', '10:00')
        handleAlterarCampo(index, 'intervalo1_saida', '14:00')
        handleAlterarCampo(index, 'intervalo1_retorno', '15:00')
        handleAlterarCampo(index, 'intervalo2_saida', '')
        handleAlterarCampo(index, 'intervalo2_retorno', '')
        handleAlterarCampo(index, 'saida', '18:20')
      } else {
        // Rua: seg-sex 8h + 1h = 9h permanência; sábado reduzido 4h
        if (item.dia_semana === 'SAB') {
          handleAlterarCampo(index, 'entrada', '09:00')
          handleAlterarCampo(index, 'intervalo1_saida', '')
          handleAlterarCampo(index, 'intervalo1_retorno', '')
          handleAlterarCampo(index, 'intervalo2_saida', '')
          handleAlterarCampo(index, 'intervalo2_retorno', '')
          handleAlterarCampo(index, 'saida', '13:00')
        } else {
          handleAlterarCampo(index, 'entrada', '09:00')
          handleAlterarCampo(index, 'intervalo1_saida', '13:00')
          handleAlterarCampo(index, 'intervalo1_retorno', '14:00')
          handleAlterarCampo(index, 'intervalo2_saida', '')
          handleAlterarCampo(index, 'intervalo2_retorno', '')
          handleAlterarCampo(index, 'saida', '18:00')
        }
      }
    }
  }

  // Ação de Salvar
  const handleSalvar = async (statusFinal?: StatusFolhaPonto) => {
    if (!folha) return

    // BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga
    if (temBloqueio7Dias) {
      toast.error(
        'BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga identificado! A CLT proíbe 7 dias seguidos de trabalho. Não é permitido salvar.',
        { duration: 8000 },
      )
      return
    }

    setSalvando(true)
    try {
      const resp = await salvarGradePonto(
        folha.id,
        lancamentosAtualizados,
        folha.tipo_jornada,
        folha.expand?.loja_atuante_id || null,
        statusFinal || folha.status,
        user?.id,
      )

      setFolha(resp.folha)
      setLancamentos(resp.lancamentos)

      toast.success(
        statusFinal === 'Conferida'
          ? 'Folha conferida e homologada com sucesso!'
          : 'Grade de ponto salva com sucesso!',
      )
    } catch (err: any) {
      console.error('Erro ao salvar grade:', err)
      toast.error(err.message || 'Falha ao salvar grade de ponto.')
    } finally {
      setSalvando(false)
    }
  }

  const podeEditar =
    isAdmin ||
    can('ponto', 'editar') ||
    (can('colaboradores', 'editar') && folha?.status !== 'Conferida')

  if (carregando) {
    return (
      <Layout>
        <div className="p-12 text-center text-xs text-slate-500">
          <Clock className="w-6 h-6 text-amber-500 animate-spin mx-auto mb-2" />
          Carregando grade diária da folha de ponto...
        </div>
      </Layout>
    )
  }

  if (!folha) {
    return (
      <Layout>
        <div className="p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">Folha de ponto não encontrada</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/rh/folhas-ponto')}
            className="mt-4 text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Voltar para listagem
          </Button>
        </div>
      </Layout>
    )
  }

  const colab = folha.expand?.colaborador_id
  const loja = folha.expand?.loja_atuante_id

  return (
    <Layout>
      <div className="space-y-5 max-w-[1400px] mx-auto p-3 md:p-6">
        {/* Barra Superior */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => navigate('/rh/folhas-ponto')}
              className="h-8 w-8 text-slate-600 hover:text-slate-900 shrink-0"
              title="Voltar"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                  {folha.titulo}
                </h1>
                <Badge
                  variant="outline"
                  className={
                    folha.tipo_jornada === '8h'
                      ? 'border-blue-300 text-blue-700 bg-blue-50 text-[10px]'
                      : 'border-purple-300 text-purple-700 bg-purple-50 text-[10px]'
                  }
                >
                  {folha.tipo_jornada === '8h' ? '8h (44h sem)' : '6h (36h sem)'}
                </Badge>
                {folha.status === 'Conferida' ? (
                  <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px]">
                    <CheckCircle className="w-3 h-3 mr-1 inline" />
                    Conferida
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-amber-300 text-amber-800 bg-amber-50 text-[10px]"
                  >
                    Em preenchimento
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Funcionário: <strong className="text-slate-800">{colab?.nome_completo}</strong> (
                {colab?.expand?.cargo_id?.nome || 'Sem cargo'}) • Loja Atuante:{' '}
                <strong className="text-slate-800">
                  {loja?.codigo} - {loja?.nome}
                </strong>{' '}
                ({loja?.local_tipo})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-8 text-xs text-slate-700 hover:bg-slate-100"
            >
              <Printer className="w-3.5 h-3.5 mr-1" />
              Imprimir
            </Button>

            {podeEditar && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={salvando}
                  onClick={() => handleSalvar()}
                  className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Rascunho</span>
                </Button>

                {folha.status !== 'Conferida' ? (
                  <Button
                    size="sm"
                    disabled={salvando || temBloqueio7Dias}
                    onClick={() => handleSalvar('Conferida')}
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-sm"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Concluir & Conferir</span>
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={salvando}
                    onClick={() => handleSalvar('Em preenchimento')}
                    className="h-8 text-xs text-slate-600 hover:text-slate-900"
                  >
                    <Unlock className="w-3.5 h-3.5 mr-1" />
                    Reabrir para Edição
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {/* ALERTA CRÍTICO: Bloqueio 7 dias consecutivos */}
        {temBloqueio7Dias && (
          <div className="bg-red-50 border-2 border-red-500 rounded-lg p-3 text-red-900 flex items-start gap-3 shadow-md animate-pulse">
            <Ban className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-bold text-sm text-red-800 uppercase tracking-wide">
                Bloqueio Absoluto: 7º Dia Consecutivo Sem Folga Detectado
              </h4>
              <p className="text-xs text-red-700">
                A Consolidação das Leis do Trabalho (CLT) proíbe rigorosamente o trabalho por 7 dias
                seguidos sem descanso semanal remunerado (DSR). A gravação e conclusão desta folha
                estão bloqueadas até que seja inserida a folha devida.
              </p>
              <ul className="list-disc list-inside text-[11px] font-semibold text-red-800 pt-1">
                {errosBloqueio.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Alerta de Advertências em Vermelho (permitindo salvar) */}
        {totalAlertasVermelhos > 0 && !temBloqueio7Dias && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-rose-900 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                Existem <strong>{totalAlertasVermelhos} inconsistência(s)</strong> em vermelho na
                grade (extras excessivas, intervalos reduzidos ou descanso &lt;11h). O salvamento é
                permitido para justificativa, mas confira as anotações.
              </span>
            </div>
          </div>
        )}

        {/* Cards de Resumo e Banco de Horas Separado */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Card className="border-slate-200 bg-white">
            <CardContent className="p-3">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Total Trabalhado
              </div>
              <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
                {minutosParaHora(totalTrabalhadoMinutos)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Soma de todas as batidas</div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-3">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Saldo Normal (Créd/Déb)
              </div>
              <div
                className={`text-lg font-bold font-mono mt-0.5 ${
                  saldoNormalMinutos > 0
                    ? 'text-emerald-600'
                    : saldoNormalMinutos < 0
                      ? 'text-red-600'
                      : 'text-slate-700'
                }`}
              >
                {minutosParaHora(saldoNormalMinutos, true)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Banco de horas regular</div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-3">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Saldo Domingo / Feriado
              </div>
              <div
                className={`text-lg font-bold font-mono mt-0.5 ${
                  saldoFeriadoMinutos > 0
                    ? 'text-indigo-600'
                    : saldoFeriadoMinutos < 0
                      ? 'text-red-600'
                      : 'text-slate-700'
                }`}
              >
                {minutosParaHora(saldoFeriadoMinutos, true)}
              </div>
              <div className="text-[10px] text-indigo-500 font-medium mt-0.5">
                Banco diferenciado 100%
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-3">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Regime & Intervalo
              </div>
              <div className="text-xs font-semibold text-slate-800 mt-1">
                {folha.tipo_jornada === '8h' ? '1h almoço (até 2x30m)' : '30min lanche'}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {loja?.local_tipo === 'Loja de Shopping'
                  ? 'Shopping (7h20/dia na prática)'
                  : 'Rua (sábado reduzido)'}
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white col-span-2 md:col-span-1">
            <CardContent className="p-3">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                Escala da Loja
              </div>
              <div className="text-xs font-semibold text-slate-800 mt-1">
                {horarioLoja?.escala_tipo || 'Padrão'} ({loja?.codigo})
              </div>
              <div
                className="text-[10px] text-slate-400 truncate mt-0.5"
                title={horarioLoja?.descricao_jornada}
              >
                {horarioLoja?.descricao_jornada || 'Horário padrão'}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Grade Diária de Lançamentos */}
        <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardHeader className="p-3 md:p-4 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <span>Grade Mensal de Lançamentos (26 a 25)</span>
                <span className="text-xs font-normal text-slate-400">
                  • {lancamentosAtualizados.length} dias
                </span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Lançamento de horários (HH:mm), saídas/retornos de intervalo e justificativas
              </CardDescription>
            </div>
            <div className="text-xs text-slate-400 hidden sm:block">
              Validações em tempo real conforme CLT
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse min-w-[1050px]">
                <thead>
                  <tr className="bg-slate-100/80 text-slate-700 border-b border-slate-200 font-semibold text-[11px]">
                    <th className="py-2.5 px-2 text-center w-12">Dia</th>
                    <th className="py-2.5 px-2 w-28">Data / Sem</th>
                    <th className="py-2.5 px-2 text-center w-16">Folga?</th>
                    <th className="py-2.5 px-2 text-center w-24">Entrada</th>
                    <th className="py-2.5 px-2 text-center w-24">1º Int. Saída</th>
                    <th className="py-2.5 px-2 text-center w-24">1º Int. Ret.</th>
                    {folha.tipo_jornada === '8h' && (
                      <>
                        <th className="py-2.5 px-2 text-center w-24">2º Int. Saída</th>
                        <th className="py-2.5 px-2 text-center w-24">2º Int. Ret.</th>
                      </>
                    )}
                    <th className="py-2.5 px-2 text-center w-24">Saída</th>
                    <th className="py-2.5 px-2 text-right w-20">Trabalhado</th>
                    <th className="py-2.5 px-2 text-right w-20">Previsto</th>
                    <th className="py-2.5 px-2 text-right w-20">Saldo Dia</th>
                    <th className="py-2.5 px-2 text-center w-20">Banco</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Validações & Alertas</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {lancamentosAtualizados.map((item, index) => {
                    const dataApenas = item.data.split('T')[0]
                    const partesData = dataApenas.split('-')
                    const diaFormatado = `${partesData[2]}/${partesData[1]}`
                    const ehFimDeSemana = item.dia_semana === 'DOM' || item.dia_semana === 'SAB'
                    const ehDomingoOuFeriado = item.dia_semana === 'DOM' || item.eh_feriado

                    // Alertas
                    const alertas = item.inconsistencias || []
                    const temBloqueio = alertas.some((a) => a.severidade === 'bloqueio')
                    const temVermelho = alertas.some((a) => a.severidade === 'vermelho')

                    const saldoDia = item.saldo_dia_minutos || 0

                    return (
                      <tr
                        key={item.id || index}
                        className={`transition-colors ${
                          temBloqueio
                            ? 'bg-red-100/80 hover:bg-red-200/70 border-l-4 border-l-red-600'
                            : temVermelho
                              ? 'bg-rose-50/70 hover:bg-rose-100/60 border-l-4 border-l-rose-500'
                              : item.eh_folga
                                ? 'bg-slate-50/90 text-slate-400'
                                : ehDomingoOuFeriado
                                  ? 'bg-indigo-50/30'
                                  : index % 2 === 0
                                    ? 'bg-white'
                                    : 'bg-slate-50/30'
                        }`}
                      >
                        {/* Dia Ordem */}
                        <td className="py-2 px-2 text-center font-mono font-medium text-slate-500">
                          {item.dia_ordem}
                        </td>

                        {/* Data / Dia Semana */}
                        <td className="py-2 px-2">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                            <span>{diaFormatado}</span>
                            <Badge
                              variant="outline"
                              className={`text-[9px] px-1 py-0 ${
                                item.dia_semana === 'DOM'
                                  ? 'border-red-200 text-red-600 bg-red-50'
                                  : item.dia_semana === 'SAB'
                                    ? 'border-blue-200 text-blue-600 bg-blue-50'
                                    : 'border-slate-200 text-slate-600'
                              }`}
                            >
                              {item.dia_semana}
                            </Badge>
                          </div>
                          {item.eh_feriado && (
                            <span
                              className="text-[10px] text-amber-700 block truncate"
                              title={item.nome_feriado}
                            >
                              ★ {item.nome_feriado}
                            </span>
                          )}
                        </td>

                        {/* Checkbox Folga */}
                        <td className="py-2 px-2 text-center">
                          <div className="flex flex-col items-center justify-center">
                            <Checkbox
                              checked={Boolean(item.eh_folga)}
                              onCheckedChange={(checked) => {
                                handleAlterarCampo(index, 'eh_folga', Boolean(checked))
                                if (checked) {
                                  // Limpa horários ao marcar folga
                                  handleAlterarCampo(index, 'entrada', '')
                                  handleAlterarCampo(index, 'intervalo1_saida', '')
                                  handleAlterarCampo(index, 'intervalo1_retorno', '')
                                  handleAlterarCampo(index, 'intervalo2_saida', '')
                                  handleAlterarCampo(index, 'intervalo2_retorno', '')
                                  handleAlterarCampo(index, 'saida', '')
                                }
                              }}
                              className="data-[state=checked]:bg-slate-700"
                            />
                            <span className="text-[9px] text-slate-400 mt-0.5">
                              {item.eh_folga ? 'Folga' : ''}
                            </span>
                          </div>
                        </td>

                        {/* Entrada */}
                        <td className="py-2 px-1 text-center">
                          <Input
                            type="time"
                            value={item.entrada || ''}
                            disabled={Boolean(item.eh_folga)}
                            onChange={(e) => handleAlterarCampo(index, 'entrada', e.target.value)}
                            className={`h-7 text-xs font-mono px-1 text-center ${
                              temVermelho ? 'border-rose-300 bg-rose-50/50' : ''
                            }`}
                          />
                        </td>

                        {/* Intervalo 1 Saída */}
                        <td className="py-2 px-1 text-center">
                          <Input
                            type="time"
                            value={item.intervalo1_saida || ''}
                            disabled={Boolean(item.eh_folga)}
                            onChange={(e) =>
                              handleAlterarCampo(index, 'intervalo1_saida', e.target.value)
                            }
                            className="h-7 text-xs font-mono px-1 text-center"
                          />
                        </td>

                        {/* Intervalo 1 Retorno */}
                        <td className="py-2 px-1 text-center">
                          <Input
                            type="time"
                            value={item.intervalo1_retorno || ''}
                            disabled={Boolean(item.eh_folga)}
                            onChange={(e) =>
                              handleAlterarCampo(index, 'intervalo1_retorno', e.target.value)
                            }
                            className="h-7 text-xs font-mono px-1 text-center"
                          />
                        </td>

                        {/* Intervalo 2 (opcional para 8h dividido) */}
                        {folha.tipo_jornada === '8h' && (
                          <>
                            <td className="py-2 px-1 text-center">
                              <Input
                                type="time"
                                value={item.intervalo2_saida || ''}
                                disabled={Boolean(item.eh_folga)}
                                placeholder="--:--"
                                onChange={(e) =>
                                  handleAlterarCampo(index, 'intervalo2_saida', e.target.value)
                                }
                                className="h-7 text-xs font-mono px-1 text-center text-slate-600 placeholder:text-slate-300"
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              <Input
                                type="time"
                                value={item.intervalo2_retorno || ''}
                                disabled={Boolean(item.eh_folga)}
                                placeholder="--:--"
                                onChange={(e) =>
                                  handleAlterarCampo(index, 'intervalo2_retorno', e.target.value)
                                }
                                className="h-7 text-xs font-mono px-1 text-center text-slate-600 placeholder:text-slate-300"
                              />
                            </td>
                          </>
                        )}

                        {/* Saída */}
                        <td className="py-2 px-1 text-center">
                          <Input
                            type="time"
                            value={item.saida || ''}
                            disabled={Boolean(item.eh_folga)}
                            onChange={(e) => handleAlterarCampo(index, 'saida', e.target.value)}
                            className={`h-7 text-xs font-mono px-1 text-center ${
                              temVermelho ? 'border-rose-300 bg-rose-50/50' : ''
                            }`}
                          />
                        </td>

                        {/* Horas Trabalhadas */}
                        <td className="py-2 px-2 text-right font-mono font-medium text-slate-800">
                          {item.eh_folga ? '-' : minutosParaHora(item.horas_trabalhadas_minutos)}
                        </td>

                        {/* Previsto */}
                        <td className="py-2 px-2 text-right font-mono text-slate-500">
                          {item.eh_folga ? '-' : minutosParaHora(item.jornada_prevista_minutos)}
                        </td>

                        {/* Saldo Dia */}
                        <td
                          className={`py-2 px-2 text-right font-mono font-bold ${
                            item.eh_folga
                              ? 'text-slate-400'
                              : saldoDia > 0
                                ? 'text-emerald-600'
                                : saldoDia < 0
                                  ? 'text-red-600'
                                  : 'text-slate-600'
                          }`}
                        >
                          {item.eh_folga ? '-' : minutosParaHora(saldoDia, true)}
                        </td>

                        {/* Banco Tipo */}
                        <td className="py-2 px-2 text-center">
                          <Badge
                            variant="outline"
                            className={`text-[9px] px-1 py-0 ${
                              item.banco_tipo === 'feriado'
                                ? 'border-indigo-300 text-indigo-700 bg-indigo-50 font-semibold'
                                : 'border-slate-200 text-slate-600'
                            }`}
                          >
                            {item.banco_tipo === 'feriado' ? 'Dom/Fer' : 'Normal'}
                          </Badge>
                        </td>

                        {/* Validações e Alertas */}
                        <td className="py-2 px-3">
                          <div className="space-y-1">
                            {alertas.length === 0 && !item.eh_folga && (
                              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                                <span>OK</span>
                                <button
                                  type="button"
                                  onClick={() => handlePreencherPadrao(index)}
                                  className="text-[9px] text-amber-700 hover:underline font-mono"
                                  title="Preencher horário padrão do turno"
                                >
                                  [Padrão]
                                </button>
                              </div>
                            )}

                            {item.eh_folga && (
                              <span className="text-[10px] text-slate-400 italic">
                                Descanso Semanal Remunerado (Folga)
                              </span>
                            )}

                            {alertas.map((a, aIdx) => (
                              <div
                                key={aIdx}
                                className={`text-[10px] flex items-start gap-1 leading-tight ${
                                  a.severidade === 'bloqueio'
                                    ? 'text-red-800 font-bold bg-red-100 p-1 rounded'
                                    : 'text-rose-700 font-medium'
                                }`}
                              >
                                {a.severidade === 'bloqueio' ? (
                                  <Ban className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                                )}
                                <span>{a.mensagem}</span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Rodapé com Botões de Ação */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
          <div className="text-xs text-slate-500">
            Período: <strong className="text-slate-800">{folha.titulo}</strong> • Folha vinculada à{' '}
            <strong>{loja?.nome}</strong> (loja atuante).
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/rh/folhas-ponto')}
              className="text-xs"
            >
              Voltar à Lista
            </Button>

            {podeEditar && (
              <Button
                size="sm"
                disabled={salvando || temBloqueio7Dias}
                onClick={() => handleSalvar(folha.status)}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>Salvar Grade</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </Layout>
  )
}
