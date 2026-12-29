import React, { useEffect, useState, useMemo } from 'react'
import { BarChart3 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import pb from '@/lib/pocketbase/client'
import type {
  Loja,
  MetaModeloOperacao,
  MetaLojaConfig,
  MetaMensal,
  MetaDistribuicaoDiaria,
  Fechamento,
} from '@/types'
import {
  listarModelosOperacao,
  obterOuCriarConfigLoja,
  listarMetasMensaisLoja,
  listarDistribuicaoDiaria,
  reprocessarRealizadoCompetenciaLoja,
  gerarDistribuicaoDiaria,
} from '@/services/metas'
import { useToast } from '@/hooks/use-toast'
import {
  Target,
  FileSpreadsheet,
  CalendarDays,
  Settings2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Edit2,
  Upload,
  RefreshCw,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ModalImportacaoMetas } from '@/components/metas/ModalImportacaoMetas'
import { ModalDistribuicaoDiaria } from '@/components/metas/ModalDistribuicaoDiaria'
import { ModalDistribuicaoHistorica } from '@/components/metas/ModalDistribuicaoHistorica'
import { ModalEditarMetaMensal } from '@/components/metas/ModalEditarMetaMensal'
import { ModalConfigurarModeloLoja } from '@/components/metas/ModalConfigurarModeloLoja'
import { ModalEditarDiaDistribuicao } from '@/components/metas/ModalEditarDiaDistribuicao'
import { ModalCampanhasLoja } from '@/components/metas/ModalCampanhasLoja'
import { ModalImportarFechamentosRetroativos } from '@/components/metas/ModalImportarFechamentosRetroativos'
import { GradeConsolidadaGrupo, LojaMetasAgrupadas } from '@/components/metas/GradeConsolidadaGrupo'
import { RelatorioMensal } from '@/components/metas/RelatorioMensal'
import {
  carregarHistoricoTmTicketsAnoAnterior,
  regenerarEPersistirTmTicketsDistribuicao,
} from '@/services/metasDistribuicaoTmTicketsLoader'
import {
  FileDown,
  FileSpreadsheet as FileSpreadsheetIcon,
  Archive,
  Loader2,
  MessageCircle,
  Mail,
  Send,
} from 'lucide-react'
import { baixarRelatorioMetasPdf } from '@/services/metasPdfService'
import { exportarMetasLojaXlsx, exportarTodasLojasZip } from '@/services/metasExportLojaService'
import { dispararEnvioMetasEmailLoja } from '@/services/metasEnvioService'
import {
  extrairNumerosWhatsApp,
  formatarMensagemWhatsAppMetas,
  NumeroWhatsAppValidado,
} from '@/services/whatsappMetasHelper'
import { PainelAcompanhamentoEnviosMetas } from '@/components/metas/PainelAcompanhamentoEnviosMetas'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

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

export const Metas: React.FC = () => {
  const { user, perfil, isAdmin, canAccessAllStores, lojasAutorizadas, can } = useAuth()

  const { toast } = useToast()

  // Permissões: Admin, Financeiro e Auxiliar Financeiro têm acesso pleno de edição e importação
  const perfilNome = (user?.perfil || perfil || '').toLowerCase().trim()
  const podeEditarMetas =
    isAdmin ||
    perfilNome.includes('financeiro') ||
    perfilNome.includes('admin') ||
    perfilNome === 'administrador' ||
    perfilNome.includes('auxiliar financeiro')

  // Estado geral
  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'metas',
    'loja',
    '',
  )
  const [anoSelecionado, setAnoSelecionado] = useFiltroPersistente<number>(
    'metas',
    'ano',
    new Date().getFullYear(),
  )
  const [tipoPeriodo, setTipoPeriodo] = useFiltroPersistente<'ano' | 'personalizado'>(
    'metas',
    'tipoPeriodo',
    'ano',
  )
  const [dataInicioPersonalizada, setDataInicioPersonalizada] = useFiltroPersistente<string>(
    'metas',
    'dataInicio',
    `${new Date().getFullYear()}-01-01`,
  )
  const [dataFimPersonalizada, setDataFimPersonalizada] = useFiltroPersistente<string>(
    'metas',
    'dataFim',
    `${new Date().getFullYear()}-12-31`,
  )
  const [abaAtiva, setAbaAtiva] = useFiltroPersistente<
    'grade_mensal' | 'distribuicao_diaria' | 'acompanhamento_envios' | 'relatorio_mensal'
  >('metas', 'aba', 'grade_mensal')

  // Configuração do modelo da loja
  const [modelos, setModelos] = useState<MetaModeloOperacao[]>([])
  const [lojaConfig, setLojaConfig] = useState<MetaLojaConfig | null>(null)

  // Metas do ano atual e ano anterior (para cálculo de atingimento e % vs ano anterior)
  const [metasAnoAtual, setMetasAnoAtual] = useState<MetaMensal[]>([])
  const [metasAnoAnterior, setMetasAnoAnterior] = useState<MetaMensal[]>([])
  const [distribuicoesIntervalo, setDistribuicoesIntervalo] = useState<MetaDistribuicaoDiaria[]>([])
  const [fechamentosIntervalo, setFechamentosIntervalo] = useState<Fechamento[]>([])
  const [loading, setLoading] = useState(true)

  // Dados consolidados de todas as lojas (quando lojaSelecionadaId === 'todas')
  const [lojasConsolidadas, setLojasConsolidadas] = useState<LojaMetasAgrupadas[]>([])
  const [loadingConsolidado, setLoadingConsolidado] = useState(false)

  // Distribuição Diária
  const [mesDistribuicao, setMesDistribuicao] = useState<number>(new Date().getMonth() + 1)
  const [distribuicaoDiaria, setDistribuicaoDiaria] = useState<MetaDistribuicaoDiaria[]>([])
  const [loadingDistribuicao, setLoadingDistribuicao] = useState(false)
  const [reprocessandoRealizado, setReprocessandoRealizado] = useState(false)
  const [recalculandoDistribuicao, setRecalculandoDistribuicao] = useState(false)

  // Relatório Resumido em PDF (L01 a L11) e Exportação XLSX/ZIP
  const competenciaAtualPadrao = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  const [competenciaPdf, setCompetenciaPdf] = useState<string>(competenciaAtualPadrao)
  const [exportandoPdf, setExportandoPdf] = useState(false)
  const [exportandoXlsxLoja, setExportandoXlsxLoja] = useState(false)
  const [exportandoZipTodas, setExportandoZipTodas] = useState(false)
  const [enviandoEmailLoja, setEnviandoEmailLoja] = useState(false)

  // Modais
  const [modalImportacaoOpen, setModalImportacaoOpen] = useState(false)
  const [modalImportarFechamentosOpen, setModalImportarFechamentosOpen] = useState(false)
  const [modalDistribuicaoHistoricaOpen, setModalDistribuicaoHistoricaOpen] = useState(false)
  const [modalDistribuicaoOpen, setModalDistribuicaoOpen] = useState(false)
  const [modalEditarMensalOpen, setModalEditarMensalOpen] = useState(false)
  const [mesParaEditar, setMesParaEditar] = useState<number>(new Date().getMonth() + 1)
  const [modalConfigModeloOpen, setModalConfigModeloOpen] = useState(false)
  const [modalEditarDiaOpen, setModalEditarDiaOpen] = useState(false)
  const [diaParaEditar, setDiaParaEditar] = useState<MetaDistribuicaoDiaria | null>(null)
  const [modalCampanhasOpen, setModalCampanhasOpen] = useState(false)

  // Dialog para conversas de WhatsApp bloqueadas pelo navegador (pop-up blocker)
  const [modalWhatsappBloqueadoOpen, setModalWhatsappBloqueadoOpen] = useState(false)
  const [conversasBloqueadasWhatsapp, setConversasBloqueadasWhatsapp] = useState<
    Array<{ numero: NumeroWhatsAppValidado; url: string }>
  >([])

  // Admin/Financeiro/RH/Auxiliar financeiro podem propor pesos para todas as lojas
  // (mesma regra de visão multi-loja das migrações 0192/0196). Usuários de loja
  // propõem/aplicam SOMENTE da própria loja.
  const perfilNomeNormalizado = (perfil || user?.perfil || '').trim()
  const podeAplicarPesosTodasLojas =
    isAdmin ||
    canAccessAllStores ||
    ['Administrador', 'Financeiro', 'Auxiliar financeiro', 'Auxiliar Financeiro', 'RH'].includes(
      perfilNomeNormalizado,
    )

  // Visibilidade do relatório resumido em PDF: Administrador, Financeiro, Auxiliar financeiro, RH e Gerente/Loja
  const podeExportarPdfMetas =
    isAdmin ||
    canAccessAllStores ||
    [
      'Administrador',
      'Financeiro',
      'Auxiliar financeiro',
      'Auxiliar Financeiro',
      'RH',
      'Gerente',
      'Gerente de Loja',
    ].includes(perfilNomeNormalizado)

  // Perfil Loja/Funcionário (não-gerente): enxerga somente o mês corrente e o mês
  // anterior, direto na aba Distribuição Diária — sem grade histórica, sem seletor
  // de ano e sem alternador Ano Inteiro/Período Livre. Gerente mantém tudo em
  // somente visualização (edição já restrita por podeEditarMetas); Admin,
  // Financeiro, RH e Auxiliar ficam inalterados. Mesmo critério de perfil da tela
  // (perfilNomeNormalizado / podeAplicarPesosTodasLojas).
  const perfilLowerMetas = perfilNomeNormalizado.toLowerCase()
  const ehPerfilGerenteMetas = perfilLowerMetas.includes('gerente')
  const podeVerMetasVisualizarMatriz = can('metas', 'visualizar')
  const podeVerMultiLojasSomenteVisualizacao =
    !podeAplicarPesosTodasLojas && lojasAutorizadas.length > 1 && podeVerMetasVisualizarMatriz
  const restritoMesCorrenteEAnterior =
    !ehPerfilGerenteMetas && !podeAplicarPesosTodasLojas && !podeVerMultiLojasSomenteVisualizacao

  const agoraMetas = new Date()
  const anoAtualMetas = agoraMetas.getFullYear()
  const mesAtualMetas = agoraMetas.getMonth() + 1
  const mesAnteriorMetas = mesAtualMetas === 1 ? 12 : mesAtualMetas - 1
  const anoMesAnteriorMetas = mesAtualMetas === 1 ? anoAtualMetas - 1 : anoAtualMetas

  // MATRIZ VIVA: quem tem metas=visualizar na matriz E mais de uma loja autorizada
  // (lojasAutorizadas do AuthContext) enxerga TODAS AS SUAS lojas em SOMENTE
  // VISUALIZAÇÃO — grade histórica, seletor de lojas/ano e visão 'todas' — mas sem
  // NENHUM poder de escrita (aplicar pesos, editar metas, importar, reprocessar,
  // gerar/recalcular distribuição, disparos de envio). Sem lista de nomes: a fonte
  // é a matriz (can('metas','visualizar')) + os vínculos já carregados no AuthContext
  // (podeVerMultiLojasSomenteVisualizacao, declarado junto às permissões acima).

  // Perfil restrito: ano fixo no corrente, aba direto na Distribuição Diária e
  // mês de distribuição limitado ao corrente/anterior (sem navegar além).
  useEffect(() => {
    if (!restritoMesCorrenteEAnterior) return
    if (anoSelecionado !== anoAtualMetas) {
      setAnoSelecionado(anoAtualMetas)
    }
    if (abaAtiva !== 'distribuicao_diaria') {
      setAbaAtiva('distribuicao_diaria')
    }
    const mesesPermitidos = mesAtualMetas === 1 ? [12, 1] : [mesAnteriorMetas, mesAtualMetas]
    if (!mesesPermitidos.includes(mesDistribuicao)) {
      setMesDistribuicao(mesAtualMetas)
    }
  }, [
    restritoMesCorrenteEAnterior,
    anoSelecionado,
    abaAtiva,
    mesDistribuicao,
    anoAtualMetas,
    mesAtualMetas,
    mesAnteriorMetas,
    setAnoSelecionado,
    setAbaAtiva,
    setMesDistribuicao,
  ])

  // Ano efetivo do mês de distribuição: no perfil restrito, o mês anterior de
  // janeiro pertence ao ano anterior (dezembro).
  const anoDistribuicao = restritoMesCorrenteEAnterior
    ? mesAtualMetas === 1 && mesDistribuicao === 12
      ? anoMesAnteriorMetas
      : anoAtualMetas
    : anoSelecionado

  // Carregar lojas e modelos ao iniciar
  useEffect(() => {
    async function init() {
      try {
        const [lojasRes, modelosRes] = await Promise.all([
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          listarModelosOperacao(),
        ])

        // Determinar se o usuário tem visão irrestrita ou restrita por loja
        // Administrador, Financeiro, Auxiliar financeiro e RH continuam vendo todas.
        // Loja / Gerente / Gerente de Loja / Funcionário veem SOMENTE a própria loja.
        // DECISÃO DO USUÁRIO: EXCEÇÃO — somente usuários vinculados à Loja 02 (Cacau Show Centro I)
        // também veem a loja CANAIS (Vendas Corporativas) na seleção de metas, pois este canal
        // acontece dentro da L02; nenhuma outra loja vê Canais.
        const perfilNormalizado = (perfil || user?.perfil || '').trim()
        // MATRIZ VIVA: além dos perfis de escritório (via lista fixa legada), quem tem
        // metas=visualizar na matriz E mais de uma loja autorizada também enxerga todas
        // as SUAS lojas (lojasAutorizadas) — somente visualização (escrita continua
        // bloqueada por podeAplicarPesosTodasLojas/podeEditarMetas).
        const podeVerTodasLojasLocal =
          isAdmin ||
          canAccessAllStores ||
          [
            'Administrador',
            'Financeiro',
            'Auxiliar financeiro',
            'Auxiliar Financeiro',
            'RH',
          ].includes(perfilNormalizado) ||
          podeVerMultiLojasSomenteVisualizacao

        let lojasFiltradas: Loja[] = []

        if (podeVerTodasLojasLocal) {
          // Administrador, Financeiro, Auxiliar e RH: todas as operacionais (exclui RET)
          lojasFiltradas = lojasRes.filter((l) => (l.codigo || '').trim().toUpperCase() !== 'RET')
        } else {
          // Usuários de loja/gerente: filtrar estritamente pelas lojas autorizadas do usuário logado
          const idsAutorizados = new Set(lojasAutorizadas.map((l) => l.id))

          // Identificar se o usuário tem vínculo ativo com a Loja 02 (Cacau Show Centro I)
          const temVinculoL02 = lojasAutorizadas.some((l) => {
            const cod = (l.codigo || '').trim().toUpperCase()
            const apelidos = Array.isArray(l.apelidos)
              ? l.apelidos.map((a: string) => String(a).toUpperCase())
              : []
            return (
              cod === 'LOJA 02' ||
              cod === 'L02' ||
              cod === 'L2' ||
              apelidos.includes('L02') ||
              apelidos.includes('SP TAUBATE CENTRO') ||
              apelidos.includes('CACAU SHOW CENTRO I') ||
              (l.nome || '').toUpperCase().includes('CENTRO I')
            )
          })

          // Encontrar o registro de CANAIS na lista geral
          const lojaCanais = lojasRes.find((l) => {
            const cod = (l.codigo || '').trim().toUpperCase()
            const apelidos = Array.isArray(l.apelidos)
              ? l.apelidos.map((a: string) => String(a).toUpperCase())
              : []
            return (
              cod === 'CANAIS' ||
              apelidos.includes('CANAIS') ||
              (l.nome || '').toUpperCase().includes('CANAIS')
            )
          })

          // Base: apenas lojas autorizadas do usuário (excluindo RET)
          const lojasBase = lojasRes.filter(
            (l) => idsAutorizados.has(l.id) && (l.codigo || '').trim().toUpperCase() !== 'RET',
          )

          // Se vinculado à L02, adiciona CANAIS como segunda opção (se já não estiver na lista)
          if (temVinculoL02 && lojaCanais && !lojasBase.some((l) => l.id === lojaCanais.id)) {
            lojasFiltradas = [...lojasBase, lojaCanais]
          } else {
            lojasFiltradas = lojasBase
          }
        }

        // Fallback caso a lista fique vazia (ex: usuário recém-criado sem loja)
        const listaFinal = lojasFiltradas.length > 0 ? lojasFiltradas : lojasRes
        setLojas(listaFinal)
        setModelos(modelosRes)

        // Seleção padrão do usuário de loja é a própria loja
        // Na L02, continuar L02 por padrão, com Canais como segunda opção.
        // Se a lojaSelecionadaId anterior não pertencer à lista permitida, redefine.
        setLojaSelecionadaId((prev) => {
          if (prev === 'todas' && podeVerTodasLojasLocal) {
            return 'todas'
          }
          if (prev && listaFinal.some((l) => l.id === prev)) {
            return prev
          }
          // Prioriza a loja autorizada principal (não-CANAIS)
          const primeiraNaoVirtual =
            listaFinal.find((l) => (l.codigo || '').trim().toUpperCase() !== 'CANAIS') ||
            listaFinal[0]
          return primeiraNaoVirtual ? primeiraNaoVirtual.id : ''
        })
      } catch (err) {
        console.error('Erro ao inicializar metas:', err)
      }
    }
    init()
  }, [lojasAutorizadas, perfil, isAdmin, canAccessAllStores, user])

  // Visão 'todas' liberada também para o somente-visualização multi-loja (a escrita
  // permanece decidida por podeAplicarPesosTodasLojas/podeEditarMetas downstream).
  const modoTodasLojas =
    lojaSelecionadaId === 'todas' &&
    (podeAplicarPesosTodasLojas || podeVerMultiLojasSomenteVisualizacao)

  // Poder de ESCRITA em metas: quem só tem metas=visualizar na matriz (perfil Mkt e
  // semelhantes) NUNCA escreve — nenhum botão de edição, importação, pesos ou
  // reprocessamento. Perfis Administrador/Financeiro/Auxiliar financeiro/RH (e Admin)
  // mantêm exatamente os poderes de sempre via podeEditarMetas.
  const podeEditarMetasSomenteEscrita = podeEditarMetas && !podeVerMultiLojasSomenteVisualizacao

  // Carregar dados consolidados de todas as lojas
  const carregarDadosTodasLojas = async () => {
    if (!modoTodasLojas || lojas.length === 0) return
    try {
      setLoadingConsolidado(true)
      const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
      const resultados = await Promise.all(
        lojas.map(async (loja) => {
          const [metasRes, distRes] = await Promise.all([
            listarMetasMensaisLoja(loja.id, anoSelecionado),
            listarDistribuicaoDiaria(loja.id, comp),
          ])
          return {
            loja,
            metasAtual: metasRes.atual,
            metasAnterior: metasRes.anterior,
            distribuicaoDiaria: distRes,
          }
        }),
      )
      setLojasConsolidadas(resultados)
    } catch (err) {
      console.error('Erro ao carregar dados consolidados de todas as lojas:', err)
    } finally {
      setLoadingConsolidado(false)
    }
  }

  // Carregar config da loja e metas do ano
  const carregarDadosLoja = async () => {
    if (!lojaSelecionadaId) return
    if (modoTodasLojas) {
      await carregarDadosTodasLojas()
      return
    }
    try {
      setLoading(true)
      const [cfg, metasRes] = await Promise.all([
        obterOuCriarConfigLoja(lojaSelecionadaId),
        listarMetasMensaisLoja(lojaSelecionadaId, anoSelecionado),
      ])

      setLojaConfig(cfg)
      setMetasAnoAtual(metasRes.atual)
      setMetasAnoAnterior(metasRes.anterior)
    } catch (err) {
      console.error('Erro ao carregar dados da loja:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDadosLoja()
  }, [lojaSelecionadaId, anoSelecionado, modoTodasLojas, lojas])

  // Carregar distribuição diária se a aba estiver ativa
  const carregarDistribuicao = async () => {
    if (!lojaSelecionadaId) return
    if (modoTodasLojas) {
      await carregarDadosTodasLojas()
      return
    }
    try {
      setLoadingDistribuicao(true)
      const comp = `${anoDistribuicao}-${String(mesDistribuicao).padStart(2, '0')}`
      const dados = await listarDistribuicaoDiaria(lojaSelecionadaId, comp)

      // Identificar meta mensal de faturamento para cálculo do índice ano a ano
      const metaMes = mapaMetasDistribuicao.get(mesDistribuicao)
      const metaMensalFat =
        metaMes?.meta_1 || metaMes?.meta_mec || metaMes?.meta_cacau || metaMes?.meta_2 || 0

      // Carregar histórico do ano anterior e enriquecer com TM e Tickets automáticos
      const historicoAnoAnterior = await carregarHistoricoTmTicketsAnoAnterior({
        lojaId: lojaSelecionadaId,
        competenciaFutura: comp,
        metaMensalFaturamento: metaMensalFat,
      })

      const dadosEnriquecidos = await regenerarEPersistirTmTicketsDistribuicao({
        distribuicao: dados,
        historico: historicoAnoAnterior,
        usuarioId: user?.id,
      })

      setDistribuicaoDiaria(dadosEnriquecidos)
    } catch (err) {
      console.error('Erro ao carregar distribuição diária:', err)
    } finally {
      setLoadingDistribuicao(false)
    }
  }

  // Ação para reprocessar o realizado da competência atual com base na soma dos dias da distribuição
  const handleReprocessarRealizadoCompetencia = async () => {
    if (!lojaAtiva || !lojaSelecionadaId || modoTodasLojas) return

    const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
    const nomeMes = MESES.find((m) => m.num === mesDistribuicao)?.nome || comp

    if (
      !window.confirm(
        `Deseja reprocessar o realizado da competência ${nomeMes}/${anoSelecionado} para ${lojaAtiva.codigo}?\n\nEsta ação recalcula o realizado mensal somando os valores de faturamento e tickets de cada dia da distribuição diária e grava trilha de auditoria.`,
      )
    ) {
      return
    }

    try {
      setReprocessandoRealizado(true)
      const resultado = await reprocessarRealizadoCompetenciaLoja(
        lojaSelecionadaId,
        comp,
        user?.id || '',
      )

      toast({
        title: 'Realizado da competência reprocessado!',
        description: `Somados ${resultado.totalDiasProcessados} dias da distribuição: Fat R$ ${resultado.somaRealizadoFaturamento.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}, Tickets ${resultado.somaRealizadoTickets}, TM R$ ${resultado.realizadoTmCalculado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
      })

      // Atualiza os dados da tela
      await carregarDadosLoja()
      await carregarDistribuicao()
    } catch (err: any) {
      console.error('Erro ao reprocessar realizado da competência:', err)
      toast({
        title: 'Erro ao reprocessar realizado',
        description: err.message || 'Falha ao reprocessar realizado da competência.',
        variant: 'destructive',
      })
    } finally {
      setReprocessandoRealizado(false)
    }
  }

  // Regenerar a distribuição diária da loja + competência usando o gerador
  // (gerarDistribuicaoDiaria faz upsert por loja+competência+dia: nunca duplica
  // registros). Idempotente — reexecutar apenas refaz o rateio.
  const handleRecalcularDistribuicao = async () => {
    if (!lojaAtiva || !lojaSelecionadaId || modoTodasLojas) return

    const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
    const nomeMes = MESES.find((m) => m.num === mesDistribuicao)?.nome || comp

    if (
      !window.confirm(
        `Deseja recalcular a distribuição diária de ${lojaAtiva.codigo} para ${nomeMes}/${anoSelecionado}?\n\nOs dias serão regerados pelo gerador (respeitando exceções de operação e dias fechados), preservando realizado manual e metas mensais. Registros existentes são atualizados, não duplicados.`,
      )
    ) {
      return
    }

    try {
      setRecalculandoDistribuicao(true)

      // Metas mensais da competência, mesmas usadas pelo ModalDistribuicaoDiaria
      const metaMensal = metaMensalCompetenciaAtual
      if (!metaMensal) {
        toast({
          title: 'Meta mensal não encontrada',
          description: `Cadastre a meta mensal de ${nomeMes}/${anoSelecionado} na grade antes de recalcular a distribuição.`,
          variant: 'destructive',
        })
        return
      }

      // Mapeamento por perfil (mesmo critério da grade anual):
      // Cacau Show: Meta MEC = meta_1, Meta Cacau = meta_2
      // Pingo Doce: Meta 1 = meta_1, Meta 2 = meta_2
      // Under Down e Havaianas: PE = meta_mec (fallback 95% da meta_1)
      const meta1Mensal = metaMensal.meta_1 || 0
      const meta2Mensal = metaMensal.meta_2 || 0
      const meta3Mensal = metaMensal.meta_3 || 0
      const metaMecMensal = ehCacauShow
        ? metaMensal.meta_1 || metaMensal.meta_mec || 0
        : metaMensal.meta_mec || 0
      const metaCacauMensal = ehCacauShow
        ? metaMensal.meta_2 || metaMensal.meta_cacau || 0
        : metaMensal.meta_cacau || 0
      const metaPeMensal =
        ehUnderDown || ehHavaianas
          ? meta1Mensal > 0
            ? Math.round(meta1Mensal * 0.95 * 100) / 100
            : metaMensal.meta_mec || 0
          : metaMensal.meta_mec || 0

      let metaFaturamentoPrincipal = 0
      let pMetaMec = 0
      let pMetaCacau = 0
      let opcoesPerfil:
        | {
            metaPeMensal?: number
            meta1Mensal?: number
            meta2Mensal?: number
            meta3Mensal?: number
          }
        | undefined = undefined

      if (ehCacauShow) {
        pMetaMec =
          metaMecMensal > 0 ? metaMecMensal : metaCacauMensal > 0 ? metaCacauMensal : meta1Mensal
        pMetaCacau = metaCacauMensal
        metaFaturamentoPrincipal = pMetaMec
      } else if (ehPingoDoce) {
        metaFaturamentoPrincipal = meta1Mensal > 0 ? meta1Mensal : meta2Mensal
        opcoesPerfil = { meta1Mensal: meta1Mensal, meta2Mensal: meta2Mensal }
      } else {
        // Under Down e Havaianas: PE vive em meta_mec
        pMetaMec = metaPeMensal
        metaFaturamentoPrincipal =
          meta1Mensal > 0 ? meta1Mensal : metaPeMensal > 0 ? metaPeMensal : meta2Mensal
        opcoesPerfil = {
          metaPeMensal: metaPeMensal,
          meta1Mensal: meta1Mensal,
          meta2Mensal: meta2Mensal,
          meta3Mensal: meta3Mensal,
        }
      }

      if (!metaFaturamentoPrincipal || metaFaturamentoPrincipal <= 0) {
        toast({
          title: 'Meta mensal zerada',
          description: `A meta de ${nomeMes}/${anoSelecionado} está sem valor para distribuir.`,
          variant: 'destructive',
        })
        return
      }

      await gerarDistribuicaoDiaria(
        lojaSelecionadaId,
        comp,
        metaFaturamentoPrincipal,
        pMetaMec,
        pMetaCacau,
        metaMensal.meta_tm || 0,
        metaMensal.meta_tickets || 0,
        opcoesPerfil,
      )

      toast({
        title: 'Distribuição recalculada!',
        description: `Distribuição diária de ${lojaAtiva.codigo} (${nomeMes}/${anoSelecionado}) regenerada pelo gerador.`,
      })

      await carregarDistribuicao()
      await carregarDadosLoja()
    } catch (err: any) {
      console.error('Erro ao recalcular distribuição:', err)
      toast({
        title: 'Erro ao recalcular distribuição',
        description: err?.message || 'Falha ao regerar a distribuição diária.',
        variant: 'destructive',
      })
    } finally {
      setRecalculandoDistribuicao(false)
    }
  }

  useEffect(() => {
    if (abaAtiva === 'distribuicao_diaria') {
      carregarDistribuicao()
    }
  }, [lojaSelecionadaId, anoSelecionado, mesDistribuicao, abaAtiva, modoTodasLojas])

  const lojaAtiva = useMemo(
    () => lojas.find((l) => l.id === lojaSelecionadaId) || null,
    [lojas, lojaSelecionadaId],
  )

  const modeloAtivo = useMemo(() => {
    if (!lojaConfig) return null
    return (
      (lojaConfig.expand?.modelo_id as MetaModeloOperacao) ||
      modelos.find((m) => m.id === lojaConfig.modelo_id) ||
      null
    )
  }, [lojaConfig, modelos])

  const modeloCodigo = modeloAtivo?.codigo || 'cacau_pingo'

  // Perfil da loja para colunas e regras comparativas e diárias
  const codLojaLimpo = (lojaAtiva?.codigo || '').toUpperCase()
  const nomeLojaLimpo = (lojaAtiva?.nome || '').toUpperCase()
  const segmentoLojaLimpo = (lojaAtiva?.segmento || '').toUpperCase()

  const ehPingoDoce =
    ['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('PINGO DOCE') ||
    segmentoLojaLimpo.includes('PINGO DOCE')

  const ehUnderDown =
    ['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('UNDER DOWN') ||
    segmentoLojaLimpo.includes('UNDER DOWN') ||
    codLojaLimpo.includes('CANAIS') ||
    nomeLojaLimpo.includes('CANAIS') ||
    modeloCodigo === 'under_down'

  const ehHavaianas =
    ['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => codLojaLimpo.includes(c),
    ) ||
    nomeLojaLimpo.includes('HAVAIANAS') ||
    segmentoLojaLimpo.includes('HAVAIANAS') ||
    modeloCodigo === 'havaianas'

  const ehCacauShow = !ehPingoDoce && !ehUnderDown && !ehHavaianas

  // Mapeamento dos 12 meses indexados
  const mapaMetasAtual = useMemo(() => {
    const map = new Map<number, MetaMensal>()
    for (const m of metasAnoAtual) {
      map.set(m.mes, m)
    }
    return map
  }, [metasAnoAtual])

  const mapaMetasAnterior = useMemo(() => {
    const map = new Map<number, MetaMensal>()
    for (const m of metasAnoAnterior) {
      map.set(m.mes, m)
    }
    return map
  }, [metasAnoAnterior])

  // Mapa de metas do ano efetivo da distribuição (no perfil restrito, o mês
  // anterior de janeiro pertence ao ano anterior).
  const mapaMetasDistribuicao =
    anoDistribuicao === anoSelecionado ? mapaMetasAtual : mapaMetasAnterior

  const metaMensalCompetenciaAtual = useMemo(() => {
    return mapaMetasDistribuicao.get(mesDistribuicao) || null
  }, [mapaMetasDistribuicao, mesDistribuicao])

  // Formatação de valores
  const formatBRL = (val?: number) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
  }

  const formatNumero = (val?: number, decimais = 0) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: decimais,
      maximumFractionDigits: decimais,
    }).format(val)
  }

  const formatPercent = (val?: number, comSinal = false) => {
    if (val === undefined || val === null || isNaN(val) || !isFinite(val) || val === 0) return '-'
    const sinal = comSinal && val > 0 ? '+' : ''
    return `${sinal}${val.toFixed(1)}%`
  }

  // Lista de meses que devem ser exibidos na grade (todos os 12 no ano inteiro, ou filtrados pelo período livre)
  const mesesExibidos = useMemo(() => {
    if (tipoPeriodo === 'ano') {
      return MESES
    }

    if (!dataInicioPersonalizada || !dataFimPersonalizada) {
      return MESES
    }

    const dIni = new Date(`${dataInicioPersonalizada}T00:00:00`)
    const dFim = new Date(`${dataFimPersonalizada}T00:00:00`)
    const yIni = dIni.getFullYear()
    const mIni = dIni.getMonth() + 1
    const yFim = dFim.getFullYear()
    const mFim = dFim.getMonth() + 1

    return MESES.filter((m) => {
      // Cria a chave YYYYMM do mês para o ano selecionado
      const curVal = anoSelecionado * 100 + m.num
      const startVal = yIni * 100 + mIni
      const endVal = yFim * 100 + mFim
      return curVal >= startVal && curVal <= endVal
    })
  }, [tipoPeriodo, dataInicioPersonalizada, dataFimPersonalizada, anoSelecionado])

  // Totais do período (seja ano inteiro ou período personalizado livre)
  // Calcula rigorosamente para os meses/dias do período escolhido, inclusive o comparativo com o mesmo período do ano anterior
  const totaisAno = useMemo(() => {
    const tituloMetaPrincipal = ehCacauShow ? 'Meta MEC' : ehPingoDoce ? 'Meta 1' : 'Meta 1'

    if (tipoPeriodo === 'personalizado' && dataInicioPersonalizada && dataFimPersonalizada) {
      // Período livre com datas exatas de início e fim (ex.: 15/03 a 14/04)
      const dIni = new Date(`${dataInicioPersonalizada}T00:00:00`)
      const dFim = new Date(`${dataFimPersonalizada}T00:00:00`)

      let metaPrincipal = 0
      let meta1 = 0
      let meta2 = 0
      let meta3 = 0
      let realizadoFat = 0
      let fatAnoAnteriorMesmoPeriodo = 0
      let realizadoTickets = 0
      let tksAnoAnteriorMesmoPeriodo = 0
      let realizadoVolume = 0
      let volAnoAnteriorMesmoPeriodo = 0
      let mesesComRealizado = 0

      const dIniTime = dIni.getTime()
      const dFimTime = dFim.getTime()

      if (dIniTime <= dFimTime) {
        // Itera dia a dia no período escolhido
        const cur = new Date(dIni)
        while (cur <= dFim) {
          const y = cur.getFullYear()
          const m = cur.getMonth() + 1
          const diasNoMes = new Date(y, m, 0).getDate()

          // Metas e realizados do mês atual no período
          const at = y === anoSelecionado ? mapaMetasAtual.get(m) : undefined
          const ant = mapaMetasAnterior.get(m)

          if (diasNoMes > 0 && at) {
            const pesoDia = 1 / diasNoMes

            let metaMesPrincipal = 0
            if (ehCacauShow) {
              metaMesPrincipal = at.meta_1 || at.meta_mec || 0
            } else if (ehPingoDoce) {
              metaMesPrincipal = at.meta_1 || 0
            } else {
              metaMesPrincipal = at.meta_1 || at.meta_mec || 0
            }

            metaPrincipal += metaMesPrincipal * pesoDia
            meta1 += (at.meta_1 || 0) * pesoDia
            meta2 += (at.meta_2 || 0) * pesoDia
            meta3 += (at.meta_3 || 0) * pesoDia

            if (at.realizado_faturamento && at.realizado_faturamento > 0) {
              realizadoFat += at.realizado_faturamento * pesoDia
              realizadoTickets += (at.realizado_tickets || 0) * pesoDia
              realizadoVolume += (at.realizado_volume || 0) * pesoDia

              // Comparativo proporcional com o mesmo período do ano anterior
              if (ant && ant.realizado_faturamento && ant.realizado_faturamento > 0) {
                const diasNoMesAnt = new Date(y - 1, m, 0).getDate()
                const pesoDiaAnt = diasNoMesAnt > 0 ? 1 / diasNoMesAnt : pesoDia
                fatAnoAnteriorMesmoPeriodo += ant.realizado_faturamento * pesoDiaAnt
                tksAnoAnteriorMesmoPeriodo += (ant.realizado_tickets || 0) * pesoDiaAnt
                volAnoAnteriorMesmoPeriodo += (ant.realizado_volume || 0) * pesoDiaAnt
              }
            }
          }

          cur.setDate(cur.getDate() + 1)
        }

        // Quantos meses no período tiveram realizado > 0
        const mesesNoIntervalo = new Set<number>()
        const cCur = new Date(dIni)
        while (cCur <= dFim) {
          if (cCur.getFullYear() === anoSelecionado) {
            mesesNoIntervalo.add(cCur.getMonth() + 1)
          }
          cCur.setDate(cCur.getDate() + 1)
        }
        for (const mNum of mesesNoIntervalo) {
          const at = mapaMetasAtual.get(mNum)
          if (at?.realizado_faturamento && at.realizado_faturamento > 0) {
            mesesComRealizado++
          }
        }
      }

      const atingimentoGeral = metaPrincipal > 0 ? (realizadoFat / metaPrincipal) * 100 : 0
      const crescimentoVsAnoAnterior =
        fatAnoAnteriorMesmoPeriodo > 0
          ? ((realizadoFat - fatAnoAnteriorMesmoPeriodo) / fatAnoAnteriorMesmoPeriodo) * 100
          : 0
      const tmGeral = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0
      const pmGeral = realizadoVolume > 0 ? realizadoFat / realizadoVolume : 0
      const paGeral = realizadoTickets > 0 ? realizadoVolume / realizadoTickets : 0

      return {
        tituloMetaPrincipal,
        metaPrincipal,
        meta1,
        meta2,
        meta3,
        realizadoFat,
        fatAnoAnteriorMesmoPeriodo,
        realizadoTickets: Math.round(realizadoTickets),
        tksAnoAnteriorMesmoPeriodo: Math.round(tksAnoAnteriorMesmoPeriodo),
        realizadoVolume: Math.round(realizadoVolume),
        mesesComRealizado,
        atingimentoGeral,
        crescimentoVsAnoAnterior,
        tmGeral,
        pmGeral,
        paGeral,
        ehPersonalizado: true,
      }
    }

    // Período Ano Inteiro (padrão)
    let metaPrincipal = 0
    let meta1 = 0
    let meta2 = 0
    let meta3 = 0
    let realizadoFat = 0
    let realizadoTickets = 0
    let realizadoVolume = 0
    let mesesComRealizado = 0

    // Comparativo com o MESMO período do ano anterior:
    // Apenas meses com realizado no ano corrente (meses fechados)
    let fatAnoAnteriorMesmoPeriodo = 0
    let tksAnoAnteriorMesmoPeriodo = 0
    let volAnoAnteriorMesmoPeriodo = 0

    for (let mes = 1; mes <= 12; mes++) {
      const at = mapaMetasAtual.get(mes)
      const ant = mapaMetasAnterior.get(mes)

      if (at) {
        if (ehCacauShow) {
          metaPrincipal += at.meta_1 || at.meta_mec || 0
        } else if (ehPingoDoce) {
          metaPrincipal += at.meta_1 || 0
        } else {
          metaPrincipal += at.meta_1 || at.meta_mec || 0
        }

        meta1 += at.meta_1 || 0
        meta2 += at.meta_2 || 0
        meta3 += at.meta_3 || 0
        if (at.realizado_faturamento && at.realizado_faturamento > 0) {
          realizadoFat += at.realizado_faturamento
          realizadoTickets += at.realizado_tickets || 0
          realizadoVolume += at.realizado_volume || 0
          mesesComRealizado++

          // Ponto 4: Soma no ano anterior SOMENTE os meses equivalentes aos que já fecharam
          if (ant && ant.realizado_faturamento && ant.realizado_faturamento > 0) {
            fatAnoAnteriorMesmoPeriodo += ant.realizado_faturamento
            tksAnoAnteriorMesmoPeriodo += ant.realizado_tickets || 0
            volAnoAnteriorMesmoPeriodo += ant.realizado_volume || 0
          }
        }
      }
    }

    const atingimentoGeral = metaPrincipal > 0 ? (realizadoFat / metaPrincipal) * 100 : 0
    const crescimentoVsAnoAnterior =
      fatAnoAnteriorMesmoPeriodo > 0
        ? ((realizadoFat - fatAnoAnteriorMesmoPeriodo) / fatAnoAnteriorMesmoPeriodo) * 100
        : 0
    const tmGeral = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0
    const pmGeral = realizadoVolume > 0 ? realizadoFat / realizadoVolume : 0
    const paGeral = realizadoTickets > 0 ? realizadoVolume / realizadoTickets : 0

    return {
      tituloMetaPrincipal,
      metaPrincipal,
      meta1,
      meta2,
      meta3,
      realizadoFat,
      fatAnoAnteriorMesmoPeriodo,
      realizadoTickets,
      tksAnoAnteriorMesmoPeriodo,
      realizadoVolume,
      volAnoAnteriorMesmoPeriodo,
      mesesComRealizado,
      atingimentoGeral,
      crescimentoVsAnoAnterior,
      tmGeral,
      pmGeral,
      paGeral,
      ehPersonalizado: false,
    }
  }, [
    tipoPeriodo,
    dataInicioPersonalizada,
    dataFimPersonalizada,
    anoSelecionado,
    mapaMetasAtual,
    mapaMetasAnterior,
    ehCacauShow,
    ehPingoDoce,
  ])

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-amber-600" />
            <h1 className="text-lg font-bold text-slate-900">Planejamento e Gestão de Metas</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Metas comerciais mensais baseadas no histórico do ano anterior, comparativos % e
            distribuição diária de faturamento.
          </p>
        </div>

        {/* Seleção de Loja, Ano e Configuração */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
            <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
              <SelectTrigger className="text-xs h-9 bg-white font-medium">
                <SelectValue placeholder="Selecione a Loja" />
              </SelectTrigger>
              <SelectContent>
                {(podeAplicarPesosTodasLojas || podeVerMultiLojasSomenteVisualizacao) && (
                  <SelectItem
                    value="todas"
                    className="text-xs font-semibold text-indigo-900 bg-indigo-50/50"
                  >
                    Todas as lojas (Consolidado)
                  </SelectItem>
                )}
                {lojas.map((l) => (
                  <SelectItem key={l.id} value={l.id} className="text-xs">
                    {l.codigo} — {l.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Alternador de Período: Ano Inteiro ou Período Livre (oculto para perfil de loja) */}
          {!restritoMesCorrenteEAnterior && (
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setTipoPeriodo('ano')}
                className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                  tipoPeriodo === 'ano'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ano Inteiro
              </button>
              <button
                type="button"
                onClick={() => setTipoPeriodo('personalizado')}
                className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                  tipoPeriodo === 'personalizado'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Período Livre
              </button>
            </div>
          )}

          {tipoPeriodo === 'ano' ? (
            <div className="flex items-center border border-slate-200 rounded-lg bg-white h-9 px-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-600 hover:text-slate-900"
                onClick={() => setAnoSelecionado((a) => a - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-xs font-bold px-2 text-slate-800">{anoSelecionado}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-600 hover:text-slate-900"
                onClick={() => setAnoSelecionado((a) => a + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 h-9">
              <span className="text-[11px] text-slate-500 font-medium">De</span>
              <input
                type="date"
                value={dataInicioPersonalizada}
                onChange={(e) => setDataInicioPersonalizada(e.target.value)}
                className="text-xs border-0 bg-transparent p-0 text-slate-800 focus:outline-none focus:ring-0 font-medium cursor-pointer"
              />
              <span className="text-[11px] text-slate-500 font-medium">até</span>
              <input
                type="date"
                value={dataFimPersonalizada}
                onChange={(e) => setDataFimPersonalizada(e.target.value)}
                className="text-xs border-0 bg-transparent p-0 text-slate-800 focus:outline-none focus:ring-0 font-medium cursor-pointer"
              />
            </div>
          )}

          {podeEditarMetasSomenteEscrita && !modoTodasLojas && (
            <>
              <Button
                variant="default"
                size="sm"
                onClick={() => setModalImportarFechamentosOpen(true)}
                className="text-xs h-9 gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                title="Importar planilhas de fechamento para distribuição diária retroativa de 12 meses"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar planilhas de fechamento
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalImportacaoOpen(true)}
                className="text-xs h-9 gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50"
                title="Importar planilha de metas com grade anual de 12 meses"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                Importar Planilha Anual
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalConfigModeloOpen(true)}
                className="text-xs h-9 gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50"
                title="Configurar qual modelo de operação esta loja utiliza"
              >
                <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                Modelo:{' '}
                {lojaAtiva
                  ? `${lojaAtiva.codigo} — ${modeloAtivo?.nome?.split('/')[0] || 'Configurar'}`
                  : 'Configurar'}
              </Button>
            </>
          )}

          {podeExportarPdfMetas && !podeVerMultiLojasSomenteVisualizacao && (
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-200">
              <input
                type="month"
                value={competenciaPdf}
                onChange={(e) => setCompetenciaPdf(e.target.value)}
                className="text-xs h-9 px-2 bg-white border border-slate-200 rounded-lg text-slate-800 font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-slate-300"
                title="Selecione a competência para o relatório resumido em PDF"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={exportandoPdf || !competenciaPdf}
                onClick={async () => {
                  if (!competenciaPdf) return
                  setExportandoPdf(true)
                  try {
                    await baixarRelatorioMetasPdf(competenciaPdf)
                    toast({
                      title: 'PDF gerado com sucesso',
                      description: `Relatório resumido da competência ${competenciaPdf} exportado.`,
                    })
                  } catch (err: any) {
                    toast({
                      title: 'Erro ao gerar PDF',
                      description: err?.message || 'Falha ao processar o relatório de metas.',
                      variant: 'destructive',
                    })
                  } finally {
                    setExportandoPdf(false)
                  }
                }}
                className="text-xs h-9 gap-1.5 border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium"
                title="Exportar relatório resumido das metas (L01 a L11 + Canais) em PDF"
              >
                {exportandoPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-slate-600" />
                )}
                Exportar PDF
              </Button>

              {/* Exportadores da aba Distribuição Diária: Loja (XLSX) e Todas (ZIP) */}
              {abaAtiva === 'distribuicao_diaria' && !podeVerMultiLojasSomenteVisualizacao && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      exportandoXlsxLoja || !lojaAtiva || modoTodasLojas || !lojaSelecionadaId
                    }
                    onClick={async () => {
                      if (!lojaAtiva) return
                      const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
                      setExportandoXlsxLoja(true)
                      try {
                        await exportarMetasLojaXlsx(lojaAtiva, comp, distribuicaoDiaria, {
                          modeloCodigo,
                          ehCacauShow,
                          ehPingoDoce,
                          ehUnderDown,
                          ehHavaianas,
                        })
                        toast({
                          title: 'XLSX exportado com sucesso',
                          description: `Distribuição diária de ${lojaAtiva.codigo} (${comp}) exportada.`,
                        })
                      } catch (err: any) {
                        toast({
                          title: 'Erro ao exportar XLSX',
                          description: err?.message || 'Falha ao gerar planilha de metas da loja.',
                          variant: 'destructive',
                        })
                      } finally {
                        setExportandoXlsxLoja(false)
                      }
                    }}
                    className="text-xs h-9 gap-1.5 border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium disabled:opacity-50"
                    title={
                      modoTodasLojas || !lojaAtiva
                        ? 'Selecione uma loja individual para exportar o XLSX diário'
                        : `Exportar distribuição diária de ${lojaAtiva?.codigo} em XLSX`
                    }
                  >
                    {exportandoXlsxLoja ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <FileSpreadsheetIcon className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    Exportar loja (XLSX)
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    disabled={exportandoZipTodas || lojas.length === 0}
                    onClick={async () => {
                      if (lojas.length === 0) return
                      const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
                      setExportandoZipTodas(true)
                      try {
                        // Se já temos os dados consolidados em memória da mesma competência, aproveitamos
                        const mapaDist: Map<string, MetaDistribuicaoDiaria[]> | undefined =
                          lojasConsolidadas.length > 0
                            ? new Map(
                                lojasConsolidadas.map((item) => [
                                  item.loja.id,
                                  item.distribuicaoDiaria,
                                ]),
                              )
                            : undefined

                        const res = await exportarTodasLojasZip(lojas, comp, mapaDist)
                        toast({
                          title: 'ZIP exportado com sucesso',
                          description: `Arquivo ${res.nomeZip} gerado contendo ${res.totalLojas} planilhas.`,
                        })
                      } catch (err: any) {
                        toast({
                          title: 'Erro ao exportar ZIP',
                          description:
                            err?.message || 'Falha ao gerar arquivo compactado das lojas.',
                          variant: 'destructive',
                        })
                      } finally {
                        setExportandoZipTodas(false)
                      }
                    }}
                    className="text-xs h-9 gap-1.5 border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium disabled:opacity-50"
                    title="Exportar ZIP contendo a planilha XLSX de cada loja acessível"
                  >
                    {exportandoZipTodas ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                    ) : (
                      <Archive className="w-3.5 h-3.5 text-indigo-600" />
                    )}
                    Exportar todas (ZIP)
                  </Button>

                  {/* Botão Enviar por WhatsApp (manual via wa.me) */}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!lojaAtiva || modoTodasLojas || !lojaSelecionadaId}
                    onClick={() => {
                      if (!lojaAtiva) return
                      const rawCampo = (lojaAtiva.whatsapp_envio_metas || '').trim()
                      const mesNome =
                        MESES.find((m) => m.num === mesDistribuicao)?.nome ||
                        `Mês ${mesDistribuicao}`

                      // Monta mensagem completa de metas com resumo, tabela de distribuição diária e totalizador
                      const resumoMsg = formatarMensagemWhatsAppMetas({
                        lojaCodigo: lojaAtiva.codigo,
                        lojaNome: lojaAtiva.nome,
                        mesNome,
                        ano: anoSelecionado,
                        mesNum: mesDistribuicao,
                        distribuicaoDiaria,
                        metaMensal: metaMensalCompetenciaAtual,
                      })

                      const encoded = encodeURIComponent(resumoMsg.texto)

                      // Se o campo estiver vazio, abre wa.me genérico sem número pré-definido
                      if (!rawCampo) {
                        try {
                          const w = window.open(`https://wa.me/?text=${encoded}`, '_blank')
                          if (!w) {
                            setConversasBloqueadasWhatsapp([
                              {
                                numero: {
                                  rawDigits: 'destinatário manual',
                                  waPhone: '',
                                  valido: true,
                                },
                                url: `https://wa.me/?text=${encoded}`,
                              },
                            ])
                            setModalWhatsappBloqueadoOpen(true)
                            return
                          }
                        } catch (err) {
                          console.warn('Erro ao abrir WhatsApp sem número:', err)
                        }
                        toast({
                          title: 'WhatsApp aberto',
                          description:
                            'Mensagem completa pronta carregada (nenhum número cadastrado na loja).',
                        })
                        return
                      }

                      // Extrai e valida individualmente cada número do campo (suporta múltiplos separados por vírgula)
                      const analisados = extrairNumerosWhatsApp(rawCampo)
                      const validos = analisados.filter((n) => n.valido)

                      if (validos.length === 0) {
                        toast({
                          title: 'WhatsApp inválido no cadastro da loja',
                          description:
                            'Nenhum número válido encontrado. Verifique o cadastro em Cadastros Gerais > Lojas (informe DDD + número).',
                          variant: 'destructive',
                        })
                        return
                      }

                      // DISPARO SÍNCRONO NO MESMO CLIQUE (sem setTimeout) para evitar bloqueio de pop-up
                      // Se algum window.open retornar null/undefined/fechado ou lançar exceção,
                      // o número é guardado para exibição imediata no Dialog com botões manuais.
                      const bloqueados: Array<{ numero: NumeroWhatsAppValidado; url: string }> = []
                      let abertosComSucesso = 0

                      for (const n of validos) {
                        const url = `https://wa.me/${n.waPhone}?text=${encoded}`
                        try {
                          const w = window.open(url, '_blank')
                          if (!w || w.closed || typeof w.closed === 'undefined') {
                            bloqueados.push({ numero: n, url })
                          } else {
                            abertosComSucesso++
                          }
                        } catch (err) {
                          console.warn('Bloqueio detectado ao abrir WhatsApp:', err)
                          bloqueados.push({ numero: n, url })
                        }
                      }

                      if (bloqueados.length > 0) {
                        setConversasBloqueadasWhatsapp(bloqueados)
                        setModalWhatsappBloqueadoOpen(true)
                        if (abertosComSucesso > 0) {
                          toast({
                            title: `${abertosComSucesso} conversa(s) aberta(s)`,
                            description: `${bloqueados.length} conversa(s) bloqueada(s) pelo navegador. Clique nos botões para abrir.`,
                          })
                        }
                        return
                      }

                      if (validos.length === 1) {
                        toast({
                          title: 'WhatsApp aberto',
                          description: `Conversa aberta para ${validos[0].rawDigits}.`,
                        })
                      } else {
                        toast({
                          title: `${validos.length} conversas abertas no WhatsApp`,
                          description: `Conversas abertas para: ${validos.map((v) => v.rawDigits).join(', ')}.`,
                        })
                      }
                    }}
                    className="text-xs h-9 gap-1.5 border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 font-medium disabled:opacity-50"
                    title={
                      lojaAtiva?.whatsapp_envio_metas
                        ? `Enviar metas por WhatsApp para ${lojaAtiva.whatsapp_envio_metas}`
                        : 'Abrir WhatsApp com mensagem pronta das metas diárias'
                    }
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    Enviar por WhatsApp
                  </Button>

                  {/* Botão Enviar por E-mail (disparo manual imediato para a loja selecionada) */}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      enviandoEmailLoja || !lojaAtiva || modoTodasLojas || !lojaSelecionadaId
                    }
                    onClick={async () => {
                      if (!lojaAtiva) return
                      const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
                      if (!lojaAtiva.email_envio_metas?.trim()) {
                        toast({
                          title: 'Loja sem e-mail cadastrado',
                          description:
                            'Cadastre ao menos um e-mail em Cadastros Gerais > Lojas para enviar as metas.',
                          variant: 'destructive',
                        })
                        return
                      }

                      setEnviandoEmailLoja(true)
                      try {
                        const res = await dispararEnvioMetasEmailLoja(
                          lojaAtiva,
                          comp,
                          distribuicaoDiaria,
                        )
                        if (res.status === 'enviado') {
                          toast({
                            title: 'E-mail enviado com sucesso',
                            description: `XLSX de metas enviado para: ${res.destinatarios}`,
                          })
                        } else if (res.status === 'sem_email') {
                          toast({
                            title: 'Sem e-mail cadastrado',
                            description: res.mensagem,
                            variant: 'destructive',
                          })
                        } else {
                          toast({
                            title: 'Falha no envio',
                            description: res.mensagem,
                            variant: 'destructive',
                          })
                        }
                      } catch (err: any) {
                        toast({
                          title: 'Erro ao disparar envio',
                          description: err?.message || 'Falha ao processar envio de e-mail.',
                          variant: 'destructive',
                        })
                      } finally {
                        setEnviandoEmailLoja(false)
                      }
                    }}
                    className="text-xs h-9 gap-1.5 border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-800 font-medium disabled:opacity-50"
                    title={
                      lojaAtiva?.email_envio_metas
                        ? `Enviar XLSX por e-mail para: ${lojaAtiva.email_envio_metas}`
                        : 'Cadastre o e-mail no cadastro da loja para enviar'
                    }
                  >
                    {enviandoEmailLoja ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                    ) : (
                      <Mail className="w-3.5 h-3.5 text-indigo-600" />
                    )}
                    Enviar por E-mail
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* TABS SIMPLES SEM BADGES */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        {!restritoMesCorrenteEAnterior && (
          <button
            type="button"
            onClick={() => setAbaAtiva('grade_mensal')}
            style={
              abaAtiva === 'grade_mensal'
                ? {
                    backgroundColor: 'var(--cor-cabecalho-fundo, #0f172a)',
                    color: 'var(--cor-cabecalho-texto, #ffffff)',
                  }
                : undefined
            }
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              abaAtiva === 'grade_mensal'
                ? 'shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Grade Histórica de Metas ({anoSelecionado})
          </button>
        )}

        <button
          type="button"
          onClick={() => setAbaAtiva('distribuicao_diaria')}
          style={
            abaAtiva === 'distribuicao_diaria'
              ? {
                  backgroundColor: 'var(--cor-cabecalho-fundo, #0f172a)',
                  color: 'var(--cor-cabecalho-texto, #ffffff)',
                }
              : undefined
          }
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
            abaAtiva === 'distribuicao_diaria'
              ? 'shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          Distribuição Diária de Metas
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('relatorio_mensal')}
          style={
            abaAtiva === 'relatorio_mensal'
              ? {
                  backgroundColor: 'var(--cor-cabecalho-fundo, #0f172a)',
                  color: 'var(--cor-cabecalho-texto, #ffffff)',
                }
              : undefined
          }
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
            abaAtiva === 'relatorio_mensal'
              ? 'shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Relatório mensal
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('acompanhamento_envios')}
          style={
            abaAtiva === 'acompanhamento_envios'
              ? {
                  backgroundColor: 'var(--cor-cabecalho-fundo, #0f172a)',
                  color: 'var(--cor-cabecalho-texto, #ffffff)',
                }
              : undefined
          }
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
            abaAtiva === 'acompanhamento_envios'
              ? 'shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          Acompanhamento de Envios
        </button>

        <div className="ml-auto flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block"></span>
            Planejamento futuro
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block"></span>
            Meta Batida
          </span>
        </div>
      </div>

      {/* MODO TODAS AS LOJAS: GRADE CONSOLIDADA DO GRUPO */}
      {modoTodasLojas ? (
        abaAtiva === 'relatorio_mensal' ? (
          <RelatorioMensal lojas={lojas} />
        ) : abaAtiva === 'acompanhamento_envios' ? (
          <PainelAcompanhamentoEnviosMetas
            competencia={`${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`}
            lojas={lojas}
            podeDisparar={podeEditarMetasSomenteEscrita}
          />
        ) : (
          <GradeConsolidadaGrupo
            lojasMetas={lojasConsolidadas}
            anoSelecionado={anoSelecionado}
            mesDistribuicao={mesDistribuicao}
            abaAtiva={abaAtiva}
            loading={loadingConsolidado}
          />
        )
      ) : (
        <>
          {/* ABA 1: GRADE HISTÓRICA DE METAS */}
          {abaAtiva === 'grade_mensal' && (
            <div className="space-y-4">
              {/* Card Resumo Anual / Período Ajustável */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                    {totaisAno.ehPersonalizado
                      ? `Meta do Período (${totaisAno.tituloMetaPrincipal})`
                      : `${totaisAno.tituloMetaPrincipal} Anual`}
                  </span>
                  <strong className="text-sm font-bold text-slate-900">
                    {formatBRL(totaisAno.metaPrincipal)}
                  </strong>
                  {totaisAno.ehPersonalizado && (
                    <span className="text-[10px] text-indigo-600 font-medium block">
                      Período recalculado
                    </span>
                  )}
                </div>

                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                    {totaisAno.ehPersonalizado ? 'Realizado no Período' : 'Realizado Acumulado'}
                  </span>
                  <strong className="text-sm font-bold text-slate-900">
                    {formatBRL(totaisAno.realizadoFat)}
                  </strong>
                  <span className="text-[10px] text-slate-500 block">
                    {totaisAno.ehPersonalizado
                      ? `${totaisAno.mesesComRealizado} dia(s) com fechamento`
                      : `${totaisAno.mesesComRealizado} mês(es) com fechamento`}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                    Atingimento ({totaisAno.tituloMetaPrincipal})
                  </span>
                  <strong
                    className={`text-sm font-bold ${
                      totaisAno.atingimentoGeral >= 100 ? 'text-emerald-700' : 'text-slate-800'
                    }`}
                  >
                    {formatPercent(totaisAno.atingimentoGeral)}
                  </strong>
                  {totaisAno.ehPersonalizado && (
                    <span className="text-[10px] text-slate-500 block">
                      Faturamento x Meta no período
                    </span>
                  )}
                </div>

                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                    {totaisAno.ehPersonalizado
                      ? `Vs Mesmo Período (${anoSelecionado - 1})`
                      : `Vs Mesmo Período (${anoSelecionado - 1})`}
                  </span>
                  <div>
                    <strong
                      className={`text-sm font-bold flex items-center gap-1 ${
                        totaisAno.crescimentoVsAnoAnterior >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {totaisAno.crescimentoVsAnoAnterior >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      {formatPercent(totaisAno.crescimentoVsAnoAnterior, true)}
                    </strong>
                    <span
                      className="text-[10px] text-slate-500 block truncate"
                      title={`Ant: ${formatBRL(totaisAno.fatAnoAnteriorMesmoPeriodo)} vs Atual: ${formatBRL(totaisAno.realizadoFat)}`}
                    >
                      Ant: {formatBRL(totaisAno.fatAnoAnteriorMesmoPeriodo)} vs Atual:{' '}
                      {formatBRL(totaisAno.realizadoFat)}
                    </span>
                    {totaisAno.ehPersonalizado && (
                      <span className="text-[9px] text-indigo-600 font-medium block">
                        {dataInicioPersonalizada.split('-').reverse().join('/')} a{' '}
                        {dataFimPersonalizada.split('-').reverse().join('/')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  {(() => {
                    const tksAnt = totaisAno.tksAnoAnteriorMesmoPeriodo || 0
                    const tksAtual = totaisAno.realizadoTickets || 0
                    const diffTksPct =
                      tksAnt > 0 && tksAtual > 0 ? ((tksAtual - tksAnt) / tksAnt) * 100 : null

                    const tmAnt =
                      tksAnt > 0 && totaisAno.fatAnoAnteriorMesmoPeriodo > 0
                        ? totaisAno.fatAnoAnteriorMesmoPeriodo / tksAnt
                        : 0
                    const tmAtual = totaisAno.tmGeral || 0
                    const diffTmPct =
                      tmAnt > 0 && tmAtual > 0 ? ((tmAtual - tmAnt) / tmAnt) * 100 : null

                    return (
                      <>
                        <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                          Tickets vs Ant. ({anoSelecionado - 1})
                        </span>
                        <div className="flex items-baseline justify-between gap-1">
                          <strong className="text-sm font-bold text-slate-900">
                            {formatNumero(tksAtual)} tks
                          </strong>
                          {diffTksPct !== null && (
                            <span
                              className={`text-[11px] font-bold flex items-center gap-0.5 ${
                                diffTksPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {diffTksPct >= 0 ? '+' : ''}
                              {diffTksPct.toFixed(1)}%
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[10px] text-slate-500 block truncate"
                          title={`Ant: ${formatNumero(tksAnt)} tks vs Atual: ${formatNumero(tksAtual)} tks`}
                        >
                          Ant: {formatNumero(tksAnt)} tks
                        </span>
                        <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between text-[10px]">
                          <span className="text-slate-500">
                            TM: <strong>{formatBRL(tmAtual)}</strong>
                          </span>
                          {diffTmPct !== null && (
                            <span
                              className={`font-semibold ${
                                diffTmPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                              title={`Ant: ${formatBRL(tmAnt)} vs Atual: ${formatBRL(tmAtual)}`}
                            >
                              {diffTmPct >= 0 ? '+' : ''}
                              {diffTmPct.toFixed(1)}%
                            </span>
                          )}
                        </div>
                      </>
                    )
                  })()}
                </div>

                {modeloCodigo === 'havaianas' ? (
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    {(() => {
                      const volAnt = totaisAno.volAnoAnteriorMesmoPeriodo || 0
                      const volAtual = totaisAno.realizadoVolume || 0
                      const diffVolPct =
                        volAnt > 0 && volAtual > 0 ? ((volAtual - volAnt) / volAnt) * 100 : null

                      const fatAnt = totaisAno.fatAnoAnteriorMesmoPeriodo || 0
                      const tksAnt = totaisAno.tksAnoAnteriorMesmoPeriodo || 0

                      const pmAnt = volAnt > 0 && fatAnt > 0 ? fatAnt / volAnt : 0
                      const pmAtual = totaisAno.pmGeral || 0
                      const diffPmPct =
                        pmAnt > 0 && pmAtual > 0 ? ((pmAtual - pmAnt) / pmAnt) * 100 : null

                      const paAnt = tksAnt > 0 && volAnt > 0 ? volAnt / tksAnt : 0
                      const paAtual = totaisAno.paGeral || 0
                      const diffPaPct =
                        paAnt > 0 && paAtual > 0 ? ((paAtual - paAnt) / paAnt) * 100 : null

                      return (
                        <>
                          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                            Volume / PM / P/A vs Ant. ({anoSelecionado - 1})
                          </span>
                          <div className="flex items-baseline justify-between gap-1">
                            <strong className="text-sm font-bold text-slate-900">
                              {formatNumero(volAtual)} pçs
                            </strong>
                            {diffVolPct !== null ? (
                              <span
                                className={`text-[11px] font-bold flex items-center gap-0.5 ${
                                  diffVolPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {diffVolPct >= 0 ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : (
                                  <TrendingDown className="w-3 h-3" />
                                )}
                                {diffVolPct >= 0 ? '+' : ''}
                                {diffVolPct.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-400">−</span>
                            )}
                          </div>
                          <span
                            className="text-[10px] text-slate-500 block truncate"
                            title={
                              volAnt > 0
                                ? `Ant: ${formatNumero(volAnt)} pçs vs Atual: ${formatNumero(volAtual)} pçs`
                                : undefined
                            }
                          >
                            Ant: {volAnt > 0 ? `${formatNumero(volAnt)} pçs` : '−'}
                          </span>
                          <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between text-[10px]">
                            <span
                              className="text-slate-500 truncate"
                              title={`PM: ${formatBRL(pmAtual)} (Ant: ${pmAnt > 0 ? formatBRL(pmAnt) : '−'}) • PA: ${paAtual > 0 ? paAtual.toFixed(2) : '−'} (Ant: ${paAnt > 0 ? paAnt.toFixed(2) : '−'})`}
                            >
                              PM: <strong>{formatBRL(pmAtual)}</strong>
                              {diffPmPct !== null ? (
                                <span
                                  className={`ml-1 font-semibold ${
                                    diffPmPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  ({diffPmPct >= 0 ? '+' : ''}
                                  {diffPmPct.toFixed(1)}%)
                                </span>
                              ) : (
                                <span className="ml-1 text-slate-400 font-normal">
                                  ({pmAnt > 0 ? formatBRL(pmAnt) : '−'})
                                </span>
                              )}
                              {' • '}
                              PA: <strong>{paAtual > 0 ? paAtual.toFixed(2) : '0,00'}</strong>
                              {diffPaPct !== null ? (
                                <span
                                  className={`ml-1 font-semibold ${
                                    diffPaPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  ({diffPaPct >= 0 ? '+' : ''}
                                  {diffPaPct.toFixed(1)}%)
                                </span>
                              ) : (
                                <span className="ml-1 text-slate-400 font-normal">
                                  ({paAnt > 0 ? paAnt.toFixed(2) : '−'})
                                </span>
                              )}
                            </span>
                          </div>
                        </>
                      )
                    })()}
                  </div>
                ) : (
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                      Modelo Ativo — {lojaAtiva?.codigo}
                    </span>
                    <strong
                      className="text-xs font-semibold text-slate-800 block truncate"
                      title={`${lojaAtiva?.codigo} — ${lojaAtiva?.nome}`}
                    >
                      {lojaAtiva?.codigo} — {lojaAtiva?.nome}
                    </strong>
                    <span className="text-[10px] text-slate-500 block mt-0.5">
                      {modeloAtivo?.nome || 'Cacau / Pingo Doce'}
                    </span>
                  </div>
                )}
              </div>

              {/* TABELA ESTILO PLANILHA COM DESTAQUES VERMELHO (PLANEJAMENTO) E VERDE (META BATIDA) */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div
                  className="p-3 border-b flex items-center justify-between transition-colors"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
                    borderColor: 'var(--cor-cabecalho-faixa-borda, #f1f5f9)',
                  }}
                >
                  <div className="text-xs text-slate-800 font-medium">
                    Grade de Metas da Loja: <strong>{lojaAtiva?.codigo}</strong> — {lojaAtiva?.nome}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Clique no botão de edição de cada mês para lançar metas ou puxar realizado dos
                    fechamentos
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-28">
                          Mês / Ano
                        </th>
                        {/* Cabeçalho dos tipos de meta por perfil */}
                        {ehCacauShow && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 text-amber-950 font-bold">
                              Meta MEC
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 text-amber-950 font-bold">
                              Meta Cacau
                            </th>
                          </>
                        )}
                        {ehPingoDoce && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                              Meta 1
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                              Meta 2
                            </th>
                          </>
                        )}
                        {(ehUnderDown || ehHavaianas) && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 text-blue-900 font-bold">
                              PE
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 text-emerald-900 font-bold">
                              Meta 1
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                              Meta 2
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                              Meta 3
                            </th>
                          </>
                        )}
                        <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                          Realizado Fat.
                        </th>
                        <th className="p-2.5 text-center border-r border-slate-200">% Ating.</th>
                        <th className="p-2.5 text-right border-r border-slate-200">
                          Fat. {anoSelecionado - 1}
                        </th>
                        <th className="p-2.5 text-center border-r border-slate-200">% vs Ant.</th>

                        {/* Indicadores complementares e comparativos com ano anterior */}
                        <th className="p-2.5 text-right border-r border-slate-200">Tickets</th>

                        {/* Cacau Show e Pingo Doce: Tickets ano anterior ao lado dos tickets + % Tickets vs Ano Anterior */}
                        {(ehCacauShow || ehPingoDoce) && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              Tks {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              Tks vs Ant.
                            </th>
                          </>
                        )}

                        {/* Under Down (L03): coluna comparativa de tickets x ano anterior */}
                        {ehUnderDown && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              Tks {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              Tks vs Ant.
                            </th>
                          </>
                        )}

                        {/* Havaianas (L04, L09, L10): DUAS colunas comparativas: tickets e P/A x ano anterior */}
                        {ehHavaianas && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              Tks {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              Tks vs Ant.
                            </th>
                          </>
                        )}

                        <th className="p-2.5 text-right border-r border-slate-200">TM (R$)</th>
                        <th className="p-2.5 text-center border-r border-slate-200">TM vs Ant.</th>

                        {/* Específicos Under Down */}
                        {ehUnderDown && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200">
                              Desconto R$
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              % Desconto
                            </th>
                          </>
                        )}

                        {/* Específicos Havaianas */}
                        {ehHavaianas && (
                          <>
                            <th className="p-2.5 text-right border-r border-slate-200">
                              Volume (pçs)
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              Volume {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              Volume vs Ant.
                            </th>
                            <th className="p-2.5 text-right border-r border-slate-200">PM (R$)</th>
                            <th className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              PM {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              PM vs Ant.
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">P/A</th>
                            <th className="p-2.5 text-center border-r border-slate-200 text-slate-500">
                              P/A {anoSelecionado - 1}
                            </th>
                            <th className="p-2.5 text-center border-r border-slate-200">
                              P/A vs Ant.
                            </th>
                          </>
                        )}

                        <th className="p-2.5 text-center w-24">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mesesExibidos.map((mes) => {
                        const at = mapaMetasAtual.get(mes.num)
                        const ant = mapaMetasAnterior.get(mes.num)

                        // Mapeamento por perfil:
                        // Cacau Show: Meta MEC = meta_1, Meta Cacau = meta_2
                        // Pingo Doce: Meta 1 = meta_1, Meta 2 = meta_2
                        // Under Down e Havaianas: PE = meta_mec, Meta 1 = meta_1, Meta 2 = meta_2, Meta 3 = meta_3
                        const meta1 = at?.meta_1 || 0
                        const metaMec = ehCacauShow
                          ? at?.meta_1 || at?.meta_mec || 0
                          : at?.meta_mec || 0
                        const metaCacau = ehCacauShow
                          ? at?.meta_2 || at?.meta_cacau || 0
                          : at?.meta_cacau || 0
                        // Under Down e Havaianas: PE é sempre exatamente 95% da meta 1
                        const metaPe =
                          ehUnderDown || ehHavaianas
                            ? meta1 > 0
                              ? Math.round(meta1 * 0.95 * 100) / 100
                              : at?.meta_mec || 0
                            : at?.meta_mec || 0
                        const meta2 = at?.meta_2 || 0
                        const meta3 = at?.meta_3 || 0
                        const realizadoFat = at?.realizado_faturamento || 0

                        // Meta de referência para atingimento do mês
                        let metaRefMes = meta1
                        if (ehCacauShow) {
                          metaRefMes = metaMec > 0 ? metaMec : metaCacau
                        } else if (ehPingoDoce) {
                          metaRefMes = meta1 > 0 ? meta1 : meta2
                        } else {
                          // Under Down e Havaianas
                          metaRefMes = meta1 > 0 ? meta1 : metaPe > 0 ? metaPe : meta2
                        }

                        const atingimento =
                          metaRefMes > 0 && realizadoFat > 0 ? (realizadoFat / metaRefMes) * 100 : 0
                        const bateuMetaRef =
                          realizadoFat > 0 && metaRefMes > 0 && realizadoFat >= metaRefMes

                        // REGRA: Iluminar SOMENTE a célula da MAIOR meta atingida
                        let bateuMec = false
                        let bateuCacau = false
                        let bateuPe = false
                        let bateuM1 = false
                        let bateuM2 = false
                        let bateuM3 = false

                        if (realizadoFat > 0) {
                          if (ehCacauShow) {
                            // Ordem de patamar: Meta MEC (1) -> Meta Cacau (2)
                            // Atingiu Meta Cacau (maior)? Ilumina SOMENTE Meta Cacau.
                            // Senão, se atingiu Meta MEC? Ilumina SOMENTE Meta MEC.
                            if (metaCacau > 0 && realizadoFat >= metaCacau) {
                              bateuCacau = true
                            } else if (metaMec > 0 && realizadoFat >= metaMec) {
                              bateuMec = true
                            }
                          } else if (ehPingoDoce) {
                            // Ordem: Meta 1 -> Meta 2
                            if (meta2 > 0 && realizadoFat >= meta2) {
                              bateuM2 = true
                            } else if (meta1 > 0 && realizadoFat >= meta1) {
                              bateuM1 = true
                            }
                          } else {
                            // Under Down / Havaianas: PE -> Meta 1 -> Meta 2 -> Meta 3
                            if (meta3 > 0 && realizadoFat >= meta3) {
                              bateuM3 = true
                            } else if (meta2 > 0 && realizadoFat >= meta2) {
                              bateuM2 = true
                            } else if (meta1 > 0 && realizadoFat >= meta1) {
                              bateuM1 = true
                            } else if (metaPe > 0 && realizadoFat >= metaPe) {
                              bateuPe = true
                            }
                          }
                        }

                        // Destaque funcional em vermelho para meses futuros / em planejamento (meta lançada sem realizado)
                        const ehPlanejamentoFuturo =
                          metaRefMes > 0 && (!realizadoFat || realizadoFat === 0)

                        // Comparativo de Faturamento com mesmo mês do ano anterior
                        const fatAnterior = ant?.realizado_faturamento || 0
                        const compVsAnt =
                          fatAnterior > 0 && realizadoFat > 0
                            ? ((realizadoFat - fatAnterior) / fatAnterior) * 100
                            : null

                        // Tickets e comparativo
                        const tksAtual = at?.realizado_tickets || 0
                        const tksAnt = ant?.realizado_tickets || 0
                        const tksVsAnt =
                          tksAnt > 0 && tksAtual > 0 ? ((tksAtual - tksAnt) / tksAnt) * 100 : null

                        // TM: para Under Down e Havaianas prevalece SEMPRE a derivação exata dos realizados para nunca dessincronizar
                        const tmAtual =
                          ehUnderDown || ehHavaianas
                            ? at?.realizado_tickets && realizadoFat
                              ? realizadoFat / at.realizado_tickets
                              : 0
                            : at?.realizado_tm ||
                              (at?.realizado_tickets && realizadoFat
                                ? realizadoFat / at.realizado_tickets
                                : 0)
                        const tmAnt =
                          ehUnderDown || ehHavaianas
                            ? ant?.realizado_tickets && (ant?.realizado_faturamento || 0)
                              ? (ant.realizado_faturamento || 0) / ant.realizado_tickets
                              : ant?.realizado_tm || 0
                            : ant?.realizado_tm || 0
                        const tmVsAnt =
                          tmAnt > 0 && tmAtual > 0 ? ((tmAtual - tmAnt) / tmAnt) * 100 : null

                        // PM e P/A (Havaianas): derivados automáticos sempre calculados dos realizados
                        const volAtual = at?.realizado_volume || 0
                        const volAnt = ant?.realizado_volume || 0
                        const volVsAnt =
                          volAnt > 0 && volAtual > 0 ? ((volAtual - volAnt) / volAnt) * 100 : null

                        const pmAtual =
                          at?.realizado_volume && realizadoFat
                            ? realizadoFat / at.realizado_volume
                            : at?.realizado_pm || 0
                        const pmAnt =
                          ant?.realizado_volume && (ant?.realizado_faturamento || 0) > 0
                            ? (ant.realizado_faturamento || 0) / ant.realizado_volume
                            : ant?.realizado_pm || 0
                        const pmVsAnt =
                          pmAnt > 0 && pmAtual > 0 ? ((pmAtual - pmAnt) / pmAnt) * 100 : null

                        const paAtual =
                          at?.realizado_tickets && at?.realizado_volume
                            ? at.realizado_volume / at.realizado_tickets
                            : at?.realizado_pa || 0
                        const paAnt =
                          ant?.realizado_tickets && ant?.realizado_volume
                            ? ant.realizado_volume / ant.realizado_tickets
                            : ant?.realizado_pa || 0
                        const paVsAnt =
                          paAnt > 0 && paAtual > 0 ? ((paAtual - paAnt) / paAnt) * 100 : null

                        return (
                          <tr
                            key={mes.num}
                            className={`transition-colors hover:bg-slate-50/70 ${
                              ehPlanejamentoFuturo ? 'bg-rose-50/30' : ''
                            }`}
                          >
                            {/* Mês / Ano */}
                            <td className="p-2.5 font-medium text-slate-800 border-r border-slate-200 sticky left-0 bg-inherit z-10 flex items-center justify-between">
                              <span>
                                {mes.nome.substring(0, 3)}/{anoSelecionado}
                              </span>
                              {bateuMetaRef && (
                                <span className="text-[10px] font-semibold text-emerald-700">
                                  (Batida)
                                </span>
                              )}
                              {ehPlanejamentoFuturo && (
                                <span className="text-[10px] font-semibold text-rose-600">
                                  (Plan)
                                </span>
                              )}
                            </td>

                            {/* Colunas de Meta por perfil — Iluminar em verde claro SOMENTE a célula da meta batida */}

                            {/* 1. CACAU SHOW: Meta MEC + Meta Cacau */}
                            {ehCacauShow && (
                              <>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuMec
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : ehPlanejamentoFuturo
                                        ? 'text-rose-700 font-bold'
                                        : 'text-slate-800'
                                  }`}
                                >
                                  {formatBRL(metaMec)}
                                </td>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuCacau
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {formatBRL(metaCacau)}
                                </td>
                              </>
                            )}

                            {/* 2. PINGO DOCE: Meta 1 + Meta 2 */}
                            {ehPingoDoce && (
                              <>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuM1
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : ehPlanejamentoFuturo
                                        ? 'text-rose-700 font-bold'
                                        : 'text-slate-800'
                                  }`}
                                >
                                  {formatBRL(meta1)}
                                </td>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuM2
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {formatBRL(meta2)}
                                </td>
                              </>
                            )}

                            {/* 3. UNDER DOWN & HAVAIANAS: PE + Meta 1 + Meta 2 + Meta 3 */}
                            {(ehUnderDown || ehHavaianas) && (
                              <>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuPe
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : 'text-blue-900'
                                  }`}
                                >
                                  {formatBRL(metaPe)}
                                </td>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuM1
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : ehPlanejamentoFuturo
                                        ? 'text-rose-700 font-bold'
                                        : 'text-emerald-900'
                                  }`}
                                >
                                  {formatBRL(meta1)}
                                </td>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuM2
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {formatBRL(meta2)}
                                </td>
                                <td
                                  className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                                    bateuM3
                                      ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {formatBRL(meta3)}
                                </td>
                              </>
                            )}

                            {/* Realizado Faturamento */}
                            <td
                              className={`p-2.5 text-right border-r border-slate-200 font-bold ${
                                bateuMetaRef
                                  ? 'text-emerald-800 bg-emerald-50'
                                  : realizadoFat > 0
                                    ? 'text-slate-900'
                                    : 'text-slate-400'
                              }`}
                            >
                              {formatBRL(realizadoFat)}
                            </td>

                            {/* % Atingimento */}
                            <td
                              className={`p-2.5 text-center border-r border-slate-200 font-semibold ${
                                bateuMetaRef
                                  ? 'text-emerald-800'
                                  : atingimento > 0
                                    ? 'text-slate-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {formatPercent(atingimento)}
                            </td>

                            {/* Faturamento Ano Anterior */}
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                              {formatBRL(fatAnterior)}
                            </td>

                            {/* % vs Ano Anterior */}
                            <td
                              className={`p-2.5 text-center border-r border-slate-200 font-semibold ${
                                compVsAnt === null
                                  ? 'text-slate-400'
                                  : compVsAnt >= 0
                                    ? 'text-emerald-700'
                                    : 'text-rose-600'
                              }`}
                            >
                              {compVsAnt !== null ? formatPercent(compVsAnt, true) : '-'}
                            </td>

                            {/* Tickets */}
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                              {formatNumero(tksAtual)}
                            </td>

                            {/* Cacau Show e Pingo Doce: Tickets ano anterior + % Tickets vs Ano Anterior */}
                            {(ehCacauShow || ehPingoDoce) && (
                              <>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                                  {formatNumero(tksAnt)}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    tksVsAnt === null
                                      ? 'text-slate-400'
                                      : tksVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {tksVsAnt !== null ? formatPercent(tksVsAnt, true) : '-'}
                                </td>
                              </>
                            )}

                            {/* Under Down (L03): Tickets ano anterior + comparativo */}
                            {ehUnderDown && (
                              <>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                                  {formatNumero(tksAnt)}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    tksVsAnt === null
                                      ? 'text-slate-400'
                                      : tksVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {tksVsAnt !== null ? formatPercent(tksVsAnt, true) : '-'}
                                </td>
                              </>
                            )}

                            {/* Havaianas (L04, L09, L10): Tickets ano anterior + comparativo */}
                            {ehHavaianas && (
                              <>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                                  {formatNumero(tksAnt)}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    tksVsAnt === null
                                      ? 'text-slate-400'
                                      : tksVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {tksVsAnt !== null ? formatPercent(tksVsAnt, true) : '-'}
                                </td>
                              </>
                            )}

                            {/* TM */}
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-700 font-medium">
                              {formatBRL(tmAtual)}
                            </td>

                            {/* TM vs Ant */}
                            <td
                              className={`p-2.5 text-center border-r border-slate-200 ${
                                tmVsAnt === null
                                  ? 'text-slate-400'
                                  : tmVsAnt >= 0
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-rose-600 font-medium'
                              }`}
                            >
                              {tmVsAnt !== null ? formatPercent(tmVsAnt, true) : '-'}
                            </td>

                            {/* Under Down Extras */}
                            {ehUnderDown && (
                              <>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                                  {formatBRL(at?.realizado_desconto_valor)}
                                </td>
                                <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium">
                                  {at?.realizado_desconto_percentual
                                    ? `${at.realizado_desconto_percentual}%`
                                    : '-'}
                                </td>
                              </>
                            )}

                            {/* Havaianas Extras */}
                            {ehHavaianas && (
                              <>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                                  {formatNumero(at?.realizado_volume)}
                                </td>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                                  {formatNumero(volAnt)}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    volVsAnt === null
                                      ? 'text-slate-400'
                                      : volVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {volVsAnt !== null ? formatPercent(volVsAnt, true) : '-'}
                                </td>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-700 font-medium">
                                  {formatBRL(pmAtual)}
                                </td>
                                <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                                  {formatBRL(pmAnt)}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    pmVsAnt === null
                                      ? 'text-slate-400'
                                      : pmVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {pmVsAnt !== null ? formatPercent(pmVsAnt, true) : '-'}
                                </td>
                                <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium">
                                  {paAtual ? paAtual.toFixed(2) : '-'}
                                </td>
                                <td className="p-2.5 text-center border-r border-slate-200 text-slate-500 font-medium">
                                  {paAnt ? paAnt.toFixed(2) : '-'}
                                </td>
                                <td
                                  className={`p-2.5 text-center border-r border-slate-200 ${
                                    paVsAnt === null
                                      ? 'text-slate-400'
                                      : paVsAnt >= 0
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-rose-600 font-medium'
                                  }`}
                                >
                                  {paVsAnt !== null ? formatPercent(paVsAnt, true) : '-'}
                                </td>
                              </>
                            )}

                            {/* Ações */}
                            <td className="p-2 text-center">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={!podeEditarMetasSomenteEscrita}
                                onClick={() => {
                                  setMesParaEditar(mes.num)
                                  setModalEditarMensalOpen(true)
                                }}
                                className="h-7 text-xs px-2 text-slate-600 hover:text-slate-900"
                                title="Editar metas ou realizado deste mês"
                              >
                                <Edit2 className="w-3.5 h-3.5 mr-1" />
                                Editar
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: DISTRIBUIÇÃO DIÁRIA DE METAS */}
          {abaAtiva === 'distribuicao_diaria' && (
            <div className="space-y-4">
              {/* Barra de controle de mês e geração */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-600 font-medium">Mês de Referência:</span>
                  <div className="w-40">
                    <Select
                      value={String(mesDistribuicao)}
                      onValueChange={(v) => setMesDistribuicao(parseInt(v, 10))}
                    >
                      <SelectTrigger className="text-xs h-8 bg-white font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MESES.filter(
                          (m) =>
                            !restritoMesCorrenteEAnterior ||
                            m.num === mesAtualMetas ||
                            m.num === mesAnteriorMetas,
                        ).map((m) => {
                          const anoDoItem = restritoMesCorrenteEAnterior
                            ? m.num === mesAtualMetas
                              ? anoAtualMetas
                              : anoMesAnteriorMetas
                            : anoSelecionado
                          return (
                            <SelectItem key={m.num} value={String(m.num)} className="text-xs">
                              {m.nome} / {anoDoItem}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={carregarDistribuicao}
                    disabled={loadingDistribuicao}
                    className="text-xs h-8 gap-1"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingDistribuicao ? 'animate-spin' : ''}`}
                    />
                    Atualizar
                  </Button>

                  {podeEditarMetasSomenteEscrita && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setModalCampanhasOpen(true)}
                        className="text-xs h-8 gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
                        title="Cadastrar domingos e feriados em que esta loja abrirá para campanhas"
                      >
                        <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
                        Aberturas de Campanha
                      </Button>

                      <Button
                        size="sm"
                        onClick={() => setModalDistribuicaoHistoricaOpen(true)}
                        disabled={
                          !metaMensalCompetenciaAtual ||
                          (!metaMensalCompetenciaAtual.meta_1 &&
                            !metaMensalCompetenciaAtual.meta_mec &&
                            !metaMensalCompetenciaAtual.meta_2)
                        }
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 gap-1.5 font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        title={
                          !metaMensalCompetenciaAtual ||
                          (!metaMensalCompetenciaAtual.meta_1 &&
                            !metaMensalCompetenciaAtual.meta_mec &&
                            !metaMensalCompetenciaAtual.meta_2)
                            ? 'Defina a meta mensal desta competência na grade histórica antes de gerar a distribuição diária'
                            : 'Gera a distribuição diária proporcional ao histórico do mesmo mês e dia da semana do ano anterior'
                        }
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        Gerar distribuição diária
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleReprocessarRealizadoCompetencia}
                        disabled={reprocessandoRealizado || distribuicaoDiaria.length === 0}
                        className="text-xs h-8 gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                        title="Recalcula o realizado mensal somando os valores de faturamento e tickets de cada dia da distribuição diária"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-emerald-600 ${
                            reprocessandoRealizado ? 'animate-spin' : ''
                          }`}
                        />
                        {reprocessandoRealizado
                          ? 'Reprocessando...'
                          : 'Reprocessar realizado da competência'}
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRecalcularDistribuicao}
                        disabled={restritoMesCorrenteEAnterior || recalculandoDistribuicao}
                        className="text-xs h-8 gap-1.5 border-indigo-300 text-indigo-800 hover:bg-indigo-50"
                        title="Regenera a divisão diária pelo gerador (respeitando exceções de operação e dias fechados), preservando realizado manual e metas mensais. Registros existentes são atualizados, não duplicados."
                      >
                        <CalendarDays
                          className={`w-3.5 h-3.5 text-indigo-600 ${
                            recalculandoDistribuicao ? 'animate-spin' : ''
                          }`}
                        />
                        {recalculandoDistribuicao ? 'Recalculando...' : 'Recalcular distribuição'}
                      </Button>
                    </div>
                  )}
                  {/* FIM_BLOCO_ESCRITA_DISTRIBUICAO */}
                </div>
              </div>

              {/* Grade Diária */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div
                  className="p-3 border-b flex items-center justify-between transition-colors"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
                    borderColor: 'var(--cor-cabecalho-faixa-borda, #f1f5f9)',
                  }}
                >
                  <div className="text-xs text-slate-800 font-medium">
                    Acompanhamento Diário: <strong>{lojaAtiva?.codigo}</strong> —{' '}
                    {MESES.find((m) => m.num === mesDistribuicao)?.nome} / {anoDistribuicao}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Distribuição ponderada pelos dias da semana com base no histórico de vendas da
                    loja
                  </div>
                </div>

                {loadingDistribuicao ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Carregando distribuição diária...
                  </div>
                ) : distribuicaoDiaria.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <Info className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-600">
                      Nenhuma distribuição diária gerada para este mês ainda.
                    </p>
                    {podeEditarMetasSomenteEscrita && (
                      <Button
                        size="sm"
                        onClick={() => setModalDistribuicaoHistoricaOpen(true)}
                        disabled={
                          !metaMensalCompetenciaAtual ||
                          (!metaMensalCompetenciaAtual.meta_1 &&
                            !metaMensalCompetenciaAtual.meta_mec &&
                            !metaMensalCompetenciaAtual.meta_2)
                        }
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                        title={
                          !metaMensalCompetenciaAtual ||
                          (!metaMensalCompetenciaAtual.meta_1 &&
                            !metaMensalCompetenciaAtual.meta_mec &&
                            !metaMensalCompetenciaAtual.meta_2)
                            ? 'Defina a meta mensal desta competência na grade histórica antes de gerar a distribuição diária'
                            : 'Gera a distribuição diária proporcional ao histórico do mesmo mês e dia da semana do ano anterior'
                        }
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        Gerar distribuição diária
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="p-2 border-r border-slate-200 w-24">Data</th>
                          <th className="p-2 border-r border-slate-200 w-24">Dia Semana</th>
                          <th className="p-2 text-center border-r border-slate-200 w-16">Peso %</th>

                          {/* Colunas de Meta conforme perfil da loja */}
                          {ehCacauShow && (
                            <>
                              <th className="p-2 text-right border-r border-slate-200 text-amber-950 font-bold">
                                Meta MEC
                              </th>
                              <th className="p-2 text-right border-r border-slate-200 text-amber-950 font-bold">
                                Meta Cacau
                              </th>
                            </>
                          )}

                          {ehPingoDoce && (
                            <>
                              <th className="p-2 text-right border-r border-slate-200 font-bold">
                                Meta 1
                              </th>
                              <th className="p-2 text-right border-r border-slate-200 font-bold">
                                Meta 2
                              </th>
                            </>
                          )}

                          {(ehUnderDown || ehHavaianas) && (
                            <>
                              <th className="p-2 text-right border-r border-slate-200 text-blue-900 font-bold">
                                PE
                              </th>
                              <th className="p-2 text-right border-r border-slate-200 text-emerald-900 font-bold">
                                Meta 1
                              </th>
                              <th className="p-2 text-right border-r border-slate-200 font-bold">
                                Meta 2
                              </th>
                              <th className="p-2 text-right border-r border-slate-200 font-bold">
                                Meta 3
                              </th>
                            </>
                          )}

                          <th className="p-2 text-right border-r border-slate-200 font-bold">
                            Realizado Fat.
                          </th>
                          <th className="p-2 text-center border-r border-slate-200">% Ating.</th>

                          <th className="p-2 text-right border-r border-slate-200">Meta TM</th>
                          <th className="p-2 text-right border-r border-slate-200">TM Real.</th>
                          <th className="p-2 text-right border-r border-slate-200">Meta Tickets</th>
                          <th className="p-2 text-right border-r border-slate-200">
                            Tickets Real.
                          </th>

                          <th className="p-2 w-28">Observações</th>
                          <th className="p-2 text-center w-16">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {distribuicaoDiaria.map((item) => {
                          const dataFormatada = item.data
                            ? item.data.substring(0, 10).split('-').reverse().join('/')
                            : `Dia ${item.dia_mes}`

                          // Mapeamento por perfil na distribuição diária
                          const metaDiaMec = ehCacauShow
                            ? item.meta_mec_dia || item.meta_1_dia || item.meta_faturamento_dia || 0
                            : item.meta_mec_dia || 0
                          const metaDiaCacau = ehCacauShow
                            ? item.meta_cacau_dia || item.meta_2_dia || 0
                            : item.meta_cacau_dia || 0
                          const metaDiaPe =
                            item.meta_pe_dia ||
                            (ehUnderDown || ehHavaianas ? item.meta_mec_dia || 0 : 0)
                          const metaDia1 =
                            item.meta_1_dia ||
                            (ehPingoDoce || ehUnderDown || ehHavaianas
                              ? item.meta_faturamento_dia || 0
                              : item.meta_1_dia || 0)
                          const metaDia2 = item.meta_2_dia || 0
                          const metaDia3 = item.meta_3_dia || 0

                          const realDia = item.realizado_faturamento_dia || 0

                          // Meta de referência para cálculo do atingimento do dia
                          let metaRefDia = item.meta_faturamento_dia || 0
                          if (ehCacauShow) {
                            metaRefDia = metaDiaMec > 0 ? metaDiaMec : metaDiaCacau
                          } else if (ehPingoDoce) {
                            metaRefDia = metaDia1 > 0 ? metaDia1 : metaDia2
                          } else {
                            metaRefDia =
                              metaDia1 > 0 ? metaDia1 : metaDiaPe > 0 ? metaDiaPe : metaDia2
                          }

                          const ating =
                            metaRefDia > 0 && realDia > 0 ? (realDia / metaRefDia) * 100 : 0
                          const bateuDia = realDia > 0 && metaRefDia > 0 && realDia >= metaRefDia
                          const ehFimDeSemana =
                            item.dia_semana === 'Sábado' || item.dia_semana === 'Domingo'

                          // REGRA: Iluminar SOMENTE a célula da MAIOR meta atingida
                          let bateuMec = false
                          let bateuCacau = false
                          let bateuPe = false
                          let bateuM1 = false
                          let bateuM2 = false
                          let bateuM3 = false

                          if (realDia > 0) {
                            if (ehCacauShow) {
                              if (metaDiaCacau > 0 && realDia >= metaDiaCacau) {
                                bateuCacau = true
                              } else if (metaDiaMec > 0 && realDia >= metaDiaMec) {
                                bateuMec = true
                              }
                            } else if (ehPingoDoce) {
                              if (metaDia2 > 0 && realDia >= metaDia2) {
                                bateuM2 = true
                              } else if (metaDia1 > 0 && realDia >= metaDia1) {
                                bateuM1 = true
                              }
                            } else {
                              if (metaDia3 > 0 && realDia >= metaDia3) {
                                bateuM3 = true
                              } else if (metaDia2 > 0 && realDia >= metaDia2) {
                                bateuM2 = true
                              } else if (metaDia1 > 0 && realDia >= metaDia1) {
                                bateuM1 = true
                              } else if (metaDiaPe > 0 && realDia >= metaDiaPe) {
                                bateuPe = true
                              }
                            }
                          }

                          return (
                            <tr
                              key={item.id}
                              className={`hover:bg-slate-50/70 transition-colors ${
                                ehFimDeSemana ? 'bg-slate-50/40' : ''
                              }`}
                            >
                              <td className="p-2 font-medium text-slate-800 border-r border-slate-200">
                                {dataFormatada}
                              </td>
                              <td
                                className={`p-2 border-r border-slate-200 ${
                                  ehFimDeSemana ? 'font-semibold text-indigo-900' : 'text-slate-600'
                                }`}
                              >
                                {item.dia_semana}
                              </td>
                              <td className="p-2 text-center border-r border-slate-200 text-slate-500 font-mono">
                                {item.peso_dia ? `${item.peso_dia}%` : '-'}
                              </td>

                              {/* Cacau Show: Meta MEC + Meta Cacau */}
                              {ehCacauShow && (
                                <>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuMec
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDiaMec)}
                                  </td>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuCacau
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDiaCacau)}
                                  </td>
                                </>
                              )}

                              {/* Pingo Doce: Meta 1 + Meta 2 */}
                              {ehPingoDoce && (
                                <>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuM1
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDia1)}
                                  </td>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuM2
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDia2)}
                                  </td>
                                </>
                              )}

                              {/* Under Down e Havaianas: PE + Meta 1 + Meta 2 + Meta 3 */}
                              {(ehUnderDown || ehHavaianas) && (
                                <>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuPe
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-blue-900'
                                    }`}
                                  >
                                    {formatBRL(metaDiaPe)}
                                  </td>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuM1
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-emerald-900'
                                    }`}
                                  >
                                    {formatBRL(metaDia1)}
                                  </td>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuM2
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDia2)}
                                  </td>
                                  <td
                                    className={`p-2 text-right border-r border-slate-200 font-medium ${
                                      bateuM3
                                        ? 'bg-emerald-100/70 text-emerald-950 font-bold'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatBRL(metaDia3)}
                                  </td>
                                </>
                              )}

                              {/* Realizado Faturamento */}
                              <td
                                className={`p-2 text-right border-r border-slate-200 font-bold ${
                                  bateuDia
                                    ? 'text-emerald-800 bg-emerald-50'
                                    : realDia > 0
                                      ? 'text-slate-900'
                                      : 'text-slate-400'
                                }`}
                              >
                                <div>{formatBRL(realDia)}</div>
                                {realDia > 0 && (
                                  <div
                                    className={`text-[10px] font-normal ${
                                      item.origem_realizado === 'auditado' || item.auditado
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {item.origem_realizado === 'auditado' || item.auditado
                                      ? 'auditado'
                                      : 'bruto — pendente de auditoria'}
                                  </div>
                                )}
                              </td>

                              {/* % Atingimento */}
                              <td
                                className={`p-2 text-center border-r border-slate-200 font-semibold ${
                                  bateuDia
                                    ? 'text-emerald-700'
                                    : ating > 0
                                      ? 'text-slate-700'
                                      : 'text-slate-400'
                                }`}
                              >
                                {formatPercent(ating)}
                              </td>

                              <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                                {item.meta_tm_dia && item.meta_tm_dia > 0 ? (
                                  formatBRL(item.meta_tm_dia)
                                ) : (
                                  <span className="text-[11px] text-slate-400 font-normal">
                                    {(item as any).textoApoioTmTickets || 'sem histórico 2025'}
                                  </span>
                                )}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                                {formatBRL(item.realizado_tm_dia)}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                                {item.meta_tickets_dia && item.meta_tickets_dia > 0 ? (
                                  formatNumero(item.meta_tickets_dia)
                                ) : (
                                  <span className="text-[11px] text-slate-400 font-normal">
                                    {(item as any).textoApoioTmTickets || 'sem histórico 2025'}
                                  </span>
                                )}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                                {formatNumero(item.realizado_tickets_dia)}
                              </td>

                              <td className="p-2 text-slate-500 truncate max-w-[120px]">
                                {item.observacao || '-'}
                              </td>
                              <td className="p-2 text-center">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={!podeEditarMetasSomenteEscrita}
                                  onClick={() => {
                                    setDiaParaEditar(item)
                                    setModalEditarDiaOpen(true)
                                  }}
                                  className="h-6 text-[11px] px-2 text-slate-600 hover:text-slate-900"
                                >
                                  Editar
                                </Button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                      {/* Rodapé Somatório da Distribuição Diária: TOTAL DO MÊS */}
                      {(() => {
                        let somaRealizado = 0
                        let somaMetaMec = 0
                        let somaMetaCacau = 0
                        let somaMetaPe = 0
                        let somaMeta1 = 0
                        let somaMeta2 = 0
                        let somaMeta3 = 0
                        let somaMetaTm = 0
                        let somaRealizadoTm = 0
                        let somaMetaTickets = 0
                        let somaRealizadoTickets = 0
                        let qtdDiasComTmReal = 0
                        let qtdDiasComMetaTm = 0

                        for (const d of distribuicaoDiaria) {
                          const real = d.realizado_faturamento_dia || 0
                          somaRealizado += real

                          if (ehCacauShow) {
                            somaMetaMec +=
                              d.meta_mec_dia || d.meta_1_dia || d.meta_faturamento_dia || 0
                            somaMetaCacau += d.meta_cacau_dia || d.meta_2_dia || 0
                          } else if (ehPingoDoce) {
                            somaMeta1 += d.meta_1_dia || d.meta_faturamento_dia || 0
                            somaMeta2 += d.meta_2_dia || 0
                          } else {
                            // Under Down / Havaianas
                            somaMetaPe += d.meta_pe_dia || d.meta_mec_dia || 0
                            somaMeta1 += d.meta_1_dia || d.meta_faturamento_dia || 0
                            somaMeta2 += d.meta_2_dia || 0
                            somaMeta3 += d.meta_3_dia || 0
                          }

                          if (d.meta_tm_dia && d.meta_tm_dia > 0) {
                            somaMetaTm += d.meta_tm_dia
                            qtdDiasComMetaTm++
                          }
                          if (d.realizado_tm_dia && d.realizado_tm_dia > 0) {
                            somaRealizadoTm += d.realizado_tm_dia
                            qtdDiasComTmReal++
                          }
                          somaMetaTickets += d.meta_tickets_dia || 0
                          somaRealizadoTickets += d.realizado_tickets_dia || 0
                        }

                        // Meta de referência para cálculo do atingimento acumulado do mês
                        let metaRefMes = 0
                        if (ehCacauShow) {
                          metaRefMes = somaMetaMec > 0 ? somaMetaMec : somaMetaCacau
                        } else if (ehPingoDoce) {
                          metaRefMes = somaMeta1 > 0 ? somaMeta1 : somaMeta2
                        } else {
                          metaRefMes =
                            somaMeta1 > 0 ? somaMeta1 : somaMetaPe > 0 ? somaMetaPe : somaMeta2
                        }

                        const atingimentoMes =
                          metaRefMes > 0 && somaRealizado > 0
                            ? (somaRealizado / metaRefMes) * 100
                            : 0
                        const bateuMes = metaRefMes > 0 && somaRealizado >= metaRefMes

                        return (
                          <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800">
                            <tr>
                              <td
                                className="p-2 border-r border-slate-200 text-slate-900 font-bold"
                                colSpan={2}
                              >
                                TOTAL DO MÊS
                              </td>
                              <td className="p-2 text-center border-r border-slate-200 text-slate-500 font-mono">
                                -
                              </td>

                              {/* Cacau Show: Meta MEC + Meta Cacau */}
                              {ehCacauShow && (
                                <>
                                  <td className="p-2 text-right border-r border-slate-200 text-amber-950 font-bold">
                                    {formatBRL(somaMetaMec)}
                                  </td>
                                  <td className="p-2 text-right border-r border-slate-200 text-amber-950 font-bold">
                                    {formatBRL(somaMetaCacau)}
                                  </td>
                                </>
                              )}

                              {/* Pingo Doce: Meta 1 + Meta 2 */}
                              {ehPingoDoce && (
                                <>
                                  <td className="p-2 text-right border-r border-slate-200 font-bold">
                                    {formatBRL(somaMeta1)}
                                  </td>
                                  <td className="p-2 text-right border-r border-slate-200 font-bold">
                                    {formatBRL(somaMeta2)}
                                  </td>
                                </>
                              )}

                              {/* Under Down e Havaianas: PE + Meta 1 + Meta 2 + Meta 3 */}
                              {(ehUnderDown || ehHavaianas) && (
                                <>
                                  <td className="p-2 text-right border-r border-slate-200 text-blue-900 font-bold">
                                    {formatBRL(somaMetaPe)}
                                  </td>
                                  <td className="p-2 text-right border-r border-slate-200 text-emerald-900 font-bold">
                                    {formatBRL(somaMeta1)}
                                  </td>
                                  <td className="p-2 text-right border-r border-slate-200 font-bold">
                                    {formatBRL(somaMeta2)}
                                  </td>
                                  <td className="p-2 text-right border-r border-slate-200 font-bold">
                                    {formatBRL(somaMeta3)}
                                  </td>
                                </>
                              )}

                              {/* Realizado Faturamento Total */}
                              <td
                                className={`p-2 text-right border-r border-slate-200 font-bold ${
                                  bateuMes
                                    ? 'text-emerald-800 bg-emerald-50'
                                    : somaRealizado > 0
                                      ? 'text-slate-900'
                                      : 'text-slate-400'
                                }`}
                              >
                                {formatBRL(somaRealizado)}
                              </td>

                              {/* % Atingimento Acumulado do Mês */}
                              <td
                                className={`p-2 text-center border-r border-slate-200 font-bold ${
                                  bateuMes
                                    ? 'text-emerald-700'
                                    : atingimentoMes > 0
                                      ? 'text-slate-700'
                                      : 'text-slate-400'
                                }`}
                              >
                                {formatPercent(atingimentoMes)}
                              </td>

                              {/* TM e Tickets */}
                              <td className="p-2 text-right border-r border-slate-200 text-slate-600 font-normal">
                                {qtdDiasComMetaTm > 0
                                  ? formatBRL(somaMetaTm / qtdDiasComMetaTm)
                                  : '-'}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-700 font-normal">
                                {somaRealizadoTickets > 0 && somaRealizado > 0
                                  ? formatBRL(somaRealizado / somaRealizadoTickets)
                                  : qtdDiasComTmReal > 0
                                    ? formatBRL(somaRealizadoTm / qtdDiasComTmReal)
                                    : '-'}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-600 font-normal">
                                {formatNumero(somaMetaTickets)}
                              </td>
                              <td className="p-2 text-right border-r border-slate-200 text-slate-700 font-normal">
                                {formatNumero(somaRealizadoTickets)}
                              </td>

                              <td className="p-2 text-slate-500 font-normal">-</td>
                              <td className="p-2 text-center text-slate-400 font-normal">-</td>
                            </tr>
                          </tfoot>
                        )
                      })()}
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 3: ACOMPANHAMENTO DE ENVIOS MENSAIS */}
          {abaAtiva === 'acompanhamento_envios' && (
            <PainelAcompanhamentoEnviosMetas
              competencia={`${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`}
              lojas={lojas}
              podeDisparar={podeEditarMetasSomenteEscrita}
            />
          )}
        </>
      )}

      {/* MODAL 1: IMPORTAÇÃO DE PLANILHA */}
      {lojaAtiva && !modoTodasLojas && (
        <ModalImportacaoMetas
          open={modalImportacaoOpen}
          onOpenChange={setModalImportacaoOpen}
          lojaAtual={lojaAtiva}
          lojasDisponiveis={lojas}
          modelos={modelos}
          anoPadrao={anoSelecionado}
          onSucesso={carregarDadosLoja}
        />
      )}

      {/* MODAL 2: GERAR DISTRIBUIÇÃO DIÁRIA POR PESO HISTÓRICO DO ANO ANTERIOR */}
      {lojaAtiva && (
        <ModalDistribuicaoHistorica
          open={modalDistribuicaoHistoricaOpen}
          onOpenChange={setModalDistribuicaoHistoricaOpen}
          loja={lojaAtiva}
          modelo={modeloAtivo}
          competencia={`${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`}
          metaMensal={mapaMetasAtual.get(mesDistribuicao) || null}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 2B: DISTRIBUIÇÃO DIÁRIA MANUAL/PERSONALIZADA */}
      {lojaAtiva && (
        <ModalDistribuicaoDiaria
          open={modalDistribuicaoOpen}
          onOpenChange={setModalDistribuicaoOpen}
          loja={lojaAtiva}
          modelo={modeloAtivo}
          competencia={`${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`}
          metaMensal={mapaMetasAtual.get(mesDistribuicao) || null}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 3: EDIÇÃO MENSAL */}
      {lojaAtiva && (
        <ModalEditarMetaMensal
          open={modalEditarMensalOpen}
          onOpenChange={setModalEditarMensalOpen}
          loja={lojaAtiva}
          modelo={modeloAtivo}
          ano={anoSelecionado}
          mes={mesParaEditar}
          metaExistente={mapaMetasAtual.get(mesParaEditar) || null}
          onSucesso={carregarDadosLoja}
        />
      )}

      {/* MODAL 4: CONFIGURAÇÃO DE MODELO DA LOJA */}
      {lojaAtiva && (
        <ModalConfigurarModeloLoja
          open={modalConfigModeloOpen}
          onOpenChange={setModalConfigModeloOpen}
          loja={lojaAtiva}
          configExistente={lojaConfig}
          modelos={modelos}
          onSucesso={carregarDadosLoja}
          competencia={`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`}
          podeAplicarTodas={podeAplicarPesosTodasLojas}
          todasAsLojas={lojas}
        />
      )}

      {/* MODAL 5: EDIÇÃO DE DIA NA DISTRIBUIÇÃO */}
      {lojaAtiva && (
        <ModalEditarDiaDistribuicao
          open={modalEditarDiaOpen}
          onOpenChange={setModalEditarDiaOpen}
          loja={lojaAtiva}
          modelo={modeloAtivo}
          diaItem={diaParaEditar}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 6: ABERTURAS DE CAMPANHA */}
      {lojaAtiva && (
        <ModalCampanhasLoja
          open={modalCampanhasOpen}
          onOpenChange={setModalCampanhasOpen}
          loja={lojaAtiva}
          ano={anoSelecionado}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 7: IMPORTAR PLANILHAS DE FECHAMENTO (HISTÓRICO RETROATIVO) */}
      <ModalImportarFechamentosRetroativos
        open={modalImportarFechamentosOpen}
        onOpenChange={setModalImportarFechamentosOpen}
        lojasDisponiveis={lojas}
        onSucesso={() => {
          carregarDadosLoja()
          if (abaAtiva === 'distribuicao_diaria') {
            carregarDistribuicao()
          }
        }}
      />

      {/* DIALOG: CONVERSAS DE WHATSAPP BLOQUEADAS PELO NAVEGADOR (POP-UP BLOCKER) */}
      <Dialog open={modalWhatsappBloqueadoOpen} onOpenChange={setModalWhatsappBloqueadoOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <MessageCircle className="w-5 h-5 text-emerald-600" />
              Abrir Conversas de WhatsApp
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              O navegador bloqueou a abertura automática de pop-ups adicionais. Clique em cada botão
              abaixo para abrir a respectiva conversa com a mensagem completa já preenchida.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 py-2">
            {conversasBloqueadasWhatsapp.map((item, idx) => {
              const label = item.numero.waPhone
                ? `Abrir conversa ${item.numero.rawDigits}`
                : `Abrir conversa (${item.numero.rawDigits})`
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 border rounded-md bg-slate-50 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-slate-800">
                      {item.numero.rawDigits}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {item.numero.waPhone ? `+${item.numero.waPhone}` : 'Sem número'}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                    onClick={() => {
                      window.open(item.url, '_blank')
                    }}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {label}
                  </Button>
                </div>
              )
            })}
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModalWhatsappBloqueadoOpen(false)
                setConversasBloqueadasWhatsapp([])
              }}
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Metas
