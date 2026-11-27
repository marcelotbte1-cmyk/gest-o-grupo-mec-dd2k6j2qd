import React, { useEffect, useState, useMemo, useCallback } from 'react'
import {
  FileText,
  Upload,
  Send,
  Download,
  CheckCircle2,
  Clock,
  Trash2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Search,
  PenLine,
  Undo2,
  MessageCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Loja, Colaborador } from '@/types'
import {
  type Holerite,
  type HoleriteStatus,
  competenciaPermite13o,
  listarHolerites,
  enviarHoleritesParaAssinatura,
  excluirHolerite,
  desfazerAssinaturaHolerite,
  getUrlArquivoHolerite,
  getUrlAssinaturaHolerite,
} from '@/services/holerites'
import {
  baixarHoleriteComAssinatura,
  formatarNomeDownloadHolerite,
} from '@/services/holeriteDownloadService'
import { normalizarNumeroWhatsApp } from '@/services/whatsappMetasHelper'
import { ModalImportarHolerites } from '@/components/rh/ModalImportarHolerites'
import { ModalAssinarHolerite } from '@/components/rh/ModalAssinarHolerite'

export function HoleritesPage() {
  const { user } = useAuth()
  const isRhOuAdmin = user?.perfil === 'Administrador' || user?.perfil === 'RH'
  // Funcionário e sessão PIN de colaborador (terminal Loja): apenas consulta do próprio holerite
  const modoFuncionario = !isRhOuAdmin
  const { toast } = useToast()

  const [lojas, setLojas] = useState<Loja[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojaSelecionada, setLojaSelecionada] = useState<string>('todas')

  // Competência padrão YYYY-MM (mês atual)
  const mesAtualStr = useMemo(() => {
    const d = new Date()
    const ano = d.getFullYear()
    const mes = String(d.getMonth() + 1).padStart(2, '0')
    return `${ano}-${mes}`
  }, [])

  // Funcionário/PIN começa com competência vazia = todas as competências; RH/Admin começa no mês atual
  const [competencia, setCompetencia] = useState<string>(modoFuncionario ? '' : mesAtualStr)
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [buscaTexto, setBuscaTexto] = useState<string>('')
  const [modoVisualizacao, setModoVisualizacao] = useState<'lista' | 'por_loja'>('por_loja')

  const [holerites, setHolerites] = useState<Holerite[]>([])
  const [lojasExpandidas, setLojasExpandidas] = useState<Record<string, boolean>>({})
  const [carregando, setCarregando] = useState<boolean>(true)
  const [selecionados, setSelecionados] = useState<string[]>([])
  const [enviandoLote, setEnviandoLote] = useState<boolean>(false)
  const [revertendoId, setRevertendoId] = useState<string | null>(null)

  // Verificar se usuário é RH ou Administrador
  const podeDesfazerAssinatura = useMemo(() => {
    return user?.perfil === 'Administrador' || user?.perfil === 'RH'
  }, [user?.perfil])

  // Modais
  const [modalImportarAberto, setModalImportarAberto] = useState<boolean>(false)
  const [modalAssinarAberto, setModalAssinarAberto] = useState<boolean>(false)
  const [holeriteParaAssinar, setHoleriteParaAssinar] = useState<Holerite | null>(null)

  // Carregar lojas e colaboradores
  const carregarDadosBase = useCallback(async () => {
    try {
      const [lojasRes, colabsRes] = await Promise.all([
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        pb.collection('colaboradores').getFullList<Colaborador>({
          sort: 'nome_completo',
          expand: 'cargo_id',
        }),
      ])
      setLojas(lojasRes)
      setColaboradores(colabsRes)

      // Se usuário for de loja específica, travar loja
      const lojaUser = user?.lojas?.[0]
      if (
        lojaUser &&
        user?.perfil !== 'Administrador' &&
        user?.perfil !== 'Financeiro' &&
        user?.perfil !== 'RH'
      ) {
        setLojaSelecionada(lojaUser)
      } else if (lojasRes.length > 0 && lojaSelecionada === 'todas') {
        // Deixar 'todas' para admin/RH ou primeira loja
      }
    } catch (err: any) {
      console.warn('Erro ao carregar lojas ou colaboradores:', err)
    }
  }, [user, lojaSelecionada])

  const carregarHolerites = useCallback(async () => {
    setCarregando(true)
    try {
      const dados = await listarHolerites({
        lojaId: lojaSelecionada !== 'todas' ? lojaSelecionada : undefined,
        competencia: competencia || undefined,
        status: statusFiltro !== 'todos' ? (statusFiltro as HoleriteStatus) : undefined,
      })
      setHolerites(dados)
      setSelecionados([])
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar holerites',
        description: err.message || 'Falha na consulta ao banco.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [lojaSelecionada, competencia, statusFiltro, toast])

  useEffect(() => {
    carregarDadosBase()
  }, [carregarDadosBase])

  useEffect(() => {
    carregarHolerites()
  }, [carregarHolerites])

  // Filtragem local por texto (nome ou CPF)
  const holeritesFiltrados = useMemo(() => {
    if (!buscaTexto.trim()) return holerites
    const q = buscaTexto.toLowerCase().trim()
    return holerites.filter((h) => {
      const nome = h.expand?.colaborador?.nome_completo?.toLowerCase() || ''
      const cpf = h.expand?.colaborador?.cpf?.replace(/\D/g, '') || ''
      const lojaNome = h.expand?.loja?.nome?.toLowerCase() || ''
      return nome.includes(q) || cpf.includes(q) || lojaNome.includes(q)
    })
  }, [holerites, buscaTexto])

  // Seleção múltipla
  const handleToggleSelecionarTodos = () => {
    const elegiveis = holeritesFiltrados.filter((h) => h.status !== 'assinado').map((h) => h.id)
    if (selecionados.length === elegiveis.length && elegiveis.length > 0) {
      setSelecionados([])
    } else {
      setSelecionados(elegiveis)
    }
  }

  const handleToggleItem = (id: string) => {
    setSelecionados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  // Disparo de envio em lote ou individual
  const handleDispararEnvio = async (ids: string[]) => {
    if (ids.length === 0) return
    if (!user?.id) {
      toast({
        title: 'Usuário não autenticado',
        description: 'Faça login novamente para realizar envios.',
        variant: 'destructive',
      })
      return
    }

    setEnviandoLote(true)
    try {
      const res = await enviarHoleritesParaAssinatura({
        holeriteIds: ids,
        usuarioId: user.id,
      })

      if (res.sucesso > 0) {
        toast({
          title: 'Envio para assinatura concluído',
          description: `${res.sucesso} holerite(s) enviados com sucesso.`,
        })
        carregarHolerites()
      }

      if (res.erros.length > 0) {
        toast({
          title: 'Alguns envios falharam',
          description: res.erros.slice(0, 3).join(' | '),
          variant: 'destructive',
        })
      }
    } finally {
      setEnviandoLote(false)
    }
  }

  const handleExcluir = async (holerite: Holerite) => {
    if (holerite.status === 'assinado') {
      toast({
        title: 'Operação não permitida',
        description: 'Holerite assinado é imutável e não pode ser excluído.',
        variant: 'destructive',
      })
      return
    }

    const confirmou = window.confirm(
      `Deseja realmente excluir o holerite de ${holerite.expand?.colaborador?.nome_completo || 'colaborador'}?`,
    )
    if (!confirmou || !user?.id) return

    try {
      await excluirHolerite(holerite.id, user.id)
      toast({
        title: 'Holerite excluído',
        description: 'O registro foi removido com sucesso.',
      })
      carregarHolerites()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir holerite',
        description: err.message || 'Falha ao excluir.',
        variant: 'destructive',
      })
    }
  }

  const handleDesfazerAssinatura = async (holerite: Holerite) => {
    if (holerite.status !== 'assinado') return
    if (!user?.id) {
      toast({
        title: 'Usuário não autenticado',
        description: 'Faça login novamente para realizar esta ação.',
        variant: 'destructive',
      })
      return
    }

    const nomeColab = holerite.expand?.colaborador?.nome_completo || 'colaborador'
    const confirmou = window.confirm(
      `Deseja realmente desfazer a assinatura do holerite de ${nomeColab} (competência ${holerite.competencia})?\n\nOs dados de assinatura serão limpos, o status voltará para "Aguardando assinatura" e o link de assinatura permanecerá o mesmo para novo preenchimento.`,
    )
    if (!confirmou) return

    setRevertendoId(holerite.id)
    try {
      await desfazerAssinaturaHolerite(holerite.id, user.id, user.name)
      toast({
        title: 'Assinatura desfeita',
        description: `O holerite de ${nomeColab} voltou para aguardando assinatura. O link original continua ativo.`,
      })
      await carregarHolerites()
    } catch (err: any) {
      toast({
        title: 'Erro ao desfazer assinatura',
        description: err.message || 'Falha na reversão da assinatura.',
        variant: 'destructive',
      })
    } finally {
      setRevertendoId(null)
    }
  }

  const copiarLinkAssinatura = (token?: string) => {
    if (!token) return
    const url = `${window.location.origin}/assinar-holerite/${token}`
    navigator.clipboard.writeText(url)
    toast({
      title: 'Link copiado para a área de transferência',
      description: url,
    })
  }

  // Enviar por WhatsApp: abre o WhatsApp Web do gestor (wa.me) com a mensagem
  // contendo nome, competência e link absoluto de assinatura. Não altera o holerite.
  const handleEnviarHoleriteWhatsApp = (holerite: Holerite) => {
    if (selecionados.length > 1) {
      toast({
        title: 'Envio em lote não disponível',
        description: 'Envie um holerite por vez — clique em Enviar por WhatsApp em cada linha.',
      })
      return
    }

    const token = holerite.token_assinatura
    if (!token) return

    const colab =
      holerite.expand?.colaborador || colaboradores.find((c) => c.id === holerite.colaborador)
    const nomeColab = colab?.nome_completo || 'Colaborador'
    const urlAssinatura = `${window.location.origin}/assinar-holerite/${token}`
    const mensagem = `Olá ${nomeColab}! Segue o link para assinatura eletrônica do seu holerite (competência ${holerite.competencia}) do Grupo MeC:\n\n${urlAssinatura}\n\nPor favor, confira os dados e assine eletronicamente.`
    const encoded = encodeURIComponent(mensagem)

    const numero = normalizarNumeroWhatsApp(colab?.celular || '')

    if (numero.valido && numero.waPhone) {
      window.open(
        `https://wa.me/${numero.waPhone}?text=${encoded}`,
        '_blank',
        'noopener,noreferrer',
      )
    } else {
      window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer')
      toast({
        title: 'Colaborador sem celular cadastrado — selecione o contato manualmente',
        description: 'O WhatsApp foi aberto com a mensagem pronta, sem número preenchido.',
      })
    }
  }

  // Contadores para resumo linear
  const totalGeral = holeritesFiltrados.length
  const totalImportados = holeritesFiltrados.filter((h) => h.status === 'importado').length
  const totalAguardando = holeritesFiltrados.filter(
    (h) => h.status === 'aguardando_assinatura',
  ).length
  const totalAssinados = holeritesFiltrados.filter((h) => h.status === 'assinado').length

  const lojaDestinoParaImportar = lojaSelecionada !== 'todas' ? lojaSelecionada : lojas[0]?.id || ''

  return (
    <div className="space-y-4 p-4 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-slate-700" />
            Holerites e Demonstrativos de Pagamento
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {modoFuncionario
              ? 'Consulta dos seus holerites e demonstrativos de pagamento, com download do PDF.'
              : 'Gestão, importação em lote, envio para assinatura eletrônica via IP e arquivamento por loja e competência.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={carregarHolerites}
            disabled={carregando}
            className="text-xs h-8"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          {!modoFuncionario && (
            <Button
              size="sm"
              onClick={() => setModalImportarAberto(true)}
              className="text-xs h-8 bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Upload className="w-3.5 h-3.5 mr-1.5" />
              Importar holerites
            </Button>
          )}
        </div>
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {/* Filtro Loja */}
            <div>
              <Label className="text-xs font-medium text-slate-600">Loja</Label>
              <Select value={lojaSelecionada} onValueChange={setLojaSelecionada}>
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue placeholder="Todas as lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as lojas</SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo ? `${l.codigo} - ${l.nome}` : l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Filtro Competência */}
            <div>
              <Label className="text-xs font-medium text-slate-600">Competência (mês/ano)</Label>
              <Input
                type="month"
                value={competencia}
                onChange={(e) => setCompetencia(e.target.value)}
                className="mt-1 h-8 text-xs font-mono"
              />
              {competenciaPermite13o(competencia) && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Competência de 13º: admite até 3 holerites por colaborador (salário, adiantamento
                  e 13º, integral ou adiantamento de 13º) — cada importação cria um novo registro.
                </p>
              )}
            </div>

            {/* Filtro Status */}
            <div>
              <Label className="text-xs font-medium text-slate-600">Status</Label>
              <Select value={statusFiltro} onValueChange={setStatusFiltro}>
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue placeholder="Todos os status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os status</SelectItem>
                  <SelectItem value="importado">Importado</SelectItem>
                  <SelectItem value="aguardando_assinatura">Aguardando assinatura</SelectItem>
                  <SelectItem value="assinado">Assinado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Busca textual */}
            <div>
              <Label className="text-xs font-medium text-slate-600">
                Buscar colaborador ou CPF
              </Label>
              <div className="relative mt-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  value={buscaTexto}
                  onChange={(e) => setBuscaTexto(e.target.value)}
                  placeholder="Nome ou CPF..."
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Resumo linear sem badges e alternador de visualização */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 border-b pb-2">
        <div className="flex items-center gap-4">
          <span>
            Total: <strong className="text-slate-900 font-semibold">{totalGeral}</strong>
          </span>
          <span>•</span>
          <span>
            Importados: <strong className="text-slate-900 font-semibold">{totalImportados}</strong>
          </span>
          <span>•</span>
          <span>
            Aguardando assinatura:{' '}
            <strong className="text-slate-900 font-semibold">{totalAguardando}</strong>
          </span>
          <span>•</span>
          <span>
            Assinados: <strong className="text-slate-900 font-semibold">{totalAssinados}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Alternador de visualização: agrupado por loja vs lista corrida (funcionário não usa) */}
          {!modoFuncionario && (
            <div className="flex items-center border rounded-md p-0.5 bg-slate-50 text-[11px]">
              <button
                type="button"
                onClick={() => setModoVisualizacao('por_loja')}
                className={`px-2.5 py-1 rounded transition-colors ${
                  modoVisualizacao === 'por_loja'
                    ? 'bg-white shadow-xs font-semibold text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Agrupado por Loja Atuante
              </button>
              <button
                type="button"
                onClick={() => setModoVisualizacao('lista')}
                className={`px-2.5 py-1 rounded transition-colors ${
                  modoVisualizacao === 'lista'
                    ? 'bg-white shadow-xs font-semibold text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lista Corrida
              </button>
            </div>
          )}

          {!modoFuncionario && selecionados.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-slate-800 font-medium">
                {selecionados.length} selecionado(s)
              </span>
              <Button
                size="sm"
                onClick={() => handleDispararEnvio(selecionados)}
                disabled={enviandoLote}
                className="text-xs h-7 bg-slate-900 hover:bg-slate-800 text-white"
              >
                <Send className="w-3 h-3 mr-1" />
                Enviar selecionados
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Visão Agrupada por Loja Atuante */}
      {modoVisualizacao === 'por_loja' ? (
        <div className="space-y-3">
          {carregando ? (
            <Card className="border-slate-200 p-8 text-center text-xs text-slate-400">
              Carregando holerites por loja atuante...
            </Card>
          ) : holeritesFiltrados.length === 0 ? (
            <Card className="border-slate-200 p-8 text-center text-xs text-slate-500">
              Nenhum holerite encontrado para os filtros selecionados.
            </Card>
          ) : (
            (() => {
              // Agrupar por loja atuante
              const gruposMap = new Map<
                string,
                { lojaNome: string; codigo: string; itens: Holerite[] }
              >()

              for (const h of holeritesFiltrados) {
                const lojaId = h.loja || 'sem_loja'
                const lojaObj = h.expand?.loja || lojas.find((l) => l.id === lojaId)
                const codigo = lojaObj?.codigo || (lojaId === 'sem_loja' ? 'SEM LOJA' : '')
                const lojaNome =
                  lojaId === 'sem_loja'
                    ? 'Pendente de Atribuição de Loja'
                    : lojaObj?.codigo
                      ? `${lojaObj.codigo} — ${lojaObj.nome}`
                      : lojaObj?.nome || 'Loja Desconhecida'

                if (!gruposMap.has(lojaId)) {
                  gruposMap.set(lojaId, { lojaNome, codigo, itens: [] })
                }
                gruposMap.get(lojaId)!.itens.push(h)
              }

              const getOrdemLoja = (id: string, codigo: string, nome: string): number => {
                if (id === 'sem_loja') return 9999
                const upperCodigo = (codigo || '').toUpperCase()
                const upperNome = (nome || '').toUpperCase()
                // L01 a L11 -> extrair número
                const matchL = upperCodigo.match(/^L0?(\d+)/) || upperNome.match(/^L0?(\d+)/)
                if (matchL) {
                  return parseInt(matchL[1], 10)
                }
                // CANAIS logo após L11 (ou ordem 100)
                if (id === 'lasdb60j4uujslt' || upperNome.includes('CANAIS')) {
                  return 100
                }
                // RETAGUARDA após Canais (ou ordem 200)
                if (id === 'bu6xg2jtq1br3x6' || upperNome.includes('RETAGUARDA')) {
                  return 200
                }
                return 500
              }

              const gruposOrdenados = Array.from(gruposMap.entries()).sort(
                ([idA, gA], [idB, gB]) => {
                  const ordemA = getOrdemLoja(idA, gA.codigo, gA.lojaNome)
                  const ordemB = getOrdemLoja(idB, gB.codigo, gB.lojaNome)
                  if (ordemA !== ordemB) {
                    return ordemA - ordemB
                  }
                  return (
                    gA.codigo.localeCompare(gB.codigo) || gA.lojaNome.localeCompare(gB.lojaNome)
                  )
                },
              )

              return gruposOrdenados.map(([lojaId, grupo]) => {
                const isAberta = lojasExpandidas[lojaId] !== false // padrão aberta
                const totalGrupo = grupo.itens.length
                const importadosGrupo = grupo.itens.filter((h) => h.status === 'importado').length
                const aguardandoGrupo = grupo.itens.filter(
                  (h) => h.status === 'aguardando_assinatura',
                ).length
                const assinadosGrupo = grupo.itens.filter((h) => h.status === 'assinado').length
                const elegiveisGrupo = grupo.itens
                  .filter((h) => h.status !== 'assinado')
                  .map((h) => h.id)
                const todosElegiveisSelecionados =
                  elegiveisGrupo.length > 0 &&
                  elegiveisGrupo.every((id) => selecionados.includes(id))

                const toggleGrupoSelecao = () => {
                  if (todosElegiveisSelecionados) {
                    setSelecionados((prev) => prev.filter((id) => !elegiveisGrupo.includes(id)))
                  } else {
                    setSelecionados((prev) => Array.from(new Set([...prev, ...elegiveisGrupo])))
                  }
                }

                return (
                  <Card key={lojaId} className="border-slate-200 overflow-hidden">
                    <div className="bg-slate-50/80 px-3 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setLojasExpandidas((prev) => ({ ...prev, [lojaId]: !isAberta }))
                          }
                          className="font-semibold text-slate-900 hover:text-slate-700 flex items-center gap-1.5"
                        >
                          <span>{isAberta ? '▼' : '►'}</span>
                          <span>{grupo.lojaNome}</span>
                        </button>
                        <span className="text-slate-500 font-mono text-[11px]">
                          ({totalGrupo} {totalGrupo === 1 ? 'colaborador' : 'colaboradores'})
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-600">
                        <span>
                          Importados: <strong className="text-slate-800">{importadosGrupo}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Aguardando: <strong className="text-slate-800">{aguardandoGrupo}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Assinados: <strong className="text-slate-800">{assinadosGrupo}</strong>
                        </span>

                        {elegiveisGrupo.length > 0 && !modoFuncionario && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={toggleGrupoSelecao}
                            className="h-6 text-[11px] px-2 text-slate-700 hover:text-slate-900 border"
                          >
                            {todosElegiveisSelecionados ? 'Desmarcar loja' : 'Selecionar loja'}
                          </Button>
                        )}
                      </div>
                    </div>

                    {isAberta && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-700">
                          <thead className="bg-white border-b text-[10px] uppercase tracking-wider text-slate-500 font-medium">
                            <tr>
                              <th className="p-2 w-10 text-center">Sel</th>
                              <th className="p-2">Colaborador</th>
                              <th className="p-2">CPF</th>
                              <th className="p-2">Competência</th>
                              <th className="p-2">Status</th>
                              <th className="p-2">Enviado em</th>
                              <th className="p-2">Assinado em</th>
                              <th className="p-2 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {grupo.itens.map((h) => {
                              const arquivoUrl = getUrlArquivoHolerite(h)
                              const assinaturaUrl = getUrlAssinaturaHolerite(h)
                              const isAssinado = h.status === 'assinado'
                              const isAguardando = h.status === 'aguardando_assinatura'
                              const isImportado = h.status === 'importado'

                              return (
                                <tr key={h.id} className="hover:bg-slate-50/80 transition-colors">
                                  <td className="p-2 text-center">
                                    {!isAssinado && !modoFuncionario ? (
                                      <input
                                        type="checkbox"
                                        checked={selecionados.includes(h.id)}
                                        onChange={() => handleToggleItem(h.id)}
                                        className="rounded border-slate-300"
                                      />
                                    ) : (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mx-auto" />
                                    )}
                                  </td>
                                  <td className="p-2 font-medium text-slate-900">
                                    {h.expand?.colaborador?.nome_completo ||
                                      'Colaborador não identificado (atribuição manual)'}
                                  </td>
                                  <td className="p-2 font-mono text-slate-600 text-[11px]">
                                    {h.expand?.colaborador?.cpf || h.assinatura_cpf || '—'}
                                  </td>
                                  <td className="p-2 font-mono text-slate-800">{h.competencia}</td>
                                  <td className="p-2">
                                    {isAssinado && (
                                      <span className="text-emerald-700 font-medium">Assinado</span>
                                    )}
                                    {isAguardando && (
                                      <span className="text-amber-700 font-medium">
                                        Aguardando assinatura
                                      </span>
                                    )}
                                    {isImportado && (
                                      <span className="text-slate-600 font-medium">Importado</span>
                                    )}
                                  </td>
                                  <td className="p-2 font-mono text-[11px] text-slate-500">
                                    {h.enviado_em
                                      ? new Date(h.enviado_em).toLocaleDateString('pt-BR')
                                      : '—'}
                                  </td>
                                  <td className="p-2 font-mono text-[11px] text-slate-500">
                                    {h.assinado_em
                                      ? new Date(h.assinado_em).toLocaleString('pt-BR')
                                      : '—'}
                                  </td>
                                  <td className="p-2 text-right space-x-1 whitespace-nowrap">
                                    {arquivoUrl && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                          baixarHoleriteComAssinatura({
                                            holerite: h,
                                            colaborador: h.expand?.colaborador,
                                            arquivoUrl,
                                            assinaturaUrl,
                                          })
                                        }
                                        className="h-7 w-7 p-0 text-slate-600 hover:text-slate-900"
                                        title={`Baixar ${formatarNomeDownloadHolerite(h, h.expand?.colaborador)}`}
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </Button>
                                    )}

                                    {/* Desfazer assinatura (RH/Admin para holerites assinados) */}
                                    {isAssinado && podeDesfazerAssinatura && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleDesfazerAssinatura(h)}
                                        disabled={revertendoId === h.id}
                                        className="h-7 px-2 text-[11px] text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                                        title="Desfazer assinatura e permitir novo preenchimento mantendo o link"
                                      >
                                        <Undo2
                                          className={`w-3 h-3 mr-1 ${revertendoId === h.id ? 'animate-spin' : ''}`}
                                        />
                                        Desfazer assinatura
                                      </Button>
                                    )}

                                    {h.token_assinatura && !isAssinado && !modoFuncionario && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => copiarLinkAssinatura(h.token_assinatura)}
                                        className="h-7 px-1.5 text-[11px] text-slate-600 hover:text-slate-900"
                                        title="Copiar link"
                                      >
                                        <ExternalLink className="w-3 h-3 mr-1" />
                                        Link
                                      </Button>
                                    )}

                                    {h.token_assinatura && !isAssinado && !modoFuncionario && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleEnviarHoleriteWhatsApp(h)}
                                        disabled={enviandoLote}
                                        className="h-7 px-2 text-[11px] text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50"
                                        title="Enviar link de assinatura por WhatsApp"
                                      >
                                        <MessageCircle className="w-3 h-3 mr-1" />
                                        WhatsApp
                                      </Button>
                                    )}

                                    {!isAssinado && !modoFuncionario && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                          setHoleriteParaAssinar(h)
                                          setModalAssinarAberto(true)
                                        }}
                                        className="h-7 px-2 text-[11px] text-slate-700 hover:text-slate-900"
                                      >
                                        <PenLine className="w-3 h-3 mr-1" />
                                        Assinar
                                      </Button>
                                    )}

                                    {!isAssinado && !modoFuncionario && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleDispararEnvio([h.id])}
                                        disabled={enviandoLote}
                                        className="h-7 px-2 text-[11px] text-slate-700 hover:text-slate-900"
                                      >
                                        <Send className="w-3 h-3 mr-1" />
                                        {isAguardando ? 'Reenviar' : 'Enviar'}
                                      </Button>
                                    )}

                                    {!isAssinado && !modoFuncionario && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleExcluir(h)}
                                        className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                                        title="Excluir holerite"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </Button>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                )
              })
            })()
          )}
        </div>
      ) : (
        /* Listagem linear sem badges */
        <Card className="border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 border-b text-[11px] uppercase tracking-wider text-slate-600 font-medium">
                <tr>
                  {!modoFuncionario && (
                    <th className="p-2.5 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          selecionados.length > 0 &&
                          selecionados.length ===
                            holeritesFiltrados.filter((h) => h.status !== 'assinado').length
                        }
                        onChange={handleToggleSelecionarTodos}
                        className="rounded border-slate-300"
                        title="Selecionar todos os não assinados"
                      />
                    </th>
                  )}
                  <th className="p-2.5">Competência</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Enviado em</th>
                  <th className="p-2.5">Assinado em</th>
                  <th className="p-2.5">IP da Assinatura</th>
                  <th className="p-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carregando ? (
                  <tr>
                    <td colSpan={9} className="p-6 text-center text-slate-400">
                      Carregando holerites...
                    </td>
                  </tr>
                ) : holeritesFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      Nenhum holerite encontrado para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  holeritesFiltrados.map((h) => {
                    const arquivoUrl = getUrlArquivoHolerite(h)
                    const assinaturaUrl = getUrlAssinaturaHolerite(h)
                    const isAssinado = h.status === 'assinado'
                    const isAguardando = h.status === 'aguardando_assinatura'
                    const isImportado = h.status === 'importado'

                    return (
                      <tr key={h.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Checkbox */}
                        <td className="p-2.5 text-center">
                          {!isAssinado && !modoFuncionario ? (
                            <input
                              type="checkbox"
                              checked={selecionados.includes(h.id)}
                              onChange={() => handleToggleItem(h.id)}
                              className="rounded border-slate-300"
                            />
                          ) : (
                            <span title="Holerite assinado e arquivado" className="inline-block">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" />
                            </span>
                          )}
                        </td>

                        {/* Colaborador */}
                        <td className="p-2.5">
                          <div className="font-medium text-slate-900">
                            {h.expand?.colaborador?.nome_completo || 'Colaborador não identificado'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            CPF: {h.expand?.colaborador?.cpf || h.assinatura_cpf || 'Não informado'}
                          </div>
                        </td>

                        {/* Loja */}
                        <td className="p-2.5 text-slate-700">
                          {h.expand?.loja?.codigo || h.expand?.loja?.nome || 'Loja'}
                        </td>

                        {/* Competência */}
                        <td className="p-2.5 font-mono text-slate-800">{h.competencia}</td>

                        {/* Status - Texto linear sem badges */}
                        <td className="p-2.5">
                          {isAssinado && (
                            <span className="text-emerald-700 font-medium">Assinado</span>
                          )}
                          {isAguardando && (
                            <span className="text-amber-700 font-medium">
                              Aguardando assinatura
                            </span>
                          )}
                          {isImportado && (
                            <span className="text-slate-600 font-medium">Importado</span>
                          )}
                        </td>

                        {/* Enviado em */}
                        <td className="p-2.5 text-slate-600 font-mono text-[11px]">
                          {h.enviado_em ? new Date(h.enviado_em).toLocaleDateString('pt-BR') : '—'}
                        </td>

                        {/* Assinado em */}
                        <td className="p-2.5 text-slate-600 font-mono text-[11px]">
                          {h.assinado_em ? new Date(h.assinado_em).toLocaleString('pt-BR') : '—'}
                        </td>

                        {/* IP de assinatura */}
                        <td className="p-2.5 text-slate-600 font-mono text-[11px]">
                          {h.ip_assinatura || '—'}
                        </td>

                        {/* Ações */}
                        <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                          {/* Baixar PDF */}
                          {arquivoUrl && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                baixarHoleriteComAssinatura({
                                  holerite: h,
                                  colaborador: h.expand?.colaborador,
                                  arquivoUrl,
                                  assinaturaUrl,
                                })
                              }
                              className="h-7 w-7 p-0 text-slate-600 hover:text-slate-900"
                              title={`Baixar ${formatarNomeDownloadHolerite(h, h.expand?.colaborador)}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          )}

                          {/* Visualizar imagem da assinatura se existir */}
                          {assinaturaUrl && (
                            <Button
                              variant="ghost"
                              size="sm"
                              asChild
                              className="h-7 w-7 p-0 text-emerald-700 hover:text-emerald-900"
                              title="Ver rubrica/assinatura capturada"
                            >
                              <a href={assinaturaUrl} target="_blank" rel="noopener noreferrer">
                                <ShieldCheck className="w-3.5 h-3.5" />
                              </a>
                            </Button>
                          )}

                          {/* Desfazer assinatura (RH/Admin para holerites assinados) */}
                          {isAssinado && podeDesfazerAssinatura && !modoFuncionario && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDesfazerAssinatura(h)}
                              disabled={revertendoId === h.id}
                              className="h-7 px-2 text-[11px] text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                              title="Desfazer assinatura e permitir novo preenchimento mantendo o link"
                            >
                              <Undo2
                                className={`w-3 h-3 mr-1 ${revertendoId === h.id ? 'animate-spin' : ''}`}
                              />
                              Desfazer assinatura
                            </Button>
                          )}

                          {/* Copiar link público de assinatura */}
                          {h.token_assinatura && !isAssinado && !modoFuncionario && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => copiarLinkAssinatura(h.token_assinatura)}
                              className="h-7 px-1.5 text-[11px] text-slate-600 hover:text-slate-900"
                              title="Copiar link de assinatura para enviar pelo celular"
                            >
                              <ExternalLink className="w-3 h-3 mr-1" />
                              Link
                            </Button>
                          )}

                          {/* Enviar por WhatsApp (wa.me com celular do cadastro) */}
                          {h.token_assinatura && !isAssinado && !modoFuncionario && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEnviarHoleriteWhatsApp(h)}
                              disabled={enviandoLote}
                              className="h-7 px-2 text-[11px] text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50"
                              title="Enviar link de assinatura por WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3 mr-1" />
                              WhatsApp
                            </Button>
                          )}

                          {/* Ação assinar na tela */}
                          {!isAssinado && !modoFuncionario && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setHoleriteParaAssinar(h)
                                setModalAssinarAberto(true)
                              }}
                              className="h-7 px-2 text-[11px] text-slate-700 hover:text-slate-900"
                              title="Assinar eletronicamente agora"
                            >
                              <PenLine className="w-3 h-3 mr-1" />
                              Assinar
                            </Button>
                          )}

                          {/* Enviar / Reenviar para assinatura */}
                          {!isAssinado && !modoFuncionario && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDispararEnvio([h.id])}
                              disabled={enviandoLote}
                              className="h-7 px-2 text-[11px] text-slate-700 hover:text-slate-900"
                              title={isAguardando ? 'Reenviar link' : 'Enviar para assinatura'}
                            >
                              <Send className="w-3 h-3 mr-1" />
                              {isAguardando ? 'Reenviar' : 'Enviar'}
                            </Button>
                          )}

                          {/* Excluir (apenas se não assinado) */}
                          {!isAssinado && !modoFuncionario && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleExcluir(h)}
                              className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                              title="Excluir holerite"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal de Importação em Lote */}
      <ModalImportarHolerites
        aberto={modalImportarAberto}
        onClose={() => setModalImportarAberto(false)}
        lojaSelecionadaId={lojaDestinoParaImportar}
        lojas={lojas}
        competencia={competencia}
        colaboradoresLoja={colaboradores}
        usuarioId={user?.id || ''}
        onImportadoSucesso={carregarHolerites}
      />

      {/* Modal de Assinatura Eletrônica pelo Gestor/RH */}
      <ModalAssinarHolerite
        aberto={modalAssinarAberto}
        onClose={() => {
          setModalAssinarAberto(false)
          setHoleriteParaAssinar(null)
        }}
        holerite={holeriteParaAssinar}
        onAssinadoSucesso={carregarHolerites}
      />
    </div>
  )
}
export default HoleritesPage
