import React, { useState, useEffect, useMemo } from 'react'
import {
  Store,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  PackageCheck,
  Percent,
  FileSpreadsheet,
  Layers,
  Calculator,
  History,
  Clock,
  User,
  Scale,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { formatarDataBR } from '@/lib/formatters'
import {
  Cargo,
  Loja,
  Sindicato,
  BeneficioTipo,
  PoliticaLojaPerfil,
  PoliticaBeneficioPadrao,
  PerfilPoliticaChave,
  MetaSequencialConfig,
  TipoValorBonus,
} from '@/types'
import { listCargos } from '@/services/rh'
import {
  PERFIS_POLITICA,
  isLojaBonusPeFixo,
  isLojaSinhores,
  VALOR_BONUS_PE_FIXO,
  calcularAdicionalConfianca,
  listPoliticasLojaPerfil,
  createPoliticaLojaPerfil,
  updatePoliticaLojaPerfil,
  deletePoliticaLojaPerfil,
  listBeneficiosPadraoPorPolitica,
  createBeneficioPadrao,
  deleteBeneficioPadrao,
  listSindicatos,
  listBeneficiosTipos,
  listAuditoriaPolitica,
} from '@/services/politicaSalarial'

export function ParametrosLojaPerfilTab() {
  const { toast } = useToast()

  const [politicas, setPoliticas] = useState<PoliticaLojaPerfil[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [sindicatos, setSindicatos] = useState<Sindicato[]>([])
  const [beneficiosTipos, setBeneficiosTipos] = useState<BeneficioTipo[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [busca, setBusca] = useState('')
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('todas')

  // Modal Política Loja + Perfil
  const [modalPoliticaAberto, setModalPoliticaAberto] = useState(false)
  const [salvandoPolitica, setSalvandoPolitica] = useState(false)
  const [abaModalAtiva, setAbaModalAtiva] = useState<
    'fixa' | 'bonificacoes' | 'beneficios' | 'resumo'
  >('fixa')
  const [politicaEdicao, setPoliticaEdicao] = useState<Partial<PoliticaLojaPerfil> | null>(null)

  // Estado local para as 7 metas sequenciais
  const [metasEdicao, setMetasEdicao] = useState<MetaSequencialConfig[]>([
    { numero: 1, nome: '', tipo: 'valor_fixo', valor: '' as any, regra: '' },
    { numero: 2, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
    { numero: 3, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
    { numero: 4, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
    { numero: 5, nome: '', tipo: 'valor_fixo', valor: '' as any, regra: '' },
    { numero: 6, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
    { numero: 7, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
  ])

  // Modal Benefícios da Política (Catálogo Completo)
  const [modalBeneficiosAberto, setModalBeneficiosAberto] = useState(false)
  const [politicaSelecionada, setPoliticaSelecionada] = useState<PoliticaLojaPerfil | null>(null)
  const [beneficiosDaPolitica, setBeneficiosDaPolitica] = useState<PoliticaBeneficioPadrao[]>([])
  const [loadingBeneficios, setLoadingBeneficios] = useState(false)
  // Estado local para edição em lote de todos os benefícios do catálogo
  const [beneficiosCatalogoForm, setBeneficiosCatalogoForm] = useState<
    Record<
      string,
      {
        selecionado: boolean
        recordId?: string
        tipo_valor: 'moeda' | 'percentual'
        valor_padrao: number
        percentual_padrao: number
        regra_customizada: string
      }
    >
  >({})
  const [salvandoBeneficiosCatalogo, setSalvandoBeneficiosCatalogo] = useState(false)

  // Histórico de auditoria / Última alteração detalhada
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState(false)
  const [politicaAuditoria, setPoliticaAuditoria] = useState<PoliticaLojaPerfil | null>(null)
  const [historicoAuditoria, setHistoricoAuditoria] = useState<any[]>([])
  const [loadingAuditoria, setLoadingAuditoria] = useState(false)

  // Resumo descritivo da alteração ao salvar (auditabilidade)
  const [descricaoAlteracao, setDescricaoAlteracao] = useState('')

  // Confirmação Exclusão Política
  const [alertaExcluirAberto, setAlertaExcluirAberto] = useState(false)
  const [politicaExcluir, setPoliticaExcluir] = useState<PoliticaLojaPerfil | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const carregarDadosIniciais = async () => {
    try {
      setLoading(true)
      const [pols, ljList, sindList, benfList, crgsList] = await Promise.all([
        listPoliticasLojaPerfil(),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listSindicatos(true),
        listBeneficiosTipos(true),
        listCargos(false),
      ])
      setPoliticas(pols)
      setLojas(ljList)
      setSindicatos(sindList)
      setBeneficiosTipos(benfList)
      setCargos(crgsList)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar parâmetros de política',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDadosIniciais()
  }, [])

  // Recarregar apenas políticas
  const recarregarPoliticas = async () => {
    try {
      const pols = await listPoliticasLojaPerfil(
        lojaSelecionadaId !== 'todas' ? lojaSelecionadaId : undefined,
      )
      setPoliticas(pols)
    } catch (err: any) {
      console.warn('Erro ao atualizar políticas:', err)
    }
  }

  // Filtragem
  const politicasFiltradas = useMemo(() => {
    return politicas.filter((p) => {
      if (lojaSelecionadaId !== 'todas' && p.loja_id !== lojaSelecionadaId) {
        return false
      }
      if (!busca.trim()) return true
      const b = busca.toLowerCase()
      const lojaNome = p.expand?.loja_id
        ? `${p.expand.loja_id.codigo} ${p.expand.loja_id.nome}`.toLowerCase()
        : ''
      const sindNome = p.expand?.sindicato_id?.nome?.toLowerCase() || ''
      return p.perfil_nome.toLowerCase().includes(b) || lojaNome.includes(b) || sindNome.includes(b)
    })
  }, [politicas, lojaSelecionadaId, busca])

  // Helper para montar metas de um registro — sem pré-preenchimento (valores vazios) percorrendo 1 a 7
  const inicializarMetas = (p?: Partial<PoliticaLojaPerfil>): MetaSequencialConfig[] => {
    if (
      p?.metas_sequenciais &&
      Array.isArray(p.metas_sequenciais) &&
      p.metas_sequenciais.length > 0
    ) {
      const existentes = p.metas_sequenciais.map((m, idx) => ({
        numero: m.numero || idx + 1,
        nome: m.nome || '',
        tipo: m.tipo || 'percentual',
        valor: !m.valor || Number(m.valor) === 0 ? ('' as any) : m.valor,
        regra: m.regra || '',
      }))
      // Assegurar preenchimento até a meta 7
      if (existentes.length < 7) {
        for (let i = existentes.length + 1; i <= 7; i++) {
          const nomeVal = (p as any)?.[`meta_${i}_nome`] || ''
          const tipoVal =
            ((p as any)?.[`meta_${i}_tipo`] as TipoValorBonus) ||
            (i === 1 || i === 5 ? 'valor_fixo' : 'percentual')
          const rawValor = (p as any)?.[`meta_${i}_valor`]
          const valorVal = !rawValor || Number(rawValor) === 0 ? ('' as any) : rawValor
          const regraVal = (p as any)?.[`meta_${i}_regra`] || ''
          existentes.push({
            numero: i,
            nome: nomeVal,
            tipo: tipoVal,
            valor: valorVal,
            regra: regraVal,
          })
        }
      }
      return existentes
    }
    // Caso venha dos campos diretos meta_1 ... meta_7
    const metas: MetaSequencialConfig[] = []
    for (let i = 1; i <= 7; i++) {
      const nomeVal = (p as any)?.[`meta_${i}_nome`] || ''
      const tipoVal =
        ((p as any)?.[`meta_${i}_tipo`] as TipoValorBonus) ||
        (i === 1 || i === 5 ? 'valor_fixo' : 'percentual')
      const rawValor = (p as any)?.[`meta_${i}_valor`]
      const valorVal = !rawValor || Number(rawValor) === 0 ? ('' as any) : rawValor
      const regraVal = (p as any)?.[`meta_${i}_regra`] || ''
      metas.push({
        numero: i,
        nome: nomeVal,
        tipo: tipoVal,
        valor: valorVal,
        regra: regraVal,
      })
    }
    return metas
  }

  // Carregar mapa de benefícios do catálogo para edição
  const carregarBeneficiosCatalogoParaEdicao = async (
    politicaId?: string,
    lojaIdContexto?: string,
  ) => {
    try {
      const todosTipos =
        beneficiosTipos.length > 0 ? beneficiosTipos : await listBeneficiosTipos(true)
      if (beneficiosTipos.length === 0) setBeneficiosTipos(todosTipos)

      const bens = politicaId ? await listBeneficiosPadraoPorPolitica(politicaId) : []
      setBeneficiosDaPolitica(bens)

      // Verificar se a loja em questão pertence ao sindicato SINHORES (L6 / L11)
      const lojaObj = lojas.find((l) => l.id === lojaIdContexto)
      const ehSinhores = isLojaSinhores(lojaObj?.codigo, lojaObj?.nome)

      const mapaForm: Record<
        string,
        {
          selecionado: boolean
          recordId?: string
          tipo_valor: 'moeda' | 'percentual'
          valor_padrao: number
          percentual_padrao: number
          regra_customizada: string
        }
      > = {}

      todosTipos.forEach((bt) => {
        const existente = bens.find((b) => b.beneficio_tipo_id === bt.id)
        const ehCestaBasica = bt.codigo === 'CESTA_BASICA'
        const ehVrDiario = bt.codigo === 'VR_DIARIO'
        const obrigatorioSinhores = ehSinhores && (ehCestaBasica || ehVrDiario)

        if (existente) {
          const ehPercentual =
            existente.tipo_valor === 'percentual' ||
            (!existente.valor_padrao && Boolean(existente.percentual_padrao))
          mapaForm[bt.id] = {
            selecionado: true,
            recordId: existente.id,
            tipo_valor: ehPercentual ? 'percentual' : 'moeda',
            valor_padrao: Number(existente.valor_padrao) || 0,
            percentual_padrao: Number(existente.percentual_padrao) || 0,
            regra_customizada:
              existente.regra_customizada ||
              (obrigatorioSinhores && ehVrDiario
                ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
                : ''),
          }
        } else if (obrigatorioSinhores) {
          // Se for SINHORES (L6/L11) e ainda não constava, garante como selecionado
          mapaForm[bt.id] = {
            selecionado: true,
            tipo_valor: 'moeda',
            valor_padrao: ehCestaBasica ? 371.8 : 23.5,
            percentual_padrao: 0,
            regra_customizada: ehVrDiario
              ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
              : 'Obrigatório por convenção coletiva — sindicato SINHORES',
          }
        } else {
          const ehPercPadrao = bt.tipo_calculo === 'percentual_faturamento'
          mapaForm[bt.id] = {
            selecionado: false,
            tipo_valor: ehPercPadrao ? 'percentual' : 'moeda',
            valor_padrao: 0,
            percentual_padrao: 0,
            regra_customizada: '',
          }
        }
      })

      setBeneficiosCatalogoForm(mapaForm)
    } catch (err: any) {
      console.warn('Erro ao preparar formulário de benefícios:', err)
    }
  }

  // Abrir criação de Política
  const handleAbrirNovaPolitica = () => {
    const lojaInicial = lojas.find((l) => l.id === lojaSelecionadaId) || lojas[0]
    const cargoCorrespondente = cargos.find((c) => c.perfil_politica_chave === 'funcionario')
    const nomePerfilInicial = cargoCorrespondente?.nome || 'Funcionário'

    // Sem pré-preenchimento nos campos de bonificações: valores iniciam vazios ('')
    const metas: MetaSequencialConfig[] = [
      { numero: 1, nome: '', tipo: 'valor_fixo', valor: '' as any, regra: '' },
      { numero: 2, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
      { numero: 3, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
      { numero: 4, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
      { numero: 5, nome: '', tipo: 'valor_fixo', valor: '' as any, regra: '' },
      { numero: 6, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
      { numero: 7, nome: '', tipo: 'percentual', valor: '' as any, regra: '' },
    ]

    setMetasEdicao(metas)
    setDescricaoAlteracao('Criação da política salarial')
    const lojaIdInit = lojaInicial?.id || ''
    setPoliticaEdicao({
      loja_id: lojaIdInit,
      perfil_chave: 'funcionario',
      perfil_nome: nomePerfilInicial,
      sindicato_id: sindicatos[0]?.id || '',
      piso_6h: 0,
      piso_8h: 0,
      percentual_cargo_confianca: 0,
      vt_ativo: false,
      vt_desconto_percentual: 6,
      vt_regra: 'Dias trabalhados (desconto legal 6%)',
      referencia_inss: 'Tabela Progressiva INSS',
      referencia_fgts: '8% sobre remuneração bruta',
      referencia_dsr: 'DSR sobre variáveis e domingos conforme escala',
      referencia_salario_familia: 'Conforme faixa legal de dependentes',
      bonus_pe_tipo: 'percentual',
      bonus_pe_fixo: 0,
      bonus_pe_regra: '',
      vigencia_inicio: new Date().toISOString().slice(0, 10),
      ativo: true,
    })
    carregarBeneficiosCatalogoParaEdicao(undefined, lojaIdInit)
    setAbaModalAtiva('fixa')
    setModalPoliticaAberto(true)
  }

  // Abrir histórico de auditoria
  const handleAbrirHistoricoAuditoria = async (item: PoliticaLojaPerfil) => {
    setPoliticaAuditoria(item)
    setModalAuditoriaAberto(true)
    setLoadingAuditoria(true)
    try {
      const hist = await listAuditoriaPolitica(item.id)
      setHistoricoAuditoria(hist)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar histórico de auditoria',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoadingAuditoria(false)
    }
  }

  // Abrir edição de Política
  const handleAbrirEditarPolitica = (item: PoliticaLojaPerfil) => {
    const cargoCorrespondente = cargos.find((c) => c.perfil_politica_chave === item.perfil_chave)
    setPoliticaEdicao({
      ...item,
      perfil_nome: cargoCorrespondente?.nome || item.perfil_nome,
    })
    setMetasEdicao(inicializarMetas(item))
    setDescricaoAlteracao('')
    carregarBeneficiosCatalogoParaEdicao(item.id, item.loja_id)
    setAbaModalAtiva('fixa')
    setModalPoliticaAberto(true)
  }

  // Atualizar uma das 7 metas no modal
  const handleAtualizarMeta = (index: number, campo: keyof MetaSequencialConfig, valor: any) => {
    setMetasEdicao((prev) => {
      const clone = [...prev]
      clone[index] = { ...clone[index], [campo]: valor }
      return clone
    })
  }

  // Salvar Política (incluindo sincronização dos benefícios padrão da política)
  const handleSalvarPolitica = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!politicaEdicao || !politicaEdicao.loja_id || !politicaEdicao.perfil_chave) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione a Loja e o Perfil da política salarial.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoPolitica(true)
    try {
      const perfilConfig = PERFIS_POLITICA.find((p) => p.chave === politicaEdicao.perfil_chave)
      const nomePerfil = perfilConfig ? perfilConfig.nome : politicaEdicao.perfil_nome || 'Perfil'

      const secaoSalva =
        abaModalAtiva === 'fixa'
          ? 'Parte Fixa Obrigatória'
          : abaModalAtiva === 'bonificacoes'
            ? 'Bonificações'
            : abaModalAtiva === 'resumo'
              ? 'Resumo'
              : 'Benefícios'
      const payload: Partial<PoliticaLojaPerfil> = {
        loja_id: politicaEdicao.loja_id,
        perfil_chave: politicaEdicao.perfil_chave as PerfilPoliticaChave,
        perfil_nome: nomePerfil,
        sindicato_id: politicaEdicao.sindicato_id || undefined,
        // Parte Fixa Obrigatória no Holerite
        piso_6h: Number(politicaEdicao.piso_6h) || 0,
        piso_8h: Number(politicaEdicao.piso_8h) || 0,
        percentual_cargo_confianca:
          politicaEdicao.perfil_chave === 'gerente'
            ? politicaEdicao.percentual_cargo_confianca !== undefined
              ? Number(politicaEdicao.percentual_cargo_confianca)
              : 40
            : Number(politicaEdicao.percentual_cargo_confianca || 0),
        vt_ativo: Boolean(politicaEdicao.vt_ativo),
        vt_desconto_percentual: Number(politicaEdicao.vt_desconto_percentual) || 6,
        vt_regra: politicaEdicao.vt_regra || 'Dias trabalhados (desconto legal 6%)',
        referencia_inss: politicaEdicao.referencia_inss || 'Tabela Progressiva INSS',
        referencia_fgts: politicaEdicao.referencia_fgts || '8% sobre remuneração bruta',
        referencia_dsr: politicaEdicao.referencia_dsr || 'DSR conforme escala',
        referencia_salario_familia:
          politicaEdicao.referencia_salario_familia || 'Conforme faixa de dependentes',
        // Parte de Bonificações e Metas (R$ ou %)
        metas_sequenciais: metasEdicao,
        // Espelhar metas 1 a 7 para conveniência
        meta_1_nome: metasEdicao[0]?.nome || '',
        meta_1_tipo: metasEdicao[0]?.tipo || 'valor_fixo',
        meta_1_valor: Number(metasEdicao[0]?.valor) || 0,
        meta_1_regra: metasEdicao[0]?.regra || '',
        meta_2_nome: metasEdicao[1]?.nome || '',
        meta_2_tipo: metasEdicao[1]?.tipo || 'percentual',
        meta_2_valor: Number(metasEdicao[1]?.valor) || 0,
        meta_2_regra: metasEdicao[1]?.regra || '',
        meta_3_nome: metasEdicao[2]?.nome || '',
        meta_3_tipo: metasEdicao[2]?.tipo || 'percentual',
        meta_3_valor: Number(metasEdicao[2]?.valor) || 0,
        meta_3_regra: metasEdicao[2]?.regra || '',
        meta_4_nome: metasEdicao[3]?.nome || '',
        meta_4_tipo: metasEdicao[3]?.tipo || 'percentual',
        meta_4_valor: Number(metasEdicao[3]?.valor) || 0,
        meta_4_regra: metasEdicao[3]?.regra || '',
        meta_5_nome: metasEdicao[4]?.nome || '',
        meta_5_tipo: metasEdicao[4]?.tipo || 'valor_fixo',
        meta_5_valor: Number(metasEdicao[4]?.valor) || 0,
        meta_5_regra: metasEdicao[4]?.regra || '',
        meta_6_nome: metasEdicao[5]?.nome || '',
        meta_6_tipo: metasEdicao[5]?.tipo || 'percentual',
        meta_6_valor: Number(metasEdicao[5]?.valor) || 0,
        meta_6_regra: metasEdicao[5]?.regra || '',
        meta_7_nome: metasEdicao[6]?.nome || '',
        meta_7_tipo: metasEdicao[6]?.tipo || 'percentual',
        meta_7_valor: Number(metasEdicao[6]?.valor) || 0,
        meta_7_regra: metasEdicao[6]?.regra || '',
        vigencia_inicio: politicaEdicao.vigencia_inicio || new Date().toISOString().slice(0, 10),
        ativo: politicaEdicao.ativo !== false,
        ultima_alteracao_secao: secaoSalva,
      }

      const motivoTexto = descricaoAlteracao.trim()
        ? descricaoAlteracao.trim()
        : abaModalAtiva === 'fixa'
          ? 'Atualização dos parâmetros de Parte Fixa (holerite)'
          : abaModalAtiva === 'bonificacoes'
            ? 'Atualização de Bonificações e Metas Sequenciais'
            : abaModalAtiva === 'resumo'
              ? 'Atualização de Parâmetros e Resumo Consolidado'
              : 'Atualização dos Benefícios da Política'

      let politicaIdSalva = politicaEdicao.id
      if (politicaIdSalva) {
        await updatePoliticaLojaPerfil(politicaIdSalva, payload, motivoTexto)
      } else {
        const criada = await createPoliticaLojaPerfil(payload as any, motivoTexto)
        politicaIdSalva = criada.id
      }

      // Sincronizar benefícios da política na coleção rh_politica_beneficios_padrao
      if (politicaIdSalva && Object.keys(beneficiosCatalogoForm).length > 0) {
        const lojaAlvo = lojas.find((l) => l.id === politicaEdicao.loja_id)
        const ehSinhores = isLojaSinhores(lojaAlvo?.codigo, lojaAlvo?.nome)

        for (const bt of beneficiosTipos) {
          const itemForm = beneficiosCatalogoForm[bt.id]
          if (!itemForm) continue

          const ehCesta = bt.codigo === 'CESTA_BASICA'
          const ehVr = bt.codigo === 'VR_DIARIO'
          const ehObrigatorioSinhores = ehSinhores && (ehCesta || ehVr)

          const selecionadoFinal = ehObrigatorioSinhores ? true : itemForm.selecionado
          const ehPercentual = itemForm.tipo_valor === 'percentual'

          let regraFinal = itemForm.regra_customizada || ''
          if (ehObrigatorioSinhores) {
            if (ehVr && (!regraFinal || !regraFinal.includes('folgas'))) {
              regraFinal =
                'Pago por dia trabalhado (folgas não recebem VR) — obrigatório por convenção coletiva (sindicato SINHORES)'
            } else if (ehCesta && !regraFinal) {
              regraFinal = 'Obrigatório por convenção coletiva — sindicato SINHORES'
            }
          }

          const valorPadraoFinal = ehPercentual
            ? 0
            : Number(itemForm.valor_padrao) ||
              (ehObrigatorioSinhores ? (ehCesta ? 371.8 : 23.5) : 0)

          if (selecionadoFinal) {
            if (itemForm.recordId) {
              await pb.collection('rh_politica_beneficios_padrao').update(itemForm.recordId, {
                tipo_valor: itemForm.tipo_valor,
                valor_padrao: valorPadraoFinal,
                percentual_padrao: ehPercentual ? Number(itemForm.percentual_padrao) || 0 : 0,
                regra_customizada: regraFinal,
                ativo: true,
              })
            } else {
              await createBeneficioPadrao({
                politica_id: politicaIdSalva,
                beneficio_tipo_id: bt.id,
                tipo_valor: itemForm.tipo_valor,
                valor_padrao: valorPadraoFinal,
                percentual_padrao: ehPercentual ? Number(itemForm.percentual_padrao) || 0 : 0,
                regra_customizada: regraFinal,
                a_negociar: false,
                valor_negociado: '',
                ativo: true,
              })
            }
          } else if (itemForm.recordId) {
            await deleteBeneficioPadrao(itemForm.recordId)
          }
        }
      }

      toast({
        title: politicaEdicao.id
          ? 'Parâmetros de política atualizados com sucesso'
          : 'Política cadastrada para a loja e perfil',
      })

      setModalPoliticaAberto(false)
      setPoliticaEdicao(null)
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar política',
        description: err?.message || 'Falha ao gravar parâmetros.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoPolitica(false)
    }
  }

  // Alterar ativo de política
  const handleToggleAtivoPolitica = async (item: PoliticaLojaPerfil) => {
    try {
      const novoAtivo = !item.ativo
      await updatePoliticaLojaPerfil(item.id, { ativo: novoAtivo })
      toast({
        title: novoAtivo ? 'Política reativada' : 'Política inativada',
      })
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Excluir Política
  const handleConfirmarExclusao = async () => {
    if (!politicaExcluir) return
    setExcluindo(true)
    try {
      await deletePoliticaLojaPerfil(politicaExcluir.id)
      toast({ title: 'Política salarial removida com sucesso' })
      setAlertaExcluirAberto(false)
      setPoliticaExcluir(null)
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir política',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  // Gerenciar Benefícios Padrão da Política Selecionada (Catálogo Completo)
  const handleAbrirBeneficios = async (item: PoliticaLojaPerfil) => {
    setPoliticaSelecionada(item)
    setModalBeneficiosAberto(true)
    setLoadingBeneficios(true)
    try {
      const [bens, todosTipos] = await Promise.all([
        listBeneficiosPadraoPorPolitica(item.id),
        beneficiosTipos.length > 0 ? Promise.resolve(beneficiosTipos) : listBeneficiosTipos(true),
      ])
      setBeneficiosDaPolitica(bens)
      if (beneficiosTipos.length === 0) setBeneficiosTipos(todosTipos)

      // Montar mapa do catálogo para edição
      const mapaForm: Record<
        string,
        {
          selecionado: boolean
          recordId?: string
          tipo_valor: 'moeda' | 'percentual'
          valor_padrao: number
          percentual_padrao: number
          regra_customizada: string
        }
      > = {}

      const lojaObj = item.expand?.loja_id || lojas.find((l) => l.id === item.loja_id)
      const ehSinhores = isLojaSinhores(lojaObj?.codigo, lojaObj?.nome)

      todosTipos.forEach((bt) => {
        const existente = bens.find((b) => b.beneficio_tipo_id === bt.id)
        const ehCestaBasica = bt.codigo === 'CESTA_BASICA'
        const ehVrDiario = bt.codigo === 'VR_DIARIO'
        const obrigatorioSinhores = ehSinhores && (ehCestaBasica || ehVrDiario)

        if (existente) {
          const ehPercentual =
            existente.tipo_valor === 'percentual' ||
            (!existente.valor_padrao && Boolean(existente.percentual_padrao))
          mapaForm[bt.id] = {
            selecionado: true,
            recordId: existente.id,
            tipo_valor: ehPercentual ? 'percentual' : 'moeda',
            valor_padrao: Number(existente.valor_padrao) || 0,
            percentual_padrao: Number(existente.percentual_padrao) || 0,
            regra_customizada:
              existente.regra_customizada ||
              (obrigatorioSinhores && ehVrDiario
                ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
                : ''),
          }
        } else if (obrigatorioSinhores) {
          mapaForm[bt.id] = {
            selecionado: true,
            tipo_valor: 'moeda',
            valor_padrao: ehCestaBasica ? 371.8 : 23.5,
            percentual_padrao: 0,
            regra_customizada: ehVrDiario
              ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
              : 'Obrigatório por convenção coletiva — sindicato SINHORES',
          }
        } else {
          // Valores padrão sugeridos pelo catálogo
          const ehPercPadrao = bt.tipo_calculo === 'percentual_faturamento'
          mapaForm[bt.id] = {
            selecionado: false,
            tipo_valor: ehPercPadrao ? 'percentual' : 'moeda',
            valor_padrao: 0,
            percentual_padrao: 0,
            regra_customizada: '',
          }
        }
      })

      setBeneficiosCatalogoForm(mapaForm)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar benefícios da política',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoadingBeneficios(false)
    }
  }

  // Atualizar campo de um item no formulário do catálogo
  const handleAtualizarItemCatalogo = (
    tipoId: string,
    campo:
      | 'selecionado'
      | 'tipo_valor'
      | 'valor_padrao'
      | 'percentual_padrao'
      | 'regra_customizada',
    valor: any,
  ) => {
    setBeneficiosCatalogoForm((prev) => {
      const atual = prev[tipoId] || {
        selecionado: false,
        tipo_valor: 'moeda',
        valor_padrao: 0,
        percentual_padrao: 0,
        regra_customizada: '',
      }
      return {
        ...prev,
        [tipoId]: {
          ...atual,
          [campo]: valor,
        },
      }
    })
  }

  // Salvar alterações de todos os benefícios da política (criar novos selecionados, atualizar existentes, excluir desmarcados)
  const handleSalvarBeneficiosCatalogo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!politicaSelecionada) return

    setSalvandoBeneficiosCatalogo(true)
    try {
      const nomesAdicionados: string[] = []
      const nomesRemovidos: string[] = []

      const lojaObj =
        politicaSelecionada.expand?.loja_id ||
        lojas.find((l) => l.id === politicaSelecionada.loja_id)
      const ehSinhores = isLojaSinhores(lojaObj?.codigo, lojaObj?.nome)

      for (const bt of beneficiosTipos) {
        const itemForm = beneficiosCatalogoForm[bt.id]
        if (!itemForm) continue

        const ehCesta = bt.codigo === 'CESTA_BASICA'
        const ehVr = bt.codigo === 'VR_DIARIO'
        const ehObrigatorioSinhores = ehSinhores && (ehCesta || ehVr)

        // Se for obrigatório pelo sindicato SINHORES (L6/L11), forçar selecionado
        const selecionadoFinal = ehObrigatorioSinhores ? true : itemForm.selecionado
        const ehPercentual = itemForm.tipo_valor === 'percentual'

        let regraFinal = itemForm.regra_customizada || ''
        if (ehObrigatorioSinhores) {
          if (ehVr && (!regraFinal || !regraFinal.includes('folgas'))) {
            regraFinal =
              'Pago por dia trabalhado (folgas não recebem VR) — obrigatório por convenção coletiva (sindicato SINHORES)'
          } else if (ehCesta && !regraFinal) {
            regraFinal = 'Obrigatório por convenção coletiva — sindicato SINHORES'
          }
        }

        const valorPadraoFinal = ehPercentual
          ? 0
          : Number(itemForm.valor_padrao) || (ehObrigatorioSinhores ? (ehCesta ? 371.8 : 23.5) : 0)

        if (selecionadoFinal) {
          if (itemForm.recordId) {
            // Atualizar existente
            await pb.collection('rh_politica_beneficios_padrao').update(itemForm.recordId, {
              tipo_valor: itemForm.tipo_valor,
              valor_padrao: valorPadraoFinal,
              percentual_padrao: ehPercentual ? Number(itemForm.percentual_padrao) || 0 : 0,
              regra_customizada: regraFinal,
              ativo: true,
            })
          } else {
            // Criar novo
            const res = await createBeneficioPadrao({
              politica_id: politicaSelecionada.id,
              beneficio_tipo_id: bt.id,
              tipo_valor: itemForm.tipo_valor,
              valor_padrao: valorPadraoFinal,
              percentual_padrao: ehPercentual ? Number(itemForm.percentual_padrao) || 0 : 0,
              regra_customizada: regraFinal,
              a_negociar: false,
              valor_negociado: '',
              ativo: true,
            })
            // Marcar recordId no estado
            setBeneficiosCatalogoForm((prev) => ({
              ...prev,
              [bt.id]: { ...prev[bt.id], recordId: res.id, selecionado: true },
            }))
            nomesAdicionados.push(bt.nome)
          }
        } else if (itemForm.recordId) {
          // Estava vinculado e foi desmarcado -> remover (somente permitido se NÃO for obrigatório SINHORES)
          await deleteBeneficioPadrao(itemForm.recordId)
          nomesRemovidos.push(bt.nome)
        }
      }

      // Registrar auditoria na política pai com registro da alteração
      const totalSelecionados = Object.values(beneficiosCatalogoForm).filter(
        (v) => v.selecionado,
      ).length
      let resumo = `Benefícios da política atualizados (${totalSelecionados} ativo(s))`
      if (nomesAdicionados.length > 0) resumo += `; Adicionados: ${nomesAdicionados.join(', ')}`
      if (nomesRemovidos.length > 0) resumo += `; Removidos: ${nomesRemovidos.join(', ')}`

      await updatePoliticaLojaPerfil(
        politicaSelecionada.id,
        {
          ultima_alteracao_secao: 'Benefícios',
        },
        resumo,
      )

      toast({
        title: 'Benefícios da política salvos com sucesso',
        description: `${totalSelecionados} benefício(s) configurado(s) para este perfil.`,
      })

      setModalBeneficiosAberto(false)
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar benefícios',
        description: err?.message || 'Falha ao gravar opções selecionadas.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoBeneficiosCatalogo(false)
    }
  }

  // Cálculos dinâmicos em tempo de edição
  const calculoConfiancaEdicao = useMemo(() => {
    if (!politicaEdicao) return { adicional: 0, totalComAdicional: 0 }
    const pisoBase = Number(politicaEdicao.piso_8h) || Number(politicaEdicao.piso_6h) || 0
    const perc = Number(politicaEdicao.percentual_cargo_confianca) || 0
    return calcularAdicionalConfianca(pisoBase, perc)
  }, [politicaEdicao?.piso_8h, politicaEdicao?.piso_6h, politicaEdicao?.percentual_cargo_confianca])

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-600" />
              Parâmetros da Política por Loja + Perfil
            </CardTitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Seletor de Loja */}
            <select
              value={lojaSelecionadaId}
              onChange={(e) => setLojaSelecionadaId(e.target.value)}
              className="text-xs h-8 rounded border border-slate-300 bg-white px-2 text-slate-800 font-medium focus:outline-none focus:border-amber-500"
            >
              <option value="todas">Todas as Lojas (L01–L11 + Matriz)</option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} - {l.nome}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar perfil..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="pl-8 text-xs h-8 bg-white"
              />
            </div>

            <Button
              size="sm"
              onClick={handleAbrirNovaPolitica}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Nova Política
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="p-3">Loja / Unidade</th>
                  <th className="p-3">Perfil / Função</th>
                  <th className="p-3">Última Alteração</th>
                  <th className="p-3">Sindicato</th>
                  <th className="p-3 text-right">Pisos (6h / 8h)</th>
                  <th className="p-3 text-right">Cargo de Confiança</th>
                  <th className="p-3">Parte Fixa Obrigatória</th>
                  <th className="p-3">Benefícios & Bonificações</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-slate-500">
                      Carregando parâmetros salariais...
                    </td>
                  </tr>
                ) : politicasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-slate-500">
                      Nenhuma configuração encontrada para este filtro. Clique em "Nova Política"
                      para parametrizar uma loja e perfil.
                    </td>
                  </tr>
                ) : (
                  politicasFiltradas.map((item) => {
                    const loja = item.expand?.loja_id
                    const sindicato = item.expand?.sindicato_id
                    const confiancaCalc = calcularAdicionalConfianca(
                      item.piso_8h || item.piso_6h || 0,
                      item.percentual_cargo_confianca || 0,
                    )
                    const ehGerente = item.perfil_chave === 'gerente'
                    const ehPeFixo = isLojaBonusPeFixo(loja?.codigo)

                    const metasExibir =
                      item.metas_sequenciais && item.metas_sequenciais.length > 0
                        ? item.metas_sequenciais.filter(
                            (m) =>
                              Boolean(m.nome?.trim()) &&
                              m.valor !== undefined &&
                              m.valor !== null &&
                              String(m.valor).trim() !== '' &&
                              Number(m.valor) > 0,
                          )
                        : [
                            item.meta_1_nome && Number(item.meta_1_valor) > 0
                              ? {
                                  nome: item.meta_1_nome,
                                  tipo: item.meta_1_tipo,
                                  valor: item.meta_1_valor,
                                }
                              : null,
                            item.meta_2_nome && Number(item.meta_2_valor) > 0
                              ? {
                                  nome: item.meta_2_nome,
                                  tipo: item.meta_2_tipo,
                                  valor: item.meta_2_valor,
                                }
                              : null,
                            item.meta_3_nome && Number(item.meta_3_valor) > 0
                              ? {
                                  nome: item.meta_3_nome,
                                  tipo: item.meta_3_tipo,
                                  valor: item.meta_3_valor,
                                }
                              : null,
                            item.meta_4_nome && Number(item.meta_4_valor) > 0
                              ? {
                                  nome: item.meta_4_nome,
                                  tipo: item.meta_4_tipo,
                                  valor: item.meta_4_valor,
                                }
                              : null,
                            item.meta_5_nome && Number(item.meta_5_valor) > 0
                              ? {
                                  nome: item.meta_5_nome,
                                  tipo: item.meta_5_tipo,
                                  valor: item.meta_5_valor,
                                }
                              : null,
                            item.meta_6_nome && Number(item.meta_6_valor) > 0
                              ? {
                                  nome: item.meta_6_nome,
                                  tipo: item.meta_6_tipo,
                                  valor: item.meta_6_valor,
                                }
                              : null,
                            item.meta_7_nome && Number(item.meta_7_valor) > 0
                              ? {
                                  nome: item.meta_7_nome,
                                  tipo: item.meta_7_tipo,
                                  valor: item.meta_7_valor,
                                }
                              : null,
                          ].filter(Boolean)

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900">
                            {loja?.codigo || 'Loja'}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 truncate max-w-[140px]"
                            title={loja?.nome}
                          >
                            {loja?.nome || '-'}
                          </div>
                        </td>

                        <td className="p-3">
                          <div className="font-medium text-slate-900">
                            {cargos.find((c) => c.perfil_politica_chave === item.perfil_chave)
                              ?.nome || item.perfil_nome}
                          </div>
                          {item.vigencia_inicio && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              Início: {formatarDataBR(item.vigencia_inicio)}
                            </div>
                          )}
                        </td>

                        {/* Coluna ÚLTIMA ALTERAÇÃO com data e registro (quem alterou e o que mudou) */}
                        <td className="p-3">
                          <div className="space-y-0.5 max-w-[220px]">
                            <div className="flex items-center gap-1 text-[11px] text-slate-700 font-mono">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>
                                {item.ultima_alteracao_data
                                  ? formatarDataBR(item.ultima_alteracao_data)
                                  : item.updated
                                    ? formatarDataBR(item.updated)
                                    : item.created
                                      ? formatarDataBR(item.created)
                                      : '-'}
                              </span>
                            </div>
                            <div
                              className="text-[10px] text-slate-600 line-clamp-1"
                              title={item.ultima_alteracao_resumo || 'Parâmetros definidos'}
                            >
                              {item.ultima_alteracao_resumo ||
                                (item.ultima_alteracao_secao
                                  ? `Seção: ${item.ultima_alteracao_secao}`
                                  : 'Parâmetros definidos')}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-slate-400 truncate">
                              <User className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">
                                {item.expand?.ultima_alteracao_usuario_id?.name ||
                                  item.expand?.ultima_alteracao_usuario_id?.email ||
                                  'RH / Administrador'}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="p-3 text-slate-700">
                          {sindicato ? (
                            <span
                              title={sindicato.nome}
                              className="truncate max-w-[130px] block font-medium"
                            >
                              {sindicato.nome}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Não vinculado</span>
                          )}
                        </td>

                        <td className="p-3 text-right font-mono">
                          <div className="text-slate-900">
                            8h: R${' '}
                            {Number(item.piso_8h || 0).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            6h: R${' '}
                            {Number(item.piso_6h || 0).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                        </td>

                        <td className="p-3 text-right font-mono">
                          {item.percentual_cargo_confianca &&
                          item.percentual_cargo_confianca > 0 ? (
                            <div>
                              <div className="font-semibold text-amber-800">
                                {Number(item.percentual_cargo_confianca).toLocaleString('pt-BR', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })}
                                % (+ R${' '}
                                {confiancaCalc.adicional.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                                )
                              </div>
                              <div className="text-[10px] text-slate-500">
                                Total: R${' '}
                                {confiancaCalc.totalComAdicional.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </div>
                            </div>
                          ) : ehGerente ? (
                            <span className="text-amber-700 font-medium">40% a calcular</span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        <td className="p-3">
                          {item.vt_ativo ? (
                            <div>
                              <span className="text-slate-800 font-medium">
                                VT ({item.vt_desconto_percentual || 6}% desc)
                              </span>
                              <div className="text-[10px] text-slate-500 line-clamp-1">
                                {item.vt_regra || 'Dias trabalhados'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">VT não optante</span>
                          )}
                        </td>

                        <td className="p-3">
                          <div className="space-y-1 max-w-[220px]">
                            {metasExibir.length > 0 ? (
                              <div className="text-[11px] text-slate-800 font-mono">
                                Metas ({metasExibir.length}):{' '}
                                <span className="text-slate-600">
                                  {metasExibir
                                    .map(
                                      (m: any) =>
                                        `${m.nome}(${m.tipo === 'percentual' ? `${m.valor}%` : `R$${m.valor}`})`,
                                    )
                                    .join(', ')}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Sem metas cadastradas
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="p-3">
                          {/* Padrão do projeto: texto linear simples sem balão */}
                          <span
                            className={
                              item.ativo !== false ? 'text-slate-800 font-medium' : 'text-slate-400'
                            }
                          >
                            {item.ativo !== false ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>

                        <td className="p-3 text-right space-x-1 shrink-0">
                          {/* Histórico / Registro de Auditoria */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleAbrirHistoricoAuditoria(item)}
                            className="h-7 w-7 text-slate-500 hover:text-amber-700"
                            title="Histórico de alterações e auditoria"
                          >
                            <History className="w-3.5 h-3.5" />
                          </Button>

                          {/* Botão para gerenciar benefícios da política */}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleAbrirBeneficios(item)}
                            className="h-7 text-[11px] px-2 text-slate-700 border-slate-300 hover:bg-slate-100"
                            title="Ver e selecionar benefícios do catálogo"
                          >
                            <PackageCheck className="w-3.5 h-3.5 mr-1 text-amber-600" />
                            Benefícios
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleToggleAtivoPolitica(item)}
                            className={`h-7 w-7 ${item.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                            title={item.ativo !== false ? 'Inativar política' : 'Reativar política'}
                          >
                            {item.ativo !== false ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleAbrirEditarPolitica(item)}
                            className="h-7 w-7 text-slate-500 hover:text-slate-900"
                            title="Editar parâmetros"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setPoliticaExcluir(item)
                              setAlertaExcluirAberto(true)
                            }}
                            className="h-7 w-7 text-slate-400 hover:text-red-600"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL CRIAR / EDITAR POLÍTICA — ESTRUTURA EM 2 PARTES (FIXA OBRIGATÓRIA E BONIFICAÇÕES/BENEFÍCIOS) */}
      <Dialog open={modalPoliticaAberto} onOpenChange={setModalPoliticaAberto}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Store className="w-4 h-4 text-amber-600" />
              {politicaEdicao?.id
                ? 'Editar Política Salarial por Loja + Perfil'
                : 'Nova Política Salarial por Loja + Perfil'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Política parametrizada conforme decisão do usuário, dividida em Parte Fixa Obrigatória
              no Holerite e Bonificações (com até 7 metas sequenciais e opções de R$ ou %).
            </DialogDescription>
          </DialogHeader>

          {/* Abas internas do formulário da política: Parte Fixa vs Bonificações vs Benefícios vs Resumo */}
          <div className="flex border-b border-slate-200 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAbaModalAtiva('fixa')}
              className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                abaModalAtiva === 'fixa'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Parte Fixa Obrigatória no Holerite
            </button>
            <button
              type="button"
              onClick={() => setAbaModalAtiva('bonificacoes')}
              className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                abaModalAtiva === 'bonificacoes'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Bonificações
            </button>
            <button
              type="button"
              onClick={() => setAbaModalAtiva('beneficios')}
              className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                abaModalAtiva === 'beneficios'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              Benefícios
            </button>
            <button
              type="button"
              onClick={() => setAbaModalAtiva('resumo')}
              className={`pb-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                abaModalAtiva === 'resumo'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              Resumo
            </button>
          </div>

          <form onSubmit={handleSalvarPolitica} className="space-y-4 py-2">
            {/* Bloco Geral: Loja, Perfil e Sindicato */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Loja de Referência *
                  </Label>
                  <select
                    required
                    value={politicaEdicao?.loja_id || ''}
                    onChange={(e) => {
                      const novaLojaId = e.target.value
                      const lojaAlvo = lojas.find((l) => l.id === novaLojaId)
                      const ehPeFixo = isLojaBonusPeFixo(lojaAlvo?.codigo)
                      const ehSinhores = isLojaSinhores(lojaAlvo?.codigo, lojaAlvo?.nome)

                      // Se a loja pertencer ao sindicato SINHORES, sugere o sindicato automaticamente
                      const sindSinhores = ehSinhores
                        ? sindicatos.find((s) => s.nome.toUpperCase().includes('SINHORES'))
                        : null

                      setPoliticaEdicao((prev) =>
                        prev
                          ? {
                              ...prev,
                              loja_id: novaLojaId,
                              sindicato_id: sindSinhores ? sindSinhores.id : prev.sindicato_id,
                              piso_6h: prev.piso_6h || sindSinhores?.piso_salarial_6h || 0,
                              piso_8h: prev.piso_8h || sindSinhores?.piso_salarial_8h || 0,
                              bonus_pe_tipo: ehPeFixo ? 'valor_fixo' : prev.bonus_pe_tipo,
                              bonus_pe_fixo: ehPeFixo ? VALOR_BONUS_PE_FIXO : prev.bonus_pe_fixo,
                              bonus_pe_regra: ehPeFixo
                                ? 'Bônus PE Fixo R$ 100,00 (Regra específica L04/L09/L10)'
                                : prev.bonus_pe_regra,
                            }
                          : null,
                      )

                      // Se mudou de loja e for L6/L11, já assegura Cesta Básica e VR no formulário
                      if (ehSinhores) {
                        setBeneficiosCatalogoForm((prev) => {
                          const atualizado = { ...prev }
                          beneficiosTipos.forEach((bt) => {
                            if (bt.codigo === 'CESTA_BASICA' || bt.codigo === 'VR_DIARIO') {
                              const ehCesta = bt.codigo === 'CESTA_BASICA'
                              const cur = atualizado[bt.id] || {
                                selecionado: true,
                                tipo_valor: 'moeda',
                                valor_padrao: ehCesta ? 371.8 : 23.5,
                                percentual_padrao: 0,
                                regra_customizada: '',
                              }
                              atualizado[bt.id] = {
                                ...cur,
                                selecionado: true,
                                tipo_valor: 'moeda',
                                valor_padrao: cur.valor_padrao || (ehCesta ? 371.8 : 23.5),
                                regra_customizada:
                                  cur.regra_customizada ||
                                  (ehCesta
                                    ? 'Obrigatório por convenção coletiva — sindicato SINHORES'
                                    : 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'),
                              }
                            }
                          })
                          return atualizado
                        })
                      }
                    }}
                    className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                  >
                    <option value="">Selecione uma loja...</option>
                    {lojas.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.codigo} - {l.nome} ({l.cidade})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Perfil / Função do Quadro *
                  </Label>
                  <select
                    required
                    value={politicaEdicao?.perfil_chave || 'funcionario'}
                    onChange={(e) => {
                      const chave = e.target.value as PerfilPoliticaChave
                      const cargoCorrespondente = cargos.find(
                        (c) => c.perfil_politica_chave === chave,
                      )
                      const perfilInfo = PERFIS_POLITICA.find((p) => p.chave === chave)
                      const nomeResolvido =
                        cargoCorrespondente?.nome || (perfilInfo ? perfilInfo.nome : chave)
                      setPoliticaEdicao((prev) =>
                        prev
                          ? {
                              ...prev,
                              perfil_chave: chave,
                              perfil_nome: nomeResolvido,
                              percentual_cargo_confianca:
                                chave === 'gerente' ? 40 : prev.percentual_cargo_confianca || 0,
                            }
                          : null,
                      )
                    }}
                    className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                  >
                    {PERFIS_POLITICA.map((p) => {
                      const cargoCorrespondente = cargos.find(
                        (c) => c.perfil_politica_chave === p.chave,
                      )
                      const label = cargoCorrespondente?.nome
                        ? `${cargoCorrespondente.nome} (${p.nome})`
                        : p.nome
                      return (
                        <option key={p.chave} value={p.chave}>
                          {label}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Sindicato Aplicável
                  </Label>
                  <select
                    value={politicaEdicao?.sindicato_id || ''}
                    onChange={(e) => {
                      const sindId = e.target.value
                      const sind = sindicatos.find((s) => s.id === sindId)
                      setPoliticaEdicao((prev) =>
                        prev
                          ? {
                              ...prev,
                              sindicato_id: sindId,
                              piso_6h: prev.piso_6h || sind?.piso_salarial_6h || 0,
                              piso_8h: prev.piso_8h || sind?.piso_salarial_8h || 0,
                            }
                          : null,
                      )
                    }}
                    className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                  >
                    <option value="">Selecione o sindicato...</option>
                    {sindicatos.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome} ({s.segmento || 'Geral'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Informações da Convenção Coletiva do Sindicato Vinculado */}
              {(() => {
                const sindVinculado = sindicatos.find((s) => s.id === politicaEdicao?.sindicato_id)
                if (!sindVinculado) return null

                return (
                  <div className="mt-2.5 p-2.5 bg-slate-100/70 rounded border border-slate-200 text-xs text-slate-700 space-y-1">
                    <div className="font-semibold text-slate-800 text-[11px] uppercase tracking-wide">
                      Parâmetros da CCT: {sindVinculado.nome} (
                      {sindVinculado.cnpj || 'CNPJ não inf.'})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Pisos CCT:</span>
                        <span className="font-mono">
                          6h: R${' '}
                          {Number(sindVinculado.piso_salarial_6h || 0).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          | 8h: R${' '}
                          {Number(sindVinculado.piso_salarial_8h || 0).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Cesta Básica CCT:</span>
                        <span className="font-mono">
                          {Number(sindVinculado.cesta_basica_valor || 0) > 0
                            ? `R$ ${Number(sindVinculado.cesta_basica_valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / mês`
                            : 'Não estipulada na CCT'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Vale Refeição (VR) CCT:</span>
                        <span className="font-mono">
                          {Number(sindVinculado.vr_valor_diario || 0) > 0
                            ? `R$ ${Number(sindVinculado.vr_valor_diario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / dia trabalhado`
                            : 'Não estipulado na CCT'}
                        </span>
                      </div>
                    </div>
                    {/* VR diferenciado para domingos e feriados se configurado na CCT */}
                    {sindVinculado.vr_diferenciado_dom_fer && (
                      <div className="pt-1 border-t border-slate-200 text-[11px] text-amber-900">
                        <strong>VR Diferenciado (Domingos/Feriados):</strong>{' '}
                        <span className="font-mono">
                          R${' '}
                          {Number(sindVinculado.vr_valor_dom_fer || 0).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          / dia trabalhado
                        </span>
                        {sindVinculado.vr_regras_especificas && (
                          <span className="text-slate-600 ml-1 italic">
                            ({sindVinculado.vr_regras_especificas})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>

            {/* CONTEÚDO DA ABA (A): PARTE FIXA OBRIGATÓRIA NO HOLERITE */}
            {abaModalAtiva === 'fixa' && (
              <div className="space-y-4">
                {/* Trilha e status de última alteração da seção */}
                {politicaEdicao?.id && (
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px] block">
                        Última alteração desta seção:
                      </span>
                      <div className="text-slate-600 text-[11px]">
                        <strong>Data:</strong>{' '}
                        {politicaEdicao.ultima_alteracao_data
                          ? formatarDataBR(politicaEdicao.ultima_alteracao_data)
                          : 'Não registrada'}{' '}
                        • <strong>Quem:</strong>{' '}
                        {politicaEdicao.expand?.ultima_alteracao_usuario_id?.name ||
                          politicaEdicao.expand?.ultima_alteracao_usuario_id?.email ||
                          'RH / Administrador'}
                      </div>
                      {politicaEdicao.ultima_alteracao_resumo && (
                        <div className="text-slate-500 text-[10px] italic">
                          "{politicaEdicao.ultima_alteracao_resumo}"
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleAbrirHistoricoAuditoria(politicaEdicao as PoliticaLojaPerfil)
                      }
                      className="h-7 text-[11px] text-slate-700 shrink-0"
                    >
                      <History className="w-3 h-3 mr-1 text-amber-600" />
                      Trilha de Auditoria
                    </Button>
                  </div>
                )}

                <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                    Pisos Salariais e Cargo de Confiança (40% do Piso Base)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Piso 6h (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={politicaEdicao?.piso_6h ?? ''}
                        onChange={(e) =>
                          setPoliticaEdicao((prev) =>
                            prev ? { ...prev, piso_6h: Number(e.target.value) } : null,
                          )
                        }
                        className="text-xs mt-1 font-mono"
                      />
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">Piso 8h (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={politicaEdicao?.piso_8h ?? ''}
                        onChange={(e) =>
                          setPoliticaEdicao((prev) =>
                            prev ? { ...prev, piso_8h: Number(e.target.value) } : null,
                          )
                        }
                        className="text-xs mt-1 font-mono"
                      />
                    </div>

                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        % Cargo de Confiança
                      </Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        placeholder="40"
                        value={politicaEdicao?.percentual_cargo_confianca ?? ''}
                        onChange={(e) =>
                          setPoliticaEdicao((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  percentual_cargo_confianca:
                                    e.target.value === '' ? ('' as any) : Number(e.target.value),
                                }
                              : null,
                          )
                        }
                        className="text-xs mt-1 font-mono"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        Padrão CLT: 40% sobre o piso (até 2 casas decimais)
                      </p>
                    </div>
                  </div>

                  {/* Adicional de Confiança Calculado */}
                  {Number(politicaEdicao?.percentual_cargo_confianca || 0) > 0 && (
                    <div className="bg-amber-100/70 p-2.5 rounded border border-amber-300 text-xs text-amber-900 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Percent className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>
                          Adicional de Confiança Calculado (
                          {Number(politicaEdicao?.percentual_cargo_confianca || 0).toLocaleString(
                            'pt-BR',
                            {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                            },
                          )}
                          % sobre o piso base):
                        </span>
                      </div>
                      <div className="text-right font-mono font-bold">
                        + R${' '}
                        {calculoConfiancaEdicao.adicional.toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        →{' '}
                        <span className="underline">
                          Total R${' '}
                          {calculoConfiancaEdicao.totalComAdicional.toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Vale Transporte e Desconto Legal */}
                <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Vale Transporte e Descontos Obrigatórios
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="vt_ativo_pol"
                          checked={Boolean(politicaEdicao?.vt_ativo)}
                          onChange={(e) =>
                            setPoliticaEdicao((prev) =>
                              prev ? { ...prev, vt_ativo: e.target.checked } : null,
                            )
                          }
                          className="rounded border-slate-300 text-amber-600"
                        />
                        <label
                          htmlFor="vt_ativo_pol"
                          className="text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          Elegível a Vale Transporte (VT no Holerite)
                        </label>
                      </div>
                      {politicaEdicao?.vt_ativo && (
                        <div className="grid grid-cols-3 gap-2">
                          <div className="col-span-1">
                            <Label className="text-[11px] text-slate-600">% Desconto</Label>
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              value={politicaEdicao?.vt_desconto_percentual ?? 6}
                              onChange={(e) =>
                                setPoliticaEdicao((prev) =>
                                  prev
                                    ? { ...prev, vt_desconto_percentual: Number(e.target.value) }
                                    : null,
                                )
                              }
                              className="text-xs font-mono mt-0.5"
                            />
                          </div>
                          <div className="col-span-2">
                            <Label className="text-[11px] text-slate-600">Regra de Concessão</Label>
                            <Input
                              placeholder="Regra: sobre dias trabalhados..."
                              value={politicaEdicao?.vt_regra || ''}
                              onChange={(e) =>
                                setPoliticaEdicao((prev) =>
                                  prev ? { ...prev, vt_regra: e.target.value } : null,
                                )
                              }
                              className="text-xs mt-0.5"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-slate-700">
                        Encargos e Referências de Folha
                      </Label>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 block">INSS</span>
                          <Input
                            value={politicaEdicao?.referencia_inss || 'Tabela Progressiva'}
                            onChange={(e) =>
                              setPoliticaEdicao((prev) =>
                                prev ? { ...prev, referencia_inss: e.target.value } : null,
                              )
                            }
                            className="text-xs font-mono h-8"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">FGTS</span>
                          <Input
                            value={politicaEdicao?.referencia_fgts || '8% sobre remuneração'}
                            onChange={(e) =>
                              setPoliticaEdicao((prev) =>
                                prev ? { ...prev, referencia_fgts: e.target.value } : null,
                              )
                            }
                            className="text-xs font-mono h-8"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">
                            DSR (Desc. Semanal)
                          </span>
                          <Input
                            value={politicaEdicao?.referencia_dsr || 'Conforme escala'}
                            onChange={(e) =>
                              setPoliticaEdicao((prev) =>
                                prev ? { ...prev, referencia_dsr: e.target.value } : null,
                              )
                            }
                            className="text-xs font-mono h-8"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Salário Família</span>
                          <Input
                            value={politicaEdicao?.referencia_salario_familia || 'Faixa legal'}
                            onChange={(e) =>
                              setPoliticaEdicao((prev) =>
                                prev
                                  ? { ...prev, referencia_salario_familia: e.target.value }
                                  : null,
                              )
                            }
                            className="text-xs font-mono h-8"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CONTEÚDO DA ABA (B): BONIFICAÇÕES (R$ OU % E 5 METAS SEQUENCIAIS) */}
            {abaModalAtiva === 'bonificacoes' && (
              <div className="space-y-4">
                {/* Trilha e status de última alteração da seção */}
                {politicaEdicao?.id && (
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px] block">
                        Última alteração desta seção:
                      </span>
                      <div className="text-slate-600 text-[11px]">
                        <strong>Data:</strong>{' '}
                        {politicaEdicao.ultima_alteracao_data
                          ? formatarDataBR(politicaEdicao.ultima_alteracao_data)
                          : 'Não registrada'}{' '}
                        • <strong>Quem:</strong>{' '}
                        {politicaEdicao.expand?.ultima_alteracao_usuario_id?.name ||
                          politicaEdicao.expand?.ultima_alteracao_usuario_id?.email ||
                          'RH / Administrador'}
                      </div>
                      {politicaEdicao.ultima_alteracao_resumo && (
                        <div className="text-slate-500 text-[10px] italic">
                          "{politicaEdicao.ultima_alteracao_resumo}"
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleAbrirHistoricoAuditoria(politicaEdicao as PoliticaLojaPerfil)
                      }
                      className="h-7 text-[11px] text-slate-700 shrink-0"
                    >
                      <History className="w-3 h-3 mr-1 text-amber-600" />
                      Trilha de Auditoria
                    </Button>
                  </div>
                )}

                {/* Seção BONIFICAÇÕES: até 7 metas sequenciais */}
                <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-amber-600" />
                      BONIFICAÇÕES
                    </h4>
                    <span className="text-[10px] text-slate-500">
                      Até 7 metas sequenciais configuráveis com R$ ou %
                    </span>
                  </div>

                  <div className="space-y-2">
                    {metasEdicao.map((meta, idx) => (
                      <div
                        key={meta.numero}
                        className="p-2.5 bg-white rounded border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs"
                      >
                        <div className="sm:col-span-1 font-bold text-slate-700 text-center bg-slate-100 py-1 rounded">
                          #{meta.numero}
                        </div>

                        <div className="sm:col-span-3">
                          <Label className="text-[10px] text-slate-500">Nome da Bonificação</Label>
                          <Input
                            value={meta.nome}
                            onChange={(e) => handleAtualizarMeta(idx, 'nome', e.target.value)}
                            placeholder={`Meta ${meta.numero}`}
                            className="text-xs h-8"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <Label className="text-[10px] text-slate-500">Tipo de Bônus</Label>
                          <select
                            value={meta.tipo}
                            onChange={(e) =>
                              handleAtualizarMeta(idx, 'tipo', e.target.value as TipoValorBonus)
                            }
                            className="w-full text-xs h-8 rounded border border-slate-300 bg-white px-2 text-slate-800"
                          >
                            <option value="valor_fixo">R$ (Fixo)</option>
                            <option value="percentual">% (Percentual)</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <Label className="text-[10px] text-slate-500">
                            {meta.tipo === 'percentual' ? 'Valor (%)' : 'Valor (R$)'}
                          </Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={meta.valor ?? ''}
                            onChange={(e) =>
                              handleAtualizarMeta(
                                idx,
                                'valor',
                                e.target.value === '' ? ('' as any) : Number(e.target.value),
                              )
                            }
                            className="text-xs font-mono h-8"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <Label className="text-[10px] text-slate-500">Regra / Gatilho</Label>
                          <Input
                            value={meta.regra || ''}
                            onChange={(e) => handleAtualizarMeta(idx, 'regra', e.target.value)}
                            placeholder="Condição para atingimento..."
                            className="text-xs h-8"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* CONTEÚDO DA ABA (C): BENEFÍCIOS DO CATÁLOGO (MESMO LAYOUT DIRETO NA TELA) */}
            {abaModalAtiva === 'beneficios' && (
              <div className="space-y-4">
                {/* Trilha e status de última alteração da seção */}
                {politicaEdicao?.id && (
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px] block">
                        Última alteração desta seção:
                      </span>
                      <div className="text-slate-600 text-[11px]">
                        <strong>Data:</strong>{' '}
                        {politicaEdicao.ultima_alteracao_data
                          ? formatarDataBR(politicaEdicao.ultima_alteracao_data)
                          : 'Não registrada'}{' '}
                        • <strong>Quem:</strong>{' '}
                        {politicaEdicao.expand?.ultima_alteracao_usuario_id?.name ||
                          politicaEdicao.expand?.ultima_alteracao_usuario_id?.email ||
                          'RH / Administrador'}
                      </div>
                      {politicaEdicao.ultima_alteracao_resumo && (
                        <div className="text-slate-500 text-[10px] italic">
                          "{politicaEdicao.ultima_alteracao_resumo}"
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleAbrirHistoricoAuditoria(politicaEdicao as PoliticaLojaPerfil)
                      }
                      className="h-7 text-[11px] text-slate-700 shrink-0"
                    >
                      <History className="w-3 h-3 mr-1 text-amber-600" />
                      Trilha de Auditoria
                    </Button>
                  </div>
                )}

                <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <PackageCheck className="w-3.5 h-3.5 text-amber-600" />
                      BENEFÍCIOS DO CATÁLOGO
                    </h4>
                    <span className="text-[10px] text-slate-500">
                      {
                        Object.values(beneficiosCatalogoForm).filter((v) => v.selecionado).length
                      } de{' '}
                      {beneficiosTipos.length} selecionado(s) na política
                    </span>
                  </div>

                  {(() => {
                    const lojaModalAlvo = lojas.find((l) => l.id === politicaEdicao?.loja_id)
                    const ehSinhoresModal = isLojaSinhores(
                      lojaModalAlvo?.codigo,
                      lojaModalAlvo?.nome,
                    )

                    return beneficiosTipos.length === 0 ? (
                      <div className="p-4 bg-white rounded border border-dashed border-slate-200 text-center text-xs text-slate-500">
                        Nenhum tipo de benefício cadastrado no catálogo. Cadastre na aba "Tipos de
                        Benefício".
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {beneficiosTipos.map((bt) => {
                          const itemForm = beneficiosCatalogoForm[bt.id] || {
                            selecionado: false,
                            tipo_valor: 'moeda',
                            valor_padrao: 0,
                            percentual_padrao: 0,
                            regra_customizada: '',
                          }
                          const ehPercentual = itemForm.tipo_valor === 'percentual'
                          const ehCesta = bt.codigo === 'CESTA_BASICA'
                          const ehVr = bt.codigo === 'VR_DIARIO'
                          const ehObrigatorioSinhores = ehSinhoresModal && (ehCesta || ehVr)
                          const selecionadoEfetivo = ehObrigatorioSinhores || itemForm.selecionado

                          return (
                            <div
                              key={bt.id}
                              className={`p-2.5 rounded border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs transition-colors ${
                                selecionadoEfetivo
                                  ? 'bg-amber-50/40 border-amber-200'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="sm:col-span-1 flex items-center justify-center">
                                <input
                                  type="checkbox"
                                  id={`modal_pol_ben_${bt.id}`}
                                  checked={selecionadoEfetivo}
                                  disabled={ehObrigatorioSinhores}
                                  onChange={(e) => {
                                    if (ehObrigatorioSinhores) return
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      'selecionado',
                                      e.target.checked,
                                    )
                                  }}
                                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-75 disabled:cursor-not-allowed"
                                />
                              </div>

                              <div className="sm:col-span-4">
                                <label
                                  htmlFor={`modal_pol_ben_${bt.id}`}
                                  className="font-semibold text-slate-900 cursor-pointer block leading-tight"
                                >
                                  {bt.codigo} - {bt.nome}
                                </label>
                                <span className="text-[10px] text-slate-500 block">
                                  {bt.incidencia === 'por_dentro'
                                    ? 'Por dentro do holerite'
                                    : 'Por fora do holerite'}
                                </span>
                                {ehObrigatorioSinhores && (
                                  <span className="text-[10px] text-amber-800 font-medium block mt-0.5">
                                    Obrigatório por convenção coletiva — sindicato SINHORES
                                    {ehVr &&
                                      ' (pago por dia trabalhado; dias de folga não recebem VR)'}
                                  </span>
                                )}
                              </div>

                              <div className="sm:col-span-2">
                                <Label className="text-[10px] text-slate-500">Tipo</Label>
                                <select
                                  disabled={!selecionadoEfetivo}
                                  value={itemForm.tipo_valor}
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      'tipo_valor',
                                      e.target.value as 'moeda' | 'percentual',
                                    )
                                  }
                                  className="w-full text-xs h-8 rounded border border-slate-300 bg-white px-2 text-slate-800 disabled:opacity-50"
                                >
                                  <option value="moeda">R$ (Fixo)</option>
                                  <option value="percentual">% (Percentual)</option>
                                </select>
                              </div>

                              <div className="sm:col-span-2">
                                <Label className="text-[10px] text-slate-500">
                                  {ehPercentual ? 'Valor (%)' : 'Valor (R$)'}
                                </Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  disabled={!selecionadoEfetivo}
                                  value={
                                    ehPercentual
                                      ? (itemForm.percentual_padrao ?? '')
                                      : itemForm.valor_padrao ||
                                        (ehObrigatorioSinhores ? (ehCesta ? 371.8 : 23.5) : '')
                                  }
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      ehPercentual ? 'percentual_padrao' : 'valor_padrao',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="text-xs font-mono h-8 disabled:opacity-50"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <Label className="text-[10px] text-slate-500">
                                  Observação / Regra
                                </Label>
                                <Input
                                  disabled={!selecionadoEfetivo}
                                  value={
                                    itemForm.regra_customizada ||
                                    (ehObrigatorioSinhores
                                      ? ehVr
                                        ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
                                        : 'Obrigatório por convenção coletiva — sindicato SINHORES'
                                      : '')
                                  }
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      'regra_customizada',
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Observação..."
                                  className="text-xs h-8 disabled:opacity-50"
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}
                </div>
              </div>
            )}

            {/* CONTEÚDO DA ABA (D): RESUMO CONSOLIDADO DA REMUNERAÇÃO */}
            {abaModalAtiva === 'resumo' &&
              (() => {
                const piso6h = Number(politicaEdicao?.piso_6h) || 0
                const piso8h = Number(politicaEdicao?.piso_8h) || 0
                const pisoBase = piso8h > 0 ? piso8h : piso6h
                const percConfianca = Number(politicaEdicao?.percentual_cargo_confianca) || 0
                const adicionalConfianca = (pisoBase * percConfianca) / 100
                const subtotalFixaObrigatoria = pisoBase + adicionalConfianca

                // Bonificações ativas com valor definido
                const metasValidas = metasEdicao.filter(
                  (m) =>
                    Boolean(m.nome?.trim()) &&
                    m.valor !== undefined &&
                    m.valor !== null &&
                    String(m.valor).trim() !== '' &&
                    Number(m.valor) > 0,
                )
                const subtotalBonusFixo = metasValidas
                  .filter((m) => m.tipo === 'valor_fixo')
                  .reduce((acc, m) => acc + Number(m.valor || 0), 0)
                const percentualBonusTotal = metasValidas
                  .filter((m) => m.tipo === 'percentual')
                  .reduce((acc, m) => acc + Number(m.valor || 0), 0)

                // Benefícios ativos
                const beneficiosSelecionados = beneficiosTipos
                  .filter((bt) => beneficiosCatalogoForm[bt.id]?.selecionado)
                  .map((bt) => {
                    const cfg = beneficiosCatalogoForm[bt.id]
                    return {
                      bt,
                      tipo_valor: cfg?.tipo_valor || 'moeda',
                      valor: Number(cfg?.valor_padrao) || 0,
                      percentual: Number(cfg?.percentual_padrao) || 0,
                      regra: cfg?.regra_customizada || '',
                    }
                  })

                const benPorDentro = beneficiosSelecionados.filter(
                  (b) => b.bt.incidencia === 'por_dentro',
                )
                const benPorFora = beneficiosSelecionados.filter(
                  (b) => b.bt.incidencia !== 'por_dentro',
                )

                const subtotalBenPorDentroFixo = benPorDentro
                  .filter((b) => b.tipo_valor === 'moeda')
                  .reduce((acc, b) => acc + b.valor, 0)
                const subtotalBenPorForaFixo = benPorFora
                  .filter((b) => b.tipo_valor === 'moeda')
                  .reduce((acc, b) => acc + b.valor, 0)

                const subtotalFixoGeral =
                  subtotalFixaObrigatoria +
                  subtotalBonusFixo +
                  subtotalBenPorDentroFixo +
                  subtotalBenPorForaFixo

                return (
                  <div className="space-y-4">
                    <div className="bg-slate-50 p-3 rounded border border-slate-200">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                        Composição Salarial Consolidada — {politicaEdicao?.perfil_nome || 'Perfil'}
                      </h4>

                      {/* Grupo 1: Parte Fixa Obrigatória no Holerite */}
                      <div className="border-t border-slate-200 pt-2 pb-2">
                        <div className="text-[11px] font-bold text-slate-800 uppercase mb-1 flex justify-between">
                          <span>1. Parte Fixa Obrigatória (Holerite)</span>
                          <span className="font-mono">
                            Subtotal: R${' '}
                            {subtotalFixaObrigatoria.toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                        <div className="space-y-1 text-xs text-slate-700 pl-2">
                          <div className="flex justify-between">
                            <span>Piso Salarial (8h)</span>
                            <span className="font-mono">
                              R${' '}
                              {piso8h.toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          {piso6h > 0 && (
                            <div className="flex justify-between text-slate-500">
                              <span>Piso Salarial Referência 6h</span>
                              <span className="font-mono">
                                R${' '}
                                {piso6h.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            </div>
                          )}
                          {percConfianca > 0 && (
                            <div className="flex justify-between text-slate-700">
                              <span>
                                Cargo de Confiança (
                                {percConfianca.toLocaleString('pt-BR', {
                                  maximumFractionDigits: 2,
                                })}
                                %)
                              </span>
                              <span className="font-mono">
                                + R${' '}
                                {adicionalConfianca.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            </div>
                          )}
                          {politicaEdicao?.vt_ativo ? (
                            <div className="flex justify-between text-slate-600">
                              <span>Vale Transporte (VT)</span>
                              <span>
                                {politicaEdicao.vt_desconto_percentual || 6}% desconto legal (
                                {politicaEdicao.vt_regra || 'Dias trabalhados'})
                              </span>
                            </div>
                          ) : (
                            <div className="flex justify-between text-slate-400">
                              <span>Vale Transporte (VT)</span>
                              <span>Não optante</span>
                            </div>
                          )}
                          <div className="text-[10px] text-slate-500 pt-0.5">
                            Encargos de referência: INSS (
                            {politicaEdicao?.referencia_inss || 'Tabela Progressiva'}), FGTS (
                            {politicaEdicao?.referencia_fgts || '8%'}), DSR (
                            {politicaEdicao?.referencia_dsr || 'Escala'}), Salário Família (
                            {politicaEdicao?.referencia_salario_familia || 'Faixa legal'}).
                          </div>

                          {/* Se houver sindicato vinculado com regras de VR diferenciado em domingos/feriados */}
                          {(() => {
                            const sindAtual = sindicatos.find(
                              (s) => s.id === politicaEdicao?.sindicato_id,
                            )
                            if (!sindAtual?.vr_diferenciado_dom_fer && !sindAtual?.vr_valor_diario)
                              return null
                            return (
                              <div className="mt-2 pt-2 border-t border-slate-200 text-[11px] text-slate-700 space-y-0.5">
                                <div className="font-semibold text-slate-800">
                                  VR por Convenção Coletiva ({sindAtual.nome}):
                                </div>
                                <div className="text-slate-600">
                                  • Padrão: R${' '}
                                  {Number(sindAtual.vr_valor_diario || 0).toLocaleString('pt-BR', {
                                    minimumFractionDigits: 2,
                                  })}{' '}
                                  por dia trabalhado (dias de folga não recebem VR).
                                </div>
                                {sindAtual.vr_diferenciado_dom_fer && (
                                  <div className="text-amber-900">
                                    • Domingos e feriados: R${' '}
                                    {Number(sindAtual.vr_valor_dom_fer || 0).toLocaleString(
                                      'pt-BR',
                                      { minimumFractionDigits: 2 },
                                    )}{' '}
                                    por dia trabalhado.
                                  </div>
                                )}
                              </div>
                            )
                          })()}
                        </div>
                      </div>

                      {/* Grupo 2: Bonificações e Metas */}
                      <div className="border-t border-slate-200 pt-2 pb-2">
                        <div className="text-[11px] font-bold text-slate-800 uppercase mb-1 flex justify-between">
                          <span>2. Bonificações / Metas</span>
                          <span className="font-mono">
                            {subtotalBonusFixo > 0
                              ? `Fixo: R$ ${subtotalBonusFixo.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}`
                              : ''}
                            {subtotalBonusFixo > 0 && percentualBonusTotal > 0 ? ' + ' : ''}
                            {percentualBonusTotal > 0
                              ? `Variável: ${percentualBonusTotal.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
                              : ''}
                            {subtotalBonusFixo === 0 && percentualBonusTotal === 0
                              ? 'Sem bonificações ativas'
                              : ''}
                          </span>
                        </div>
                        {metasValidas.length === 0 ? (
                          <p className="text-xs text-slate-400 italic pl-2">
                            Nenhuma bonificação configurada com valor.
                          </p>
                        ) : (
                          <div className="space-y-1 text-xs text-slate-700 pl-2">
                            {metasValidas.map((m) => (
                              <div key={m.numero} className="flex justify-between items-center">
                                <div>
                                  <span className="font-medium">{m.nome}</span>
                                  {m.regra && (
                                    <span className="text-slate-500 text-[10px] ml-1.5">
                                      — {m.regra}
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono">
                                  {m.tipo === 'percentual'
                                    ? `${Number(m.valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
                                    : `R$ ${Number(m.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Grupo 3: Benefícios do Catálogo (Por Dentro vs Por Fora) */}
                      <div className="border-t border-slate-200 pt-2 pb-2">
                        <div className="text-[11px] font-bold text-slate-800 uppercase mb-1">
                          3. Benefícios do Catálogo
                        </div>

                        {/* Por dentro do holerite */}
                        <div className="pl-2 mb-2">
                          <div className="text-[10px] font-semibold text-slate-600 uppercase mb-0.5 flex justify-between">
                            <span>Por Dentro do Holerite</span>
                            <span className="font-mono">
                              Subtotal fixo: R${' '}
                              {subtotalBenPorDentroFixo.toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          {benPorDentro.length === 0 ? (
                            <p className="text-[11px] text-slate-400 italic">
                              Nenhum benefício por dentro selecionado.
                            </p>
                          ) : (
                            <div className="space-y-0.5 text-xs text-slate-700">
                              {benPorDentro.map((b) => (
                                <div key={b.bt.id} className="flex justify-between items-center">
                                  <div>
                                    <span>
                                      {b.bt.codigo} - {b.bt.nome}
                                    </span>
                                    {b.regra && (
                                      <span className="text-slate-500 text-[10px] ml-1.5">
                                        — {b.regra}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-mono">
                                    {b.tipo_valor === 'percentual'
                                      ? `${b.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
                                      : `R$ ${b.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Por fora do holerite */}
                        <div className="pl-2">
                          <div className="text-[10px] font-semibold text-slate-600 uppercase mb-0.5 flex justify-between">
                            <span>Por Fora do Holerite</span>
                            <span className="font-mono">
                              Subtotal fixo: R${' '}
                              {subtotalBenPorForaFixo.toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          {benPorFora.length === 0 ? (
                            <p className="text-[11px] text-slate-400 italic">
                              Nenhum benefício por fora selecionado.
                            </p>
                          ) : (
                            <div className="space-y-0.5 text-xs text-slate-700">
                              {benPorFora.map((b) => (
                                <div key={b.bt.id} className="flex justify-between items-center">
                                  <div>
                                    <span>
                                      {b.bt.codigo} - {b.bt.nome}
                                    </span>
                                    {b.regra && (
                                      <span className="text-slate-500 text-[10px] ml-1.5">
                                        — {b.regra}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-mono">
                                    {b.tipo_valor === 'percentual'
                                      ? `${b.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
                                      : `R$ ${b.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Total Consolidado */}
                      <div className="border-t-2 border-slate-300 pt-2 mt-2 flex justify-between items-center text-xs font-bold text-slate-900">
                        <span>Total Consolidado Fixo (Base + Adicional + Benefícios Fixos):</span>
                        <span className="font-mono text-sm">
                          R${' '}
                          {subtotalFixoGeral.toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                      {percentualBonusTotal > 0 && (
                        <div className="text-right text-[11px] text-slate-600 font-mono">
                          +{' '}
                          {percentualBonusTotal.toLocaleString('pt-BR', {
                            maximumFractionDigits: 2,
                          })}
                          % em metas / bonificações variáveis
                        </div>
                      )}

                      {/* Informações adicionais da CCT do sindicato selecionado (VR diário / dom e feriados) */}
                      {(() => {
                        const sindResumo = sindicatos.find(
                          (s) => s.id === politicaEdicao?.sindicato_id,
                        )
                        if (!sindResumo) return null
                        return (
                          <div className="border-t border-slate-200 pt-2 mt-2 text-[11px] text-slate-600 space-y-0.5">
                            <span className="font-semibold text-slate-700 block uppercase text-[10px]">
                              Parâmetros da Convenção Coletiva ({sindResumo.nome})
                            </span>
                            <div>
                              • Cesta Básica:{' '}
                              {Number(sindResumo.cesta_basica_valor || 0) > 0
                                ? `R$ ${Number(sindResumo.cesta_basica_valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / mês`
                                : 'Não estipulada'}
                            </div>
                            <div>
                              • VR Diário:{' '}
                              {Number(sindResumo.vr_valor_diario || 0) > 0
                                ? `R$ ${Number(sindResumo.vr_valor_diario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} por dia trabalhado (dias de folga não recebem VR)`
                                : 'Não estipulado'}
                            </div>
                            {sindResumo.vr_diferenciado_dom_fer && (
                              <div className="text-amber-900">
                                • VR Domingos / Feriados: R${' '}
                                {Number(sindResumo.vr_valor_dom_fer || 0).toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })}{' '}
                                por dia trabalhado
                                {sindResumo.vr_regras_especificas
                                  ? ` (${sindResumo.vr_regras_especificas})`
                                  : ''}
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                )
              })()}

            {/* Registro da Alteração e Vigência (Sem fim de vigência, com data da última alteração e registro) */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Data de Início da Vigência *
                  </Label>
                  <Input
                    type="date"
                    required
                    value={
                      politicaEdicao?.vigencia_inicio
                        ? politicaEdicao.vigencia_inicio.slice(0, 10)
                        : ''
                    }
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev ? { ...prev, vigencia_inicio: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    Data e Registro da Última Alteração
                  </Label>
                  <div className="mt-1 p-2 bg-white rounded border border-slate-200 text-xs text-slate-700">
                    <div className="font-mono text-[11px] text-slate-900 font-semibold">
                      {politicaEdicao?.ultima_alteracao_data
                        ? formatarDataBR(politicaEdicao.ultima_alteracao_data)
                        : 'Nova alteração será gravada agora'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {politicaEdicao?.expand?.ultima_alteracao_usuario_id?.name ||
                        politicaEdicao?.expand?.ultima_alteracao_usuario_id?.email ||
                        'Usuário logado atual'}
                      {politicaEdicao?.ultima_alteracao_resumo
                        ? ` — ${politicaEdicao.ultima_alteracao_resumo}`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>

              {/* Campo para o RH descrever o que mudou nesta alteração */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Motivo / Descrição do que mudou nesta alteração (Auditoria)
                </Label>
                <Input
                  placeholder="Ex: Atualização dos pisos salariais; inclusão de meta premium; ajuste de bônus PE..."
                  value={descricaoAlteracao}
                  onChange={(e) => setDescricaoAlteracao(e.target.value)}
                  className="text-xs mt-1 bg-white"
                />
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Ficará salvo no registro permanente da política e na trilha de auditoria do RH.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-slate-200">
                <input
                  type="checkbox"
                  id="pol_ativo"
                  checked={politicaEdicao?.ativo !== false}
                  onChange={(e) =>
                    setPoliticaEdicao((prev) =>
                      prev ? { ...prev, ativo: e.target.checked } : null,
                    )
                  }
                  className="rounded border-slate-300 text-amber-600"
                />
                <label htmlFor="pol_ativo" className="text-xs text-slate-700 cursor-pointer">
                  Política ativa e vigente para este perfil
                </label>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalPoliticaAberto(false)}
                disabled={salvandoPolitica}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoPolitica}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvandoPolitica ? 'Salvando...' : 'Salvar Política da Loja'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL BENEFÍCIOS DA POLÍTICA — CATÁLOGO COMPLETO COM TODAS AS OPÇÕES */}
      <Dialog open={modalBeneficiosAberto} onOpenChange={setModalBeneficiosAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center justify-between text-slate-900">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-amber-600" />
                <span>
                  BENEFÍCIOS: {politicaSelecionada?.perfil_nome} —{' '}
                  {politicaSelecionada?.expand?.loja_id?.codigo || 'Loja'}
                </span>
              </div>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione quais benefícios do catálogo entram na política desta loja e perfil. Um
              funcionário pode ter múltiplos benefícios simultâneos (ex: cesta básica, lanche, aux.
              combustível, cartão alimentação). Edite o valor em R$ ou % diretamente em cada item.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarBeneficiosCatalogo} className="space-y-4 py-2">
            {loadingBeneficios ? (
              <p className="text-xs text-slate-500 text-center py-6">
                Carregando catálogo de benefícios...
              </p>
            ) : beneficiosTipos.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded border border-dashed border-slate-200">
                <p className="text-xs text-slate-600 font-medium">
                  Nenhum tipo de benefício cadastrado no catálogo.
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Cadastre itens na aba "Tipos de Benefício" primeiro.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide flex items-center justify-between">
                  <span>Todas as opções cadastradas no catálogo:</span>
                  <span className="text-slate-500 font-normal">
                    {Object.values(beneficiosCatalogoForm).filter((v) => v.selecionado).length} de{' '}
                    {beneficiosTipos.length} selecionado(s)
                  </span>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden bg-white">
                  {(() => {
                    const lojaSel =
                      politicaSelecionada?.expand?.loja_id ||
                      lojas.find((l) => l.id === politicaSelecionada?.loja_id)
                    const ehSinhoresSel = isLojaSinhores(lojaSel?.codigo, lojaSel?.nome)

                    return beneficiosTipos.map((bt) => {
                      const itemForm = beneficiosCatalogoForm[bt.id] || {
                        selecionado: false,
                        tipo_valor: 'moeda',
                        valor_padrao: 0,
                        percentual_padrao: 0,
                        regra_customizada: '',
                      }
                      const ehPercentual = itemForm.tipo_valor === 'percentual'
                      const ehCesta = bt.codigo === 'CESTA_BASICA'
                      const ehVr = bt.codigo === 'VR_DIARIO'
                      const ehObrigatorioSinhores = ehSinhoresSel && (ehCesta || ehVr)
                      const selecionadoEfetivo = ehObrigatorioSinhores || itemForm.selecionado

                      return (
                        <div
                          key={bt.id}
                          className={`p-3 transition-colors ${
                            selecionadoEfetivo ? 'bg-amber-50/40' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-start gap-2.5">
                              <input
                                type="checkbox"
                                id={`ben_chk_${bt.id}`}
                                checked={selecionadoEfetivo}
                                disabled={ehObrigatorioSinhores}
                                onChange={(e) => {
                                  if (ehObrigatorioSinhores) return
                                  handleAtualizarItemCatalogo(
                                    bt.id,
                                    'selecionado',
                                    e.target.checked,
                                  )
                                }}
                                className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-75 disabled:cursor-not-allowed"
                              />
                              <div>
                                <label
                                  htmlFor={`ben_chk_${bt.id}`}
                                  className="font-semibold text-slate-900 cursor-pointer flex items-center gap-1.5 text-xs"
                                >
                                  <span>
                                    {bt.codigo} - {bt.nome}
                                  </span>
                                  {/* Texto linear simples sem balão */}
                                  <span className="text-[11px] text-slate-500 font-normal">
                                    (
                                    {bt.incidencia === 'por_dentro'
                                      ? 'Por dentro do holerite'
                                      : 'Por fora do holerite'}
                                    )
                                  </span>
                                </label>
                                {bt.descricao && (
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    {bt.descricao}
                                  </p>
                                )}
                                {ehObrigatorioSinhores && (
                                  <p className="text-[11px] text-amber-800 font-medium mt-0.5">
                                    Obrigatório por convenção coletiva — sindicato SINHORES
                                    {ehVr &&
                                      ' (pago por dia trabalhado; dias de folga não recebem VR)'}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="text-[11px] text-slate-500 shrink-0 font-mono">
                              Base: {bt.tipo_calculo}
                            </div>
                          </div>

                          {/* Campos de configuração do benefício se estiver selecionado */}
                          {selecionadoEfetivo && (
                            <div className="mt-3 pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                              <div className="sm:col-span-3">
                                <Label className="text-[10px] text-slate-600">
                                  Tipo de Parâmetro
                                </Label>
                                <select
                                  value={itemForm.tipo_valor}
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      'tipo_valor',
                                      e.target.value as 'moeda' | 'percentual',
                                    )
                                  }
                                  className="w-full text-xs h-8 rounded border border-slate-300 bg-white px-2 text-slate-800 mt-0.5"
                                >
                                  <option value="moeda">Valor em R$ (Fixo)</option>
                                  <option value="percentual">Percentual em %</option>
                                </select>
                              </div>

                              <div className="sm:col-span-3">
                                <Label className="text-[10px] text-slate-600">
                                  {ehPercentual ? 'Percentual (%)' : 'Valor (R$)'}
                                </Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={
                                    ehPercentual
                                      ? (itemForm.percentual_padrao ?? '')
                                      : itemForm.valor_padrao ||
                                        (ehObrigatorioSinhores ? (ehCesta ? 371.8 : 23.5) : '')
                                  }
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      ehPercentual ? 'percentual_padrao' : 'valor_padrao',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="text-xs font-mono h-8 mt-0.5"
                                />
                              </div>

                              <div className="sm:col-span-6">
                                <Label className="text-[10px] text-slate-600">
                                  Regra Customizada / Observação
                                </Label>
                                <Input
                                  value={
                                    itemForm.regra_customizada ||
                                    (ehObrigatorioSinhores
                                      ? ehVr
                                        ? 'Pago por dia trabalhado (folgas não recebem VR) — CCT SINHORES'
                                        : 'Obrigatório por convenção coletiva — sindicato SINHORES'
                                      : '')
                                  }
                                  onChange={(e) =>
                                    handleAtualizarItemCatalogo(
                                      bt.id,
                                      'regra_customizada',
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Ex: Substitui VT; pago no cartão dia 20..."
                                  className="text-xs h-8 mt-0.5"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })
                  })()}
                </div>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalBeneficiosAberto(false)}
                disabled={salvandoBeneficiosCatalogo}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoBeneficiosCatalogo}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvandoBeneficiosCatalogo ? 'Salvando...' : 'Salvar Benefícios da Política'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL HISTÓRICO DE AUDITORIA E REGISTRO DA POLÍTICA */}
      <Dialog open={modalAuditoriaAberto} onOpenChange={setModalAuditoriaAberto}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <History className="w-4 h-4 text-amber-600" />
              Histórico de Alterações e Auditoria da Política
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registro completo de quem alterou e o que mudou nos parâmetros de{' '}
              <strong>{politicaAuditoria?.perfil_nome}</strong> (Loja{' '}
              {politicaAuditoria?.expand?.loja_id?.codigo}).
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 space-y-3">
            {/* Registro atual */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 text-xs">
              <div className="font-semibold text-slate-800 uppercase tracking-wide text-[10px]">
                Última Alteração Registrada
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                <div>
                  <strong>Data:</strong>{' '}
                  {politicaAuditoria?.ultima_alteracao_data
                    ? formatarDataBR(politicaAuditoria.ultima_alteracao_data)
                    : politicaAuditoria?.updated
                      ? formatarDataBR(politicaAuditoria.updated)
                      : '-'}
                </div>
                <div>
                  <strong>Quem alterou:</strong>{' '}
                  {politicaAuditoria?.expand?.ultima_alteracao_usuario_id?.name ||
                    politicaAuditoria?.expand?.ultima_alteracao_usuario_id?.email ||
                    'RH / Administrador'}
                </div>
                <div>
                  <strong>Seção:</strong> {politicaAuditoria?.ultima_alteracao_secao || 'Geral'}
                </div>
              </div>
              {politicaAuditoria?.ultima_alteracao_resumo && (
                <div className="mt-1.5 text-slate-600 italic">
                  "{politicaAuditoria.ultima_alteracao_resumo}"
                </div>
              )}
            </div>

            {/* Trilha de auditoria gravada na collection auditoria */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Trilha Completa de Eventos Auditados
              </div>
              {loadingAuditoria ? (
                <p className="text-xs text-slate-500 text-center py-4">Carregando eventos...</p>
              ) : historicoAuditoria.length === 0 ? (
                <div className="p-4 bg-slate-50 rounded border text-center text-xs text-slate-500">
                  Nenhum evento registrado ainda para esta política. As próximas alterações
                  aparecerão aqui.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded overflow-hidden">
                  {historicoAuditoria.map((aud) => (
                    <div key={aud.id} className="p-3 bg-white text-xs space-y-1">
                      <div className="flex items-center justify-between text-slate-800">
                        <span className="font-semibold font-mono">
                          {aud.acao} • {formatarDataBR(aud.created)}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {aud.expand?.usuario_id?.name ||
                            aud.expand?.usuario_id?.email ||
                            'Sistema'}
                        </span>
                      </div>
                      {aud.detalhes?.motivo && (
                        <p className="text-slate-600 text-[11px]">
                          <strong>Motivo/Resumo:</strong> {aud.detalhes.motivo}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setModalAuditoriaAberto(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO DE POLÍTICA */}
      <AlertDialog open={alertaExcluirAberto} onOpenChange={setAlertaExcluirAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900 text-sm font-bold">
              Confirmar Exclusão de Parâmetros de Política
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Deseja realmente remover os parâmetros de{' '}
              <strong>{politicaExcluir?.perfil_nome}</strong> para a loja{' '}
              <strong>{politicaExcluir?.expand?.loja_id?.codigo}</strong>? Esta ação será auditada
              na trilha do sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindo} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmarExclusao()
              }}
              disabled={excluindo}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindo ? 'Excluindo...' : 'Confirmar Exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default ParametrosLojaPerfilTab
