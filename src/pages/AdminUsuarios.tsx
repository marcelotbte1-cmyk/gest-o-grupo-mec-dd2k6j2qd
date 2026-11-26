import React, { useEffect, useState, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  Users,
  Shield,
  Plus,
  Trash2,
  Edit2,
  Save,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  Check,
  UserCheck,
  UserX,
  Search,
  KeyRound,
} from 'lucide-react'
import {
  redefinirSenhaUsuario,
  criarUsuarioAdmin,
  atualizarUsuarioAdmin,
  listarLojasDoUsuario,
  excluirUsuarioAdmin,
} from '@/services/usuarios'
import {
  registrarSenhaInicial,
  obterSenhaInicialVisivel,
  podarSenhasTrocadas,
} from '@/services/senhasIniciais'
import { gerarPdfUsuariosEPermissoes, baixarPdf } from '@/pages/adminUsuariosPdf'
import { Download } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Loja } from '@/types'
import {
  type SubmoduloPermissao,
  type AcoesPermissao,
  type MatrizPermissoes,
  type PerfilInfo,
  GRUPOS_NAVEGACAO_ORDEM,
  SUBMODULOS_CONFIG,
  PERFIS_LISTA,
  getPerfisCustomizados,
  salvarPerfisCustomizados,
  getPerfisBaseExcluidos,
  salvarPerfisBaseExcluidos,
  getPerfisBaseEdicoes,
  salvarPerfisBaseEdicoes,
  getMatrizPermissoes,
  salvarMatrizPermissoes,
  normalizarPerfil,
  ehPerfilLojaOuGerente,
} from '@/lib/permissoes'
import { registrarAuditoriaAdmin } from '@/services/usuarios'
import {
  listarPerfisPersonalizados,
  salvarLojasVinculadasPerfil,
  renomearPerfilPersonalizado,
  removerRegistroPerfilPersonalizado,
  aplicarLojasPerfilAosUsuarios,
} from '@/services/perfisPersonalizadosVinculos'
import {
  carregarMatrizPerfilPermissoes,
  gravarDiferencasMatriz,
  renomearPerfilNaMatriz,
  removerPerfilDaMatriz,
  inicializarPerfilNaMatriz,
} from '@/services/perfilPermissoesService'

function criarSubmodulosZerados(): Record<SubmoduloPermissao, AcoesPermissao> {
  const result = {} as Record<SubmoduloPermissao, AcoesPermissao>
  for (const s of SUBMODULOS_CONFIG) {
    result[s.id] = { visualizar: false, criar: false, editar: false, excluir: false }
  }
  return result
}

/**
 * Parte 2 — os 7 módulos do menu de perfil de loja/gerente cuja visibilidade
 * depende de can(modulo,'visualizar') na matriz. Mesma lista usada pelo gate
 * do menu lateral em Layout.tsx (fechamentos, historico_fechamentos, caixinha,
 * metas, ponto, holerites, manutencao).
 */
const MODULOS_MENU_LOJA: { id: SubmoduloPermissao; nome: string }[] = [
  { id: 'fechamentos', nome: 'Fechamento Diário' },
  { id: 'historico_fechamentos', nome: 'Histórico de Fechamentos' },
  { id: 'caixinha', nome: 'Caixinha' },
  { id: 'metas', nome: 'Metas' },
  { id: 'ponto', nome: 'Folha de Ponto' },
  { id: 'holerites', nome: 'Holerite' },
  { id: 'manutencao', nome: 'Manutenção' },
]

interface UserItem {
  id: string
  name: string
  email: string
  perfil: string
  ativo: boolean
  trocar_senha_proximo_login?: boolean
  created: string
}

export const AdminUsuarios: React.FC = () => {
  const { user: currentUser, atualizarMatrizPermissoes } = useAuth()
  const { toast } = useToast()

  // Estados principais
  const [loading, setLoading] = useState(true)
  const [salvandoMatriz, setSalvandoMatriz] = useState(false)
  const [usuarios, setUsuarios] = useState<UserItem[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [buscaUsuario, setBuscaUsuario] = useState('')
  const [filtroPerfilUsuario, setFiltroPerfilUsuario] = useState<string>('todos')

  // Perfis customizados e todos os perfis
  const [perfisCustomizados, setPerfisCustomizados] = useState<PerfilInfo[]>([])
  const [perfisBaseExcluidos, setPerfisBaseExcluidos] = useState<string[]>([])
  const [perfisBaseEdicoes, setPerfisBaseEdicoes] = useState<Record<string, Partial<PerfilInfo>>>(
    {},
  )

  // Matriz de permissões em edição
  const [matriz, setMatriz] = useState<MatrizPermissoes>({})
  const [matrizOriginal, setMatrizOriginal] = useState<MatrizPermissoes>({})
  const [perfilAtivoAba, setPerfilAtivoAba] = useState<string>('Financeiro')

  // Modais de Perfil (Criar, Renomear, Excluir)
  const [modalNovoPerfilAberto, setModalNovoPerfilAberto] = useState(false)
  const [nomeNovoPerfil, setNomeNovoPerfil] = useState('')
  const [descNovoPerfil, setDescNovoPerfil] = useState('')
  const [lojasNovoPerfilIds, setLojasNovoPerfilIds] = useState<string[]>([])

  const [modalEditarPerfilAberto, setModalEditarPerfilAberto] = useState(false)
  const [perfilEmEdicao, setPerfilEmEdicao] = useState<PerfilInfo | null>(null)
  const [novoNomePerfil, setNovoNomePerfil] = useState('')
  const [novaDescPerfil, setNovaDescPerfil] = useState('')
  const [permissoesLojaEmEdicao, setPermissoesLojaEmEdicao] = useState<
    Record<string, AcoesPermissao>
  >({})
  const [lojasPerfilEdicaoIds, setLojasPerfilEdicaoIds] = useState<string[]>([])
  const [lojasPerfilOriginaisIds, setLojasPerfilOriginaisIds] = useState<string[]>([])
  const [aplicandoAosUsuarios, setAplicandoAosUsuarios] = useState(false)
  const [confirmarAplicarAberto, setConfirmarAplicarAberto] = useState(false)

  // Mapa perfil_key -> lojas vinculadas (coleção perfis_personalizados)
  const [lojasVinculadasPorPerfil, setLojasVinculadasPorPerfil] = useState<
    Record<string, string[]>
  >({})

  const [modalExcluirPerfilAberto, setModalExcluirPerfilAberto] = useState(false)
  const [perfilParaExcluir, setPerfilParaExcluir] = useState<PerfilInfo | null>(null)

  // Modal de Edição de Usuário
  const [modalEditarUsuarioAberto, setModalEditarUsuarioAberto] = useState(false)
  const [usuarioEmEdicao, setUsuarioEmEdicao] = useState<UserItem | null>(null)
  const [editNome, setEditNome] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editPerfil, setEditPerfil] = useState('')
  const [editAtivo, setEditAtivo] = useState(true)
  const [editLojasUsuarioIds, setEditLojasUsuarioIds] = useState<string[]>([])
  const [salvandoUsuario, setSalvandoUsuario] = useState(false)

  // Modal de Criação de Novo Usuário (com login/senha)
  const [modalNovoUsuarioAberto, setModalNovoUsuarioAberto] = useState(false)
  const [novoNomeUsuario, setNovoNomeUsuario] = useState('')
  const [novoEmailUsuario, setNovoEmailUsuario] = useState('')
  const [novoPerfilUsuario, setNovoPerfilUsuario] = useState('Funcionário')
  const [novaSenhaUsuario, setNovaSenhaUsuario] = useState('')
  const [novaSenhaConfirmaUsuario, setNovaSenhaConfirmaUsuario] = useState('')
  const [novoLojasUsuarioIds, setNovoLojasUsuarioIds] = useState<string[]>([])
  const [criandoUsuario, setCriandoUsuario] = useState(false)

  // Lojas vinculadas por usuário (coleção usuarios_lojas) — exibidas na lista e no PDF
  const [vinculosPorUsuario, setVinculosPorUsuario] = useState<Record<string, string[]>>({})
  const [gerandoPdf, setGerandoPdf] = useState(false)

  // Modal de Redefinir Senha (somente Administrador)
  const [modalRedefinirSenhaAberto, setModalRedefinirSenhaAberto] = useState(false)
  const [usuarioParaRedefinirSenha, setUsuarioParaRedefinirSenha] = useState<UserItem | null>(null)
  const [novaSenhaProvisoria, setNovaSenhaProvisoria] = useState('')
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState('')
  const [redefinindoSenha, setRedefinindoSenha] = useState(false)

  // Modal de Excluir Usuário (com aviso de exclusão definitiva e desativação recomendada)
  const [modalExcluirUsuarioAberto, setModalExcluirUsuarioAberto] = useState(false)
  const [usuarioParaExcluir, setUsuarioParaExcluir] = useState<UserItem | null>(null)
  const [excluindoUsuario, setExcluindoUsuario] = useState(false)

  // Carregar dados iniciais
  const carregarDados = async () => {
    setLoading(true)
    try {
      const [customPerfis, excluidosBase, edicoesBase, matrizCarregada, listaUsuarios, listaLojas] =
        await Promise.all([
          getPerfisCustomizados(),
          getPerfisBaseExcluidos(),
          getPerfisBaseEdicoes(),
          getMatrizPermissoes(),
          pb.collection('users').getFullList<UserItem>({ sort: 'name' }),
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        ])

      setPerfisCustomizados(customPerfis)
      setPerfisBaseExcluidos(excluidosBase)
      setPerfisBaseEdicoes(edicoesBase)

      // Carrega lojas vinculadas por perfil personalizado (perfis_personalizados)
      const registrosPerfis = await listarPerfisPersonalizados()
      const mapaLojasPerfil: Record<string, string[]> = {}
      for (const r of registrosPerfis) {
        mapaLojasPerfil[r.perfil_key] = r.lojas_vinculados || []
      }
      setLojasVinculadasPorPerfil(mapaLojasPerfil)
      setLojas(listaLojas)

      // FASE 2 — merge: matriz da coleção perfil_permissoes (fonte de verdade do
      // servidor) por cima da matriz de permissoes.ts (parametros_rh). Nenhuma
      // linha do backfill é perdida: o que não tem linha na matriz fica como está.
      let matrizFinal = matrizCarregada
      try {
        const matrizColecao = await carregarMatrizPerfilPermissoes()
        matrizFinal = JSON.parse(JSON.stringify(matrizCarregada))
        for (const perfil of Object.keys(matrizColecao)) {
          const linhaColecao = matrizColecao[perfil] as Record<string, AcoesPermissao>
          const linhaBase = (matrizFinal[perfil] || {}) as Record<string, AcoesPermissao>
          matrizFinal[perfil] = { ...linhaBase, ...linhaColecao } as Record<
            SubmoduloPermissao,
            AcoesPermissao
          >
        }
      } catch (erroMatriz) {
        console.warn(
          'Não foi possível carregar a matriz perfil_permissoes — usando só a matriz de permissoes.ts:',
          erroMatriz,
        )
        toast({
          title: 'Matriz servidor indisponível',
          description:
            erroMatriz?.message ||
            'As marcações gravadas na coleção perfil_permissoes não puderam ser carregadas.',
          variant: 'destructive',
        })
      }

      setMatriz(JSON.parse(JSON.stringify(matrizFinal)))
      setMatrizOriginal(JSON.parse(JSON.stringify(matrizFinal)))
      setUsuarios(listaUsuarios)
      podarSenhasTrocadas(
        listaUsuarios.map((u) => ({
          id: u.id,
          trocar: u.trocar_senha_proximo_login === true,
        })),
      )

      // Carrega vínculos de loja de todos os usuários (coleção usuarios_lojas)
      try {
        const vinculos = await pb.collection('usuarios_lojas').getFullList<{
          id: string
          usuario_id: string
          loja_id: string
          ativo: boolean
        }>({ filter: 'ativo = true' })
        const mapa: Record<string, string[]> = {}
        for (const v of vinculos) {
          if (!mapa[v.usuario_id]) mapa[v.usuario_id] = []
          mapa[v.usuario_id].push(v.loja_id)
        }
        setVinculosPorUsuario(mapa)
      } catch (vincErr) {
        console.warn('Não foi possível carregar vínculos de loja dos usuários:', vincErr)
      }
    } catch (err: any) {
      console.error('Erro ao carregar dados de usuários e perfis:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: err?.message || 'Falha ao buscar usuários e matriz.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  // Lista unificada de perfis (Base + Customizados), respeitando exclusões e edições de perfis base
  const todosPerfis = useMemo<PerfilInfo[]>(() => {
    const customKeys = new Set(perfisCustomizados.map((c) => c.key))
    const excluidosSet = new Set(perfisBaseExcluidos)

    const baseFiltrados = PERFIS_LISTA.filter(
      (b) => !customKeys.has(b.key) && !excluidosSet.has(b.key),
    ).map((b) => {
      const ed = perfisBaseEdicoes[b.key]
      if (ed) {
        return {
          ...b,
          nome: ed.nome || b.nome,
          descricao: ed.descricao || b.descricao,
        }
      }
      return b
    })

    return [...baseFiltrados, ...perfisCustomizados]
  }, [perfisCustomizados, perfisBaseExcluidos, perfisBaseEdicoes])

  // Checar se há alterações pendentes na matriz
  const temAlteracoesMatriz = useMemo(() => {
    return JSON.stringify(matriz) !== JSON.stringify(matrizOriginal)
  }, [matriz, matrizOriginal])

  // Alternar checkbox de uma permissão específica
  const handleTogglePermissao = (
    perfilKey: string,
    submoduloId: SubmoduloPermissao,
    acao: keyof AcoesPermissao,
  ) => {
    if (perfilKey === 'Administrador') {
      toast({
        title: 'Perfil Administrador',
        description: 'O Administrador possui acesso total irrestrito e não pode ser limitado.',
      })
      return
    }

    if (submoduloId === 'inicio') {
      toast({
        title: 'Módulo sempre ativo',
        description: 'O módulo Início é sempre visível a qualquer usuário logado.',
      })
      return
    }

    setMatriz((prev) => {
      const clone: MatrizPermissoes = { ...prev }
      const perfilObj: Record<SubmoduloPermissao, AcoesPermissao> = {
        ...criarSubmodulosZerados(),
        ...(clone[perfilKey] || {}),
      }
      const subObj = { ...perfilObj[submoduloId] }

      subObj[acao] = !subObj[acao]
      perfilObj[submoduloId] = subObj
      clone[perfilKey] = perfilObj
      return clone
    })
  }

  // Marcar todos ou desmarcar todos de uma linha (submódulo; Início fica sempre ativo)
  const handleToggleLinha = (
    perfilKey: string,
    submoduloId: SubmoduloPermissao,
    marcarTodos: boolean,
  ) => {
    if (perfilKey === 'Administrador') return
    if (submoduloId === 'inicio') return
    setMatriz((prev) => {
      const clone: MatrizPermissoes = { ...prev }
      const perfilObj: Record<SubmoduloPermissao, AcoesPermissao> = {
        ...criarSubmodulosZerados(),
        ...(clone[perfilKey] || {}),
      }
      perfilObj[submoduloId] = {
        visualizar: marcarTodos,
        criar: marcarTodos,
        editar: marcarTodos,
        excluir: marcarTodos,
      }
      clone[perfilKey] = perfilObj
      return clone
    })
  }

  // Marcar todas as permissões do perfil (Início fica sempre ativo)
  const handleMarcarTodasPerfil = (perfilKey: string, valor: boolean) => {
    if (perfilKey === 'Administrador') return
    setMatriz((prev) => {
      const clone: MatrizPermissoes = { ...prev }
      const perfilObj: Record<SubmoduloPermissao, AcoesPermissao> = {
        ...criarSubmodulosZerados(),
        ...(clone[perfilKey] || {}),
      }
      for (const sub of SUBMODULOS_CONFIG) {
        perfilObj[sub.id] =
          sub.id === 'inicio'
            ? { visualizar: true, criar: true, editar: true, excluir: true }
            : {
                visualizar: valor,
                criar: valor,
                editar: valor,
                excluir: valor,
              }
      }
      clone[perfilKey] = perfilObj
      return clone
    })
  }

  // Salvar matriz
  const handleSalvarMatriz = async () => {
    setSalvandoMatriz(true)
    try {
      // FASE 2 — grava na coleção perfil_permissoes (fonte de verdade do servidor)
      // todas as diferenças vs. o estado carregado, com UPSERT (desmarcar grava
      // permitido=false, não deleta a linha) e erro do servidor sempre visível.
      try {
        await gravarDiferencasMatriz(matrizOriginal, matriz)
      } catch (erroMatriz: any) {
        toast({
          title: 'Erro ao gravar na matriz perfil_permissoes',
          description:
            erroMatriz?.message ||
            'Não foi possível gravar as marcações na coleção perfil_permissoes.',
          variant: 'destructive',
        })
        return
      }
      await atualizarMatrizPermissoes(matriz)
      setMatrizOriginal(JSON.parse(JSON.stringify(matriz)))

      await registrarAuditoriaAdmin({
        entidade: 'permissoes',
        registroId: perfilAtivoAba || 'matriz_global',
        campo: 'SALVAR_MATRIZ_PERMISSOES',
        valorAnterior: 'Matriz anterior',
        valorNovo: `Matriz atualizada (aba ativa: ${perfilAtivoAba})`,
        justificativa: `Administrador salvou alterações na matriz granular de permissões para os perfis cadastrados.`,
      })

      toast({
        title: 'Permissões atualizadas com sucesso!',
        description: 'A matriz de permissões granulares foi gravada e já está ativa no sistema.',
      })
    } catch (err: any) {
      console.error('Erro ao salvar permissões granulares:', err)
      toast({
        title: 'Erro ao salvar permissões',
        description: err?.message || 'Não foi possível gravar a matriz.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoMatriz(false)
    }
  }

  // Desfazer alterações
  const handleDesfazerMatriz = () => {
    setMatriz(JSON.parse(JSON.stringify(matrizOriginal)))
    toast({
      title: 'Alterações descartadas',
      description: 'A matriz voltou ao último estado salvo.',
    })
  }

  // --- CRUD DE PERFIS ---

  // Incluir novo perfil
  const handleCriarPerfil = async (e: React.FormEvent) => {
    e.preventDefault()
    const nomeLimpo = nomeNovoPerfil.trim()
    if (!nomeLimpo) {
      toast({ title: 'Nome obrigatório', variant: 'destructive' })
      return
    }

    // Verificar se já existe perfil com mesmo nome ou key
    const existe = todosPerfis.some(
      (p) =>
        p.key.toLowerCase() === nomeLimpo.toLowerCase() ||
        p.nome.toLowerCase() === nomeLimpo.toLowerCase(),
    )
    if (existe) {
      toast({
        title: 'Perfil já existente',
        description: 'Já existe um perfil cadastrado com este nome.',
        variant: 'destructive',
      })
      return
    }

    const novoPerfil: PerfilInfo = {
      key: nomeLimpo,
      nome: nomeLimpo,
      descricao: descNovoPerfil.trim() || `Perfil personalizado: ${nomeLimpo}`,
      isAdmin: false,
      isBase: false,
    }

    const novaListaCustom = [...perfisCustomizados, novoPerfil]

    // Inicializar permissões zeradas na matriz para o novo perfil
    // (Início fica sempre ativo a qualquer usuário logado)
    const novaMatriz = { ...matriz }
    novaMatriz[novoPerfil.key] = {
      ...criarSubmodulosZerados(),
      inicio: { visualizar: true, criar: true, editar: true, excluir: true },
    }

    try {
      await salvarPerfisCustomizados(novaListaCustom)
      await salvarMatrizPermissoes(novaMatriz)
      // FASE 2 — cria as linhas iniciais do perfil novo na matriz perfil_permissoes
      // (módulo início liberado; demais módulos zerados via gravarDiferencasMatriz
      // quando o admin marcar e salvar).
      await inicializarPerfilNaMatriz(novoPerfil.key)
      // Lojas de vinculação do perfil (opcional) — coleção perfis_personalizados
      await salvarLojasVinculadasPerfil(novoPerfil.key, novoPerfil.nome, lojasNovoPerfilIds)
      setLojasVinculadasPorPerfil((prev) => ({
        ...prev,
        [novoPerfil.key]: [...lojasNovoPerfilIds],
      }))
      setPerfisCustomizados(novaListaCustom)
      setMatriz(novaMatriz)
      setMatrizOriginal(JSON.parse(JSON.stringify(novaMatriz)))
      setPerfilAtivoAba(novoPerfil.key)

      toast({
        title: 'Perfil criado com sucesso!',
        description:
          lojasNovoPerfilIds.length > 0
            ? `O perfil "${novoPerfil.nome}" foi criado. Usuários deste perfil, sem loja marcada manualmente, herdarão ${lojasNovoPerfilIds.length} loja(s) vinculada(s).`
            : `O perfil "${novoPerfil.nome}" foi criado com permissões zeradas. Configure suas permissões e salve.`,
      })

      setNomeNovoPerfil('')
      setDescNovoPerfil('')
      setLojasNovoPerfilIds([])
      setModalNovoPerfilAberto(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao criar perfil',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Abrir modal de edição de perfil
  const handleAbrirEditarPerfil = (p: PerfilInfo) => {
    if (p.isAdmin || p.key === 'Administrador') {
      toast({
        title: 'Perfil Administrador',
        description: 'O perfil Administrador é fixo e intocável no sistema.',
        variant: 'destructive',
      })
      return
    }
    setPerfilEmEdicao(p)
    setNovoNomePerfil(p.nome)
    setNovaDescPerfil(p.descricao)
    const lojasDoPerfil = lojasVinculadasPorPerfil[p.key] || []
    setLojasPerfilEdicaoIds([...lojasDoPerfil])
    setLojasPerfilOriginaisIds([...lojasDoPerfil])

    // Parte 2: carregar as permissões atuais dos 7 módulos do menu de loja
    if (ehPerfilLojaOuGerente(p.key)) {
      const linhaMatriz = matriz[p.key] || {}
      const inicialLoja: Record<string, AcoesPermissao> = {}
      for (const m of MODULOS_MENU_LOJA) {
        inicialLoja[m.id] = {
          ...(linhaMatriz[m.id] || {
            visualizar: false,
            criar: false,
            editar: false,
            excluir: false,
          }),
        }
      }
      setPermissoesLojaEmEdicao(inicialLoja)
    }

    setModalEditarPerfilAberto(true)
  }

  // Salvar edição de perfil (descrição operacional / nome para customizados)
  const handleSalvarEditarPerfil = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!perfilEmEdicao) return
    const nomeLimpo = novoNomePerfil.trim()
    if (!nomeLimpo) {
      toast({ title: 'Nome não pode ser vazio', variant: 'destructive' })
      return
    }

    const isBase = Boolean(perfilEmEdicao.isBase)
    const oldKey = perfilEmEdicao.key
    const newKey = isBase ? oldKey : nomeLimpo
    const descNovaLimpa = novaDescPerfil.trim()

    // Se for perfil customizado e o nome mudou, verificar colisão
    if (!isBase && nomeLimpo.toLowerCase() !== perfilEmEdicao.nome.toLowerCase()) {
      const existe = todosPerfis.some(
        (p) =>
          p.key.toLowerCase() !== perfilEmEdicao.key.toLowerCase() &&
          (p.key.toLowerCase() === nomeLimpo.toLowerCase() ||
            p.nome.toLowerCase() === nomeLimpo.toLowerCase()),
      )
      if (existe) {
        toast({
          title: 'Nome indisponível',
          description: 'Já existe outro perfil com este nome.',
          variant: 'destructive',
        })
        return
      }
    }

    try {
      if (isBase) {
        // Perfil base do sistema: preserva a chave interna fixa e atualiza descrição/nome operacional
        const novasEdicoes = {
          ...perfisBaseEdicoes,
          [oldKey]: {
            ...perfisBaseEdicoes[oldKey],
            descricao: descNovaLimpa || perfilEmEdicao.descricao,
          },
        }

        await salvarPerfisBaseEdicoes(novasEdicoes)
        setPerfisBaseEdicoes(novasEdicoes)

        // Registrar auditoria com usuario_id obrigatório
        await registrarAuditoriaAdmin({
          entidade: 'perfis',
          registroId: oldKey,
          campo: 'EDITAR_PERFIL_BASE',
          valorAnterior: `Descrição: "${perfilEmEdicao.descricao}"`,
          valorNovo: `Descrição: "${descNovaLimpa || perfilEmEdicao.descricao}"`,
          justificativa: `Edição de perfil base do sistema (${oldKey}) pelo Administrador. Permissões e descrição operacional ajustadas sem alterar os vínculos dos usuários.`,
        })

        toast({
          title: 'Perfil base atualizado!',
          description: `A descrição operacional do perfil "${perfilEmEdicao.nome}" foi salva com sucesso.`,
        })
      } else {
        // Perfil customizado
        const novaListaCustom = perfisCustomizados.map((p) => {
          if (p.key === oldKey) {
            return {
              ...p,
              key: newKey,
              nome: nomeLimpo,
              descricao: descNovaLimpa || p.descricao,
            }
          }
          return p
        })

        // Atualizar matriz de permissões se o perfil foi renomeado
        const novaMatriz = { ...matriz }
        if (oldKey !== newKey) {
          novaMatriz[newKey] = novaMatriz[oldKey] || criarSubmodulosZerados()
          delete novaMatriz[oldKey]
        }

        await salvarPerfisCustomizados(novaListaCustom)
        if (oldKey !== newKey) {
          await salvarMatrizPermissoes(novaMatriz)
          // FASE 2 — renomeia o perfil nas linhas existentes da matriz
          // perfil_permissoes (não perde linhas do backfill).
          await renomearPerfilNaMatriz(oldKey, newKey)
          setMatriz(novaMatriz)
          setMatrizOriginal(JSON.parse(JSON.stringify(novaMatriz)))
          if (perfilAtivoAba === oldKey) {
            setPerfilAtivoAba(newKey)
          }

          // Atualizar usuários que possuíam o perfil customizado antigo
          const usuariosAfetados = usuarios.filter((u) => u.perfil === oldKey)
          for (const u of usuariosAfetados) {
            await pb.collection('users').update(u.id, { perfil: newKey })
          }
          // Renomeia o registro de lojas vinculadas (perfis_personalizados)
          await renomearPerfilPersonalizado(oldKey, newKey, nomeLimpo)
          setLojasVinculadasPorPerfil((prev) => {
            const lojasAntigas = prev[oldKey] || []
            const semAntigo = { ...prev }
            delete semAntigo[oldKey]
            semAntigo[newKey] = lojasAntigas
            return semAntigo
          })
          if (usuariosAfetados.length > 0) {
            setUsuarios((prev) =>
              prev.map((u) => (u.perfil === oldKey ? { ...u, perfil: newKey } : u)),
            )
          }
        }

        setPerfisCustomizados(novaListaCustom)

        await registrarAuditoriaAdmin({
          entidade: 'perfis',
          registroId: newKey,
          campo: 'EDITAR_PERFIL_CUSTOMIZADO',
          valorAnterior: `Nome: "${perfilEmEdicao.nome}" | Descrição: "${perfilEmEdicao.descricao}"`,
          valorNovo: `Nome: "${nomeLimpo}" | Descrição: "${descNovaLimpa || perfilEmEdicao.descricao}"`,
          justificativa: `Edição de perfil personalizado (${oldKey} -> ${newKey}) pelo Administrador.`,
        })

        toast({
          title: 'Perfil atualizado!',
          description: `O perfil foi atualizado para "${nomeLimpo}".`,
        })
      }

      // Parte 2: salvar junto com o restante do perfil as permissões dos 7
      // módulos do menu de loja, no mesmo formato da matriz (AcoesPermissao).
      // Lojas de vinculação do perfil (opcional) — coleção perfis_personalizados
      await salvarLojasVinculadasPerfil(newKey, nomeLimpo, lojasPerfilEdicaoIds)
      setLojasVinculadasPorPerfil((prev) => ({ ...prev, [newKey]: [...lojasPerfilEdicaoIds] }))

      if (ehPerfilLojaOuGerente(oldKey)) {
        const novaMatriz: MatrizPermissoes = { ...matriz }
        novaMatriz[oldKey] = {
          ...criarSubmodulosZerados(),
          ...(novaMatriz[oldKey] || {}),
          ...permissoesLojaEmEdicao,
          // Início fica sempre ativo a qualquer usuário logado
          inicio: { visualizar: true, criar: true, editar: true, excluir: true },
        }
        if (oldKey !== newKey && novaMatriz[oldKey]) {
          novaMatriz[newKey] = novaMatriz[oldKey]
          delete novaMatriz[oldKey]
        }
        try {
          await gravarDiferencasMatriz(matrizOriginal, novaMatriz)
        } catch (erroMatriz: any) {
          toast({
            title: 'Erro ao gravar na matriz perfil_permissoes',
            description:
              erroMatriz?.message ||
              'Não foi possível gravar as marcações na coleção perfil_permissoes.',
            variant: 'destructive',
          })
          return
        }
        await atualizarMatrizPermissoes(novaMatriz)
        setMatriz(novaMatriz)
        setMatrizOriginal(JSON.parse(JSON.stringify(novaMatriz)))
      }

      setModalEditarPerfilAberto(false)
      setPerfilEmEdicao(null)
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar perfil',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Abrir confirmação de exclusão
  const handleAbrirExcluirPerfil = (p: PerfilInfo) => {
    if (p.isAdmin || p.key === 'Administrador') {
      toast({
        title: 'Ação bloqueada',
        description: 'O perfil Administrador é fixo e nunca pode ser excluído.',
        variant: 'destructive',
      })
      return
    }

    // Salvaguarda obrigatória: perfil com usuários vinculados (>0) NÃO pode ser excluído
    // Correspondência estrita de perfil: u.perfil === p.key || u.perfil === p.nome (sem normalizarPerfil para evitar falsos positivos)
    const qtdVinculados = usuarios.filter((u) => u.perfil === p.key || u.perfil === p.nome).length

    if (qtdVinculados > 0) {
      toast({
        title: 'Não é possível excluir este perfil',
        description: `Existem ${qtdVinculados} usuário(s) vinculado(s) ao perfil "${p.nome}". Realoque os usuários para outro perfil antes de excluir.`,
        variant: 'destructive',
      })
      return
    }

    setPerfilParaExcluir(p)
    setModalExcluirPerfilAberto(true)
  }

  // Confirmar exclusão de perfil (somente quando 0 usuários vinculados)
  const handleConfirmarExcluirPerfil = async () => {
    if (!perfilParaExcluir) return
    const p = perfilParaExcluir
    const key = p.key

    // Revalidação de segurança no ato de excluir (correspondência estrita, sem normalizarPerfil)
    const qtdVinculados = usuarios.filter((u) => u.perfil === p.key || u.perfil === p.nome).length

    if (qtdVinculados > 0) {
      toast({
        title: 'Exclusão bloqueada',
        description: `Existem ${qtdVinculados} usuário(s) vinculado(s) ao perfil "${p.nome}". Realoque os usuários antes de excluir.`,
        variant: 'destructive',
      })
      setModalExcluirPerfilAberto(false)
      setPerfilParaExcluir(null)
      return
    }

    try {
      const novaMatriz = { ...matriz }
      delete novaMatriz[key]

      if (p.isBase) {
        // Exclusão de perfil base do sistema
        const novosExcluidos = Array.from(new Set([...perfisBaseExcluidos, key]))
        await salvarPerfisBaseExcluidos(novosExcluidos)
        await salvarMatrizPermissoes(novaMatriz)
        // FASE 2 — remove as linhas do perfil excluído na matriz perfil_permissoes
        await removerPerfilDaMatriz(key)

        setPerfisBaseExcluidos(novosExcluidos)
        setMatriz(novaMatriz)
        setMatrizOriginal(JSON.parse(JSON.stringify(novaMatriz)))

        await registrarAuditoriaAdmin({
          entidade: 'perfis',
          registroId: key,
          campo: 'EXCLUIR_PERFIL_BASE',
          valorAnterior: `Perfil base: "${p.nome}" (${p.descricao})`,
          valorNovo: '— (perfil excluído do quadro e da matriz)',
          justificativa: `Exclusão do perfil base "${p.nome}" pelo Administrador (salvaguarda validada: 0 usuários vinculados).`,
        })
      } else {
        // Exclusão de perfil customizado
        const novaListaCustom = perfisCustomizados.filter((item) => item.key !== key)
        await salvarPerfisCustomizados(novaListaCustom)
        await salvarMatrizPermissoes(novaMatriz)
        // FASE 2 — remove as linhas do perfil excluído na matriz perfil_permissoes
        await removerPerfilDaMatriz(key)

        setPerfisCustomizados(novaListaCustom)
        setMatriz(novaMatriz)
        setMatrizOriginal(JSON.parse(JSON.stringify(novaMatriz)))

        await removerRegistroPerfilPersonalizado(key)
        await registrarAuditoriaAdmin({
          entidade: 'perfis',
          registroId: key,
          campo: 'EXCLUIR_PERFIL_CUSTOMIZADO',
          valorAnterior: `Perfil customizado: "${p.nome}" (${p.descricao})`,
          valorNovo: '— (perfil excluído do quadro e da matriz)',
          justificativa: `Exclusão do perfil personalizado "${p.nome}" pelo Administrador (salvaguarda validada: 0 usuários vinculados).`,
        })
      }

      if (perfilAtivoAba === key) {
        setPerfilAtivoAba('Financeiro')
      }

      toast({
        title: 'Perfil excluído!',
        description: `O perfil "${p.nome}" foi removido com sucesso.`,
      })
      setModalExcluirPerfilAberto(false)
      setPerfilParaExcluir(null)
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir perfil',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // --- REDEFINIÇÃO DE SENHA ---
  const handleAbrirRedefinirSenha = (u: UserItem) => {
    setUsuarioParaRedefinirSenha(u)
    setNovaSenhaProvisoria('')
    setConfirmarNovaSenha('')
    setModalRedefinirSenhaAberto(true)
  }

  const handleSalvarRedefinicaoSenha = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!usuarioParaRedefinirSenha) return

    if (!novaSenhaProvisoria || novaSenhaProvisoria.length < 8) {
      toast({
        title: 'Senha muito curta',
        description: 'A nova senha provisória deve ter no mínimo 8 caracteres.',
        variant: 'destructive',
      })
      return
    }

    if (novaSenhaProvisoria !== confirmarNovaSenha) {
      toast({
        title: 'Senhas divergentes',
        description: 'A confirmação de senha não coincide com a nova senha digitada.',
        variant: 'destructive',
      })
      return
    }

    setRedefinindoSenha(true)
    try {
      await redefinirSenhaUsuario({
        usuarioId: usuarioParaRedefinirSenha.id,
        usuarioNome: usuarioParaRedefinirSenha.name,
        usuarioEmail: usuarioParaRedefinirSenha.email,
        novaSenha: novaSenhaProvisoria,
        confirmarSenha: confirmarNovaSenha,
      })

      registrarSenhaInicial(usuarioParaRedefinirSenha.id, novaSenhaProvisoria)
      setUsuarios((prev) =>
        prev.map((u) =>
          u.id === usuarioParaRedefinirSenha.id ? { ...u, trocar_senha_proximo_login: true } : u,
        ),
      )

      toast({
        title: 'Senha redefinida',
        description: 'Senha redefinida — envie a nova senha ao usuário por fora do sistema.',
      })

      setModalRedefinirSenhaAberto(false)
      setUsuarioParaRedefinirSenha(null)
      setNovaSenhaProvisoria('')
      setConfirmarNovaSenha('')
    } catch (err: any) {
      console.error('Erro ao redefinir senha:', err)
      toast({
        title: 'Erro ao redefinir senha',
        description: err?.message || 'Não foi possível gravar a nova senha.',
        variant: 'destructive',
      })
    } finally {
      setRedefinindoSenha(false)
    }
  }

  // --- EXCLUSÃO DE USUÁRIO ---
  const handleAbrirExcluirUsuario = (u: UserItem) => {
    if (currentUser?.id && currentUser.id === u.id) {
      toast({
        title: 'Ação não permitida',
        description: 'Você não pode excluir o seu próprio usuário logado.',
        variant: 'destructive',
      })
      return
    }
    setUsuarioParaExcluir(u)
    setModalExcluirUsuarioAberto(true)
  }

  const handleConfirmarExclusaoUsuario = async () => {
    if (!usuarioParaExcluir) return

    setExcluindoUsuario(true)
    try {
      const resultado = await excluirUsuarioAdmin(
        usuarioParaExcluir.id,
        usuarioParaExcluir.name,
        usuarioParaExcluir.email,
        usuarioParaExcluir.perfil,
      )

      setUsuarios((prev) => prev.filter((u) => u.id !== usuarioParaExcluir.id))
      setVinculosPorUsuario((prev) => {
        const next = { ...prev }
        delete next[usuarioParaExcluir.id]
        return next
      })

      toast({
        title: 'Usuário excluído',
        description:
          resultado?.message ||
          `O usuário ${usuarioParaExcluir.name || usuarioParaExcluir.email} foi removido definitivamente do sistema e registrado em auditoria.`,
      })

      setModalExcluirUsuarioAberto(false)
      setUsuarioParaExcluir(null)
    } catch (err: any) {
      console.error('Erro ao excluir usuário:', err)
      const msgErro =
        err?.status === 403 || err?.status === 400
          ? 'Permissão negada ou restrição do sistema para excluir este usuário.'
          : err?.message || 'Falha ao remover usuário do sistema.'
      toast({
        title: 'Erro ao excluir usuário',
        description: msgErro,
        variant: 'destructive',
      })
    } finally {
      setExcluindoUsuario(false)
    }
  }

  const handleDesativarAoInvesDeExcluir = async () => {
    if (!usuarioParaExcluir) return
    try {
      await atualizarUsuarioAdmin({
        usuarioId: usuarioParaExcluir.id,
        nome: usuarioParaExcluir.name,
        email: usuarioParaExcluir.email,
        perfil: usuarioParaExcluir.perfil,
        ativo: false,
        lojaIds: vinculosPorUsuario[usuarioParaExcluir.id] || [],
      })

      setUsuarios((prev) =>
        prev.map((u) => (u.id === usuarioParaExcluir.id ? { ...u, ativo: false } : u)),
      )

      toast({
        title: 'Usuário desativado',
        description: `O usuário ${usuarioParaExcluir.name || usuarioParaExcluir.email} foi desativado (acesso bloqueado, histórico preservado).`,
      })

      setModalExcluirUsuarioAberto(false)
      setUsuarioParaExcluir(null)
    } catch (err: any) {
      toast({
        title: 'Erro ao desativar usuário',
        description: err?.message || 'Não foi possível desativar o usuário.',
        variant: 'destructive',
      })
    }
  }

  // --- EDIÇÃO DE USUÁRIOS ---
  const handleAbrirEditarUsuario = async (u: UserItem) => {
    setUsuarioEmEdicao(u)
    setEditNome(u.name || '')
    setEditEmail(u.email || '')
    setEditPerfil(u.perfil || 'Gerente de Loja')
    setEditAtivo(u.ativo !== false)
    // Carrega lojas já vinculadas do usuário
    try {
      const ids = await listarLojasDoUsuario(u.id)
      setEditLojasUsuarioIds(ids)
    } catch (err) {
      console.warn('Não foi possível carregar lojas vinculadas do usuário:', err)
      setEditLojasUsuarioIds([])
    }
    setModalEditarUsuarioAberto(true)
  }

  const handleSalvarUsuario = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!usuarioEmEdicao) return

    // Não permitir desativar a si mesmo
    if (currentUser?.id === usuarioEmEdicao.id && !editAtivo) {
      toast({
        title: 'Ação não permitida',
        description: 'Você não pode desativar seu próprio usuário logado.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoUsuario(true)
    try {
      const atualizado = await atualizarUsuarioAdmin({
        usuarioId: usuarioEmEdicao.id,
        nome: editNome.trim(),
        email: editEmail.trim(),
        perfil: editPerfil,
        ativo: editAtivo,
        lojaIds: editLojasUsuarioIds,
        dadosAnteriores: {
          nome: usuarioEmEdicao.name,
          email: usuarioEmEdicao.email,
          perfil: usuarioEmEdicao.perfil,
          ativo: usuarioEmEdicao.ativo,
        },
      })

      // Atualiza vínculos exibidos na lista e no PDF
      setVinculosPorUsuario((prev) => ({
        ...prev,
        [usuarioEmEdicao.id]: [...editLojasUsuarioIds],
      }))

      setUsuarios((prev) =>
        prev.map((u) => (u.id === usuarioEmEdicao.id ? { ...u, ...atualizado } : u)),
      )

      toast({
        title: 'Usuário atualizado com sucesso!',
        description: `Os dados e o perfil de ${editNome} foram salvos.`,
      })

      setModalEditarUsuarioAberto(false)
      setUsuarioEmEdicao(null)
    } catch (err: any) {
      console.error('Erro ao atualizar usuário:', err)
      toast({
        title: 'Erro ao salvar usuário',
        description: err?.message || 'Verifique se os dados são válidos.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoUsuario(false)
    }
  }

  // Criar novo usuário no PocketBase
  const handleCriarNovoUsuario = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novoNomeUsuario.trim() || !novoEmailUsuario.trim() || !novaSenhaUsuario.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Preencha nome, e-mail e senha para criar o usuário.',
        variant: 'destructive',
      })
      return
    }

    if (novaSenhaUsuario.length < 8) {
      toast({
        title: 'Senha muito curta',
        description: 'A senha deve ter no mínimo 8 caracteres.',
        variant: 'destructive',
      })
      return
    }

    if (novaSenhaUsuario !== novaSenhaConfirmaUsuario) {
      toast({
        title: 'Senhas divergentes',
        description: 'A confirmação de senha não coincide com a senha digitada.',
        variant: 'destructive',
      })
      return
    }

    setCriandoUsuario(true)
    try {
      const criado = await criarUsuarioAdmin({
        nome: novoNomeUsuario.trim(),
        email: novoEmailUsuario.trim(),
        perfil: novoPerfilUsuario,
        senha: novaSenhaUsuario,
        confirmarSenha: novaSenhaConfirmaUsuario,
        trocarSenhaProximoLogin: true,
        lojaIds: novoLojasUsuarioIds,
      })

      registrarSenhaInicial(criado.id, novaSenhaUsuario)

      // Herança de lojas do perfil: sem loja marcada manualmente, o usuário
      // recebe as lojas de vinculação do perfil (primeira = principal).
      let lojasFinais = [...novoLojasUsuarioIds]
      if (lojasFinais.length === 0) {
        const lojasDoPerfil = lojasVinculadasPorPerfil[novoPerfilUsuario] || []
        if (lojasDoPerfil.length > 0) {
          try {
            await aplicarLojasPerfilAosUsuarios(
              { key: novoPerfilUsuario, nome: novoPerfilUsuario } as PerfilInfo,
              lojasDoPerfil,
            )
            lojasFinais = [...lojasDoPerfil]
          } catch (errHeranca) {
            console.warn('Falha ao herdar lojas do perfil:', errHeranca)
          }
        }
      }

      setVinculosPorUsuario((prev) => ({ ...prev, [criado.id]: lojasFinais }))

      setUsuarios((prev) => [criado as unknown as UserItem, ...prev])
      setModalNovoUsuarioAberto(false)
      setNovoNomeUsuario('')
      setNovoEmailUsuario('')
      setNovaSenhaUsuario('')
      setNovaSenhaConfirmaUsuario('')
      setNovoPerfilUsuario('Funcionário')
      setNovoLojasUsuarioIds([])
      setLojasNovoPerfilIds([])

      toast({
        title: 'Usuário criado com sucesso',
        description: `O acesso para "${criado.name}" (${criado.email}) com perfil "${novoPerfilUsuario}" foi criado.`,
      })
    } catch (err: any) {
      console.error('Erro ao criar usuário:', err)
      toast({
        title: 'Erro ao criar usuário',
        description: err.message || 'Não foi possível cadastrar o usuário no sistema.',
        variant: 'destructive',
      })
    } finally {
      setCriandoUsuario(false)
    }
  }

  // Aplicar lojas do perfil aos usuários vinculados (botão no editar perfil,
  // sempre com confirmação prévia via modalConfirmarAplicar)
  const handleConfirmarAplicarAosVinculados = async () => {
    if (!perfilEmEdicao) return
    if (lojasPerfilEdicaoIds.length === 0) {
      toast({
        title: 'Nenhuma loja vinculada',
        description: 'Marque as lojas de vinculação do perfil antes de aplicar.',
        variant: 'destructive',
      })
      return
    }

    setAplicandoAosUsuarios(true)
    try {
      const afetados = await aplicarLojasPerfilAosUsuarios(perfilEmEdicao, lojasPerfilEdicaoIds)
      await registrarAuditoriaAdmin({
        entidade: 'perfis',
        registroId: perfilEmEdicao.key,
        campo: 'APLICAR_LOJAS_PERFIL_AOS_USUARIOS',
        valorAnterior: lojasPerfilOriginaisIds.join(', ') || '(sem lojas)',
        valorNovo: lojasPerfilEdicaoIds.join(', '),
        justificativa: `Sincronização de vínculos usuarios_lojas para ${afetados} usuário(s) do perfil "${perfilEmEdicao.nome}" com as lojas de vinculação do perfil.`,
      })

      // Reflete os vínculos novos na lista/PDF
      const usuariosDoPerfil = usuarios.filter(
        (u) => u.perfil === perfilEmEdicao.key || u.perfil === perfilEmEdicao.nome,
      )
      setVinculosPorUsuario((prev) => {
        const novo = { ...prev }
        for (const u of usuariosDoPerfil) {
          novo[u.id] = [...lojasPerfilEdicaoIds]
        }
        return novo
      })

      toast({
        title: 'Vínculos sincronizados',
        description: `Lojas do perfil aplicadas a ${afetados} usuário(s) vinculado(s).`,
      })
      setConfirmarAplicarAberto(false)
    } catch (err: any) {
      console.error('Erro ao aplicar lojas do perfil:', err)
      toast({
        title: 'Erro ao aplicar aos usuários',
        description: err?.message || 'Não foi possível sincronizar os vínculos.',
        variant: 'destructive',
      })
    } finally {
      setAplicandoAosUsuarios(false)
    }
  }

  // Alternar ativo/desativado direto na tabela
  const handleToggleAtivoUsuario = async (u: UserItem) => {
    if (currentUser?.id === u.id) {
      toast({
        title: 'Ação não permitida',
        description: 'Você não pode desativar seu próprio usuário logado.',
        variant: 'destructive',
      })
      return
    }

    const novoStatus = !u.ativo
    try {
      await pb.collection('users').update(u.id, { ativo: novoStatus })
      setUsuarios((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, ativo: novoStatus } : item)),
      )
      toast({
        title: novoStatus ? 'Usuário ativado' : 'Usuário desativado',
        description: `O status de ${u.name || u.email} foi alterado.`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Relatório PDF de usuários e matriz de acessos
  const handleExportarPdf = async () => {
    setGerandoPdf(true)
    try {
      // Garante vínculos carregados de todos os usuários
      const vinculos: Record<string, string[]> = { ...vinculosPorUsuario }
      for (const u of usuarios) {
        if (!vinculos[u.id]) {
          try {
            vinculos[u.id] = await listarLojasDoUsuario(u.id)
          } catch {
            vinculos[u.id] = []
          }
        }
      }
      setVinculosPorUsuario(vinculos)

      const bytes = await gerarPdfUsuariosEPermissoes(
        usuarios.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          perfil: u.perfil,
          ativo: u.ativo,
          trocar_senha_proximo_login: u.trocar_senha_proximo_login === true,
          senhaInicial: obterSenhaInicialVisivel(u.id, u.trocar_senha_proximo_login === true),
        })),
        lojas.map((l) => ({ id: l.id, codigo: l.codigo, nome: l.nome })),
        vinculos,
        matriz,
        todosPerfis,
        currentUser?.name || currentUser?.email || 'Administrador',
      )
      baixarPdf(bytes, `usuarios-permissoes-${new Date().toISOString().slice(0, 10)}.pdf`)

      toast({
        title: 'PDF gerado com sucesso',
        description: 'Relatório de usuários e matriz de acessos baixado.',
      })
    } catch (err: any) {
      console.error('Erro ao gerar PDF de usuários:', err)
      toast({
        title: 'Erro ao gerar PDF',
        description: err?.message || 'Não foi possível gerar o relatório.',
        variant: 'destructive',
      })
    } finally {
      setGerandoPdf(false)
    }
  }

  // Filtragem de usuários
  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter((u) => {
      const matchBusca =
        !buscaUsuario ||
        (u.name || '').toLowerCase().includes(buscaUsuario.toLowerCase()) ||
        u.email.toLowerCase().includes(buscaUsuario.toLowerCase())

      const matchPerfil =
        filtroPerfilUsuario === 'todos' ||
        u.perfil === filtroPerfilUsuario ||
        normalizarPerfil(u.perfil) === filtroPerfilUsuario

      return matchBusca && matchPerfil
    })
  }, [usuarios, buscaUsuario, filtroPerfilUsuario])

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-6 h-6 text-amber-600" />
            Usuários e Matriz de Permissões
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gerenciamento completo de papéis (RBAC), criação de perfis customizados, controle
            granular de ações e usuários
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportarPdf}
            disabled={gerandoPdf || usuarios.length === 0}
            className="text-xs flex items-center gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            {gerandoPdf ? 'Gerando PDF...' : 'Exportar PDF'}
          </Button>
          <Button
            size="sm"
            onClick={() => setModalNovoPerfilAberto(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Incluir Novo Perfil
          </Button>
        </div>
      </div>

      {/* Tabs principais: Permissões Granulares / Perfis / Usuários */}
      <Tabs defaultValue="matriz" className="space-y-4">
        <TabsList className="bg-slate-100 p-1 border border-slate-200">
          <TabsTrigger
            value="matriz"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <Shield className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
            Matriz de Permissões Granulares
          </TabsTrigger>
          <TabsTrigger
            value="perfis"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <Users className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
            Catálogo de Perfis ({todosPerfis.length})
          </TabsTrigger>
          <TabsTrigger
            value="usuarios"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            <UserCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
            Usuários do Sistema ({usuarios.length})
          </TabsTrigger>
        </TabsList>

        {/* ABA 1: MATRIZ DE PERMISSÕES GRANULARES */}
        <TabsContent value="matriz" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-amber-600" />
                  Editor de Permissões por Perfil e Submódulo
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Defina com precisão quais ações cada perfil pode executar em cada tela do sistema.
                </CardDescription>
              </div>

              {temAlteracoesMatriz && (
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-amber-400 bg-amber-50 text-amber-800 text-[11px] animate-pulse"
                  >
                    Alterações não salvas
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDesfazerMatriz}
                    className="text-xs h-8"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Descartar
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSalvarMatriz}
                    disabled={salvandoMatriz}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 shadow-sm flex items-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {salvandoMatriz ? 'Salvando...' : 'Salvar Alterações'}
                  </Button>
                </div>
              )}
            </CardHeader>

            {/* Abas internas por perfil */}
            <div className="p-4 pb-0 bg-slate-50/70 border-b border-slate-200">
              <div className="flex items-center justify-between pb-3 flex-wrap gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {todosPerfis.map((p) => {
                    const ativo = perfilAtivoAba === p.key
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setPerfilAtivoAba(p.key)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
                          ativo
                            ? 'bg-white text-amber-700 shadow-sm border border-amber-300'
                            : 'text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        <span>{p.nome}</span>
                        {p.isAdmin ? (
                          <span className="text-[11px] font-normal text-amber-700">
                            — Acesso total (não configurável)
                          </span>
                        ) : !p.isBase ? (
                          <span className="text-[11px] font-normal text-indigo-600">
                            (Personalizado)
                          </span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>

                {perfilAtivoAba !== 'Administrador' && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleMarcarTodasPerfil(perfilAtivoAba, true)}
                      className="text-[11px] h-7 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                    >
                      Marcar Todas
                    </Button>
                    <span className="text-slate-300">|</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleMarcarTodasPerfil(perfilAtivoAba, false)}
                      className="text-[11px] h-7 text-slate-600 hover:text-slate-800 hover:bg-slate-200/50"
                    >
                      Desmarcar Todas
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Conteúdo da Matriz para o Perfil Selecionado */}
            <CardContent className="p-0">
              {perfilAtivoAba === 'Administrador' ? (
                <div className="p-6 text-center space-y-2 bg-amber-50/50">
                  <div className="inline-flex p-3 bg-amber-100 rounded-full text-amber-700">
                    <Shield className="w-8 h-8" />
                  </div>
                  <h3 className="text-sm font-bold text-amber-900">
                    Perfil Administrador — Acesso Total Irrestrito
                  </h3>
                  <p className="text-xs text-amber-800 max-w-xl mx-auto leading-relaxed">
                    Este perfil tem sempre acesso total a todos os recursos e não é configurável
                    (quaisquer marcações ou desmarques são ignorados pelo sistema, que garante
                    acesso completo por segurança). Para limitar o acesso a submódulos como Política
                    Salarial, configure os perfis operacionais (RH, Financeiro, Gerente de Loja ou
                    Funcionário) ou crie um perfil personalizado.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="p-3 w-1/3">Submódulo / Recurso</th>
                        <th className="p-3 text-center">Visualizar</th>
                        <th className="p-3 text-center">Criar</th>
                        <th className="p-3 text-center">Editar</th>
                        <th className="p-3 text-center">Excluir</th>
                        <th className="p-3 text-right">Ações Rápidas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {GRUPOS_NAVEGACAO_ORDEM.map((grupoNome) => {
                        const submodulosDoGrupo = SUBMODULOS_CONFIG.filter(
                          (s) => s.grupo === grupoNome,
                        )
                        if (submodulosDoGrupo.length === 0) return null

                        return (
                          <React.Fragment key={grupoNome}>
                            {/* Separador de Categoria / Seção na ordem da navegação lateral */}
                            <tr className="bg-slate-100/90 border-t border-b border-slate-200">
                              <td
                                colSpan={6}
                                className="px-3 py-1.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                              >
                                {grupoNome}
                              </td>
                            </tr>

                            {submodulosDoGrupo.map((sub) => {
                              const inicioSempreAtivo = sub.id === 'inicio'
                              const perm = inicioSempreAtivo
                                ? { visualizar: true, criar: true, editar: true, excluir: true }
                                : matriz[perfilAtivoAba]?.[sub.id] || {
                                    visualizar: false,
                                    criar: false,
                                    editar: false,
                                    excluir: false,
                                  }

                              const todosMarcados =
                                perm.visualizar && perm.criar && perm.editar && perm.excluir

                              return (
                                <tr key={sub.id} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 pl-5">
                                    <div className="font-semibold text-slate-900">{sub.nome}</div>
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {inicioSempreAtivo
                                        ? 'Módulo sempre ativo a qualquer usuário logado'
                                        : sub.descricao}
                                    </div>
                                  </td>

                                  {/* Visualizar */}
                                  <td className="p-3 text-center">
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={perm.visualizar}
                                        disabled={inicioSempreAtivo}
                                        onCheckedChange={() =>
                                          handleTogglePermissao(
                                            perfilAtivoAba,
                                            sub.id,
                                            'visualizar',
                                          )
                                        }
                                        className="data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                      />
                                    </div>
                                  </td>

                                  {/* Criar */}
                                  <td className="p-3 text-center">
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={perm.criar}
                                        disabled={inicioSempreAtivo}
                                        onCheckedChange={() =>
                                          handleTogglePermissao(perfilAtivoAba, sub.id, 'criar')
                                        }
                                        className="data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                      />
                                    </div>
                                  </td>

                                  {/* Editar */}
                                  <td className="p-3 text-center">
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={perm.editar}
                                        disabled={inicioSempreAtivo}
                                        onCheckedChange={() =>
                                          handleTogglePermissao(perfilAtivoAba, sub.id, 'editar')
                                        }
                                        className="data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                      />
                                    </div>
                                  </td>

                                  {/* Excluir */}
                                  <td className="p-3 text-center">
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={perm.excluir}
                                        disabled={inicioSempreAtivo}
                                        onCheckedChange={() =>
                                          handleTogglePermissao(perfilAtivoAba, sub.id, 'excluir')
                                        }
                                        className="data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600"
                                      />
                                    </div>
                                  </td>

                                  {/* Ações Rápidas por linha */}
                                  <td className="p-3 text-right">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={inicioSempreAtivo}
                                      onClick={() =>
                                        handleToggleLinha(perfilAtivoAba, sub.id, !todosMarcados)
                                      }
                                      className="text-[10px] h-6 px-2 text-slate-500 hover:text-slate-900"
                                    >
                                      {inicioSempreAtivo
                                        ? 'Sempre'
                                        : todosMarcados
                                          ? 'Zerar'
                                          : 'Tudo'}
                                    </Button>
                                  </td>
                                </tr>
                              )
                            })}
                          </React.Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>

            {perfilAtivoAba !== 'Administrador' ? (
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Dica: Para persistir suas alterações no banco de dados e nos clientes, clique no
                  botão &quot;Salvar Alterações&quot;.
                </span>
                <Button
                  size="sm"
                  onClick={handleSalvarMatriz}
                  disabled={salvandoMatriz || !temAlteracoesMatriz}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 shadow-sm flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  {salvandoMatriz ? 'Salvando...' : 'Salvar Alterações da Matriz'}
                </Button>
              </div>
            ) : (
              <div className="p-4 bg-amber-50/70 border-t border-amber-200 text-xs text-amber-800">
                Observação: O perfil Administrador possui acesso total por regra estrutural do
                sistema e não requer gravação de permissões individuais.
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ABA 2: CATÁLOGO E CRUD DE PERFIS */}
        <TabsContent value="perfis" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  Perfis Cadastrados no Grupo MeC
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Gerencie os perfis disponíveis para atribuição aos usuários. Perfis customizados
                  podem ser editados ou excluídos.
                </CardDescription>
              </div>

              <Button
                size="sm"
                onClick={() => setModalNovoPerfilAberto(true)}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Perfil
              </Button>
            </CardHeader>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nome do Perfil</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Descrição Operacional</th>
                    <th className="p-3 text-center">Usuários Vinculados</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todosPerfis.map((p) => {
                    const qtdUsuarios = usuarios.filter(
                      (u) => u.perfil === p.key || u.perfil === p.nome,
                    ).length

                    return (
                      <tr key={p.key} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{p.nome}</td>
                        <td className="p-3">
                          {p.isAdmin ? (
                            <Badge className="bg-amber-600 text-white text-[10px]">
                              Administrador
                            </Badge>
                          ) : p.isBase ? (
                            <Badge variant="secondary" className="text-slate-700 text-[10px]">
                              Base do Sistema
                            </Badge>
                          ) : (
                            <Badge className="bg-indigo-600 text-white text-[10px]">
                              Personalizado
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 text-slate-600">{p.descricao}</td>
                        <td className="p-3 text-center font-semibold text-slate-700">
                          {qtdUsuarios}
                        </td>
                        <td className="p-3 text-right space-x-1">
                          {p.isAdmin || p.key === 'Administrador' ? (
                            <span className="text-[11px] text-slate-400 italic">Padrão fixo</span>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleAbrirEditarPerfil(p)}
                                className="h-7 w-7 p-0 text-slate-600 hover:text-amber-700 hover:bg-amber-50"
                                title={p.isBase ? 'Editar descrição operacional' : 'Editar perfil'}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleAbrirExcluirPerfil(p)}
                                className="h-7 w-7 p-0 text-slate-600 hover:text-red-700 hover:bg-red-50"
                                title="Excluir perfil"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* ABA 3: USUÁRIOS E ATRIBUIÇÃO DE PERFIL */}
        <TabsContent value="usuarios" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-600" />
                  Usuários do Sistema ({usuariosFiltrados.length} de {usuarios.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Gerencie nome, e-mail, perfil e status (ativo/inativo) de cada usuário registrado.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => setModalNovoUsuarioAberto(true)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 flex items-center gap-1 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo Usuário / Acesso
                </Button>
              </div>
            </CardHeader>

            <div className="p-3 bg-slate-50/60 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs text-slate-600">
                Total de <strong>{usuariosFiltrados.length}</strong> usuário(s) encontrado(s)
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative w-48">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <Input
                    placeholder="Buscar nome ou e-mail..."
                    value={buscaUsuario}
                    onChange={(e) => setBuscaUsuario(e.target.value)}
                    className="pl-8 text-xs h-8"
                  />
                </div>

                <Select value={filtroPerfilUsuario} onValueChange={setFiltroPerfilUsuario}>
                  <SelectTrigger className="w-40 text-xs h-8">
                    <SelectValue placeholder="Filtrar por perfil" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os perfis</SelectItem>
                    {todosPerfis.map((p) => (
                      <SelectItem key={p.key} value={p.key}>
                        {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nome</th>
                    <th className="p-3">E-mail</th>
                    <th className="p-3">Perfil Atribuído</th>
                    <th className="p-3">Lojas com Acesso</th>
                    <th className="p-3">Data de Cadastro</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usuariosFiltrados.map((u) => {
                    const isSelf = currentUser?.id === u.id
                    return (
                      <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3 font-semibold text-slate-900">
                          {u.name || 'Sem nome'}
                          {isSelf && (
                            <Badge
                              variant="outline"
                              className="ml-2 text-[9px] border-amber-300 text-amber-700 bg-amber-50"
                            >
                              Você
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 font-mono text-[11px]">{u.email}</td>
                        <td className="p-3">
                          <Badge
                            variant="outline"
                            className="text-[11px] font-medium bg-slate-50 border-slate-300"
                          >
                            {u.perfil || 'Não definido'}
                          </Badge>
                        </td>
                        <td className="p-3 text-slate-600 text-[11px]">
                          {(vinculosPorUsuario[u.id] || []).length === 0
                            ? '—'
                            : (vinculosPorUsuario[u.id] || [])
                                .map((idLoja) => {
                                  const l = lojas.find((x) => x.id === idLoja)
                                  return l ? l.codigo : idLoja
                                })
                                .join(', ')}
                        </td>
                        <td className="p-3 text-slate-500 text-[11px]">
                          {u.created ? new Date(u.created).toLocaleDateString('pt-BR') : '-'}
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleAtivoUsuario(u)}
                            disabled={isSelf}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all ${
                              u.ativo !== false
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-red-100 text-red-800 hover:bg-red-200'
                            } ${isSelf ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}`}
                            title={
                              isSelf
                                ? 'Você não pode desativar seu próprio usuário'
                                : 'Clique para alternar'
                            }
                          >
                            {u.ativo !== false ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                Ativo
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3 h-3 text-red-600" />
                                Inativo
                              </>
                            )}
                          </button>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Ação Redefinir Senha visível apenas para perfil Administrador */}
                            {currentUser?.perfil === 'Administrador' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleAbrirRedefinirSenha(u)}
                                className="text-xs h-7 px-2.5 border-slate-300 hover:bg-amber-50 hover:text-amber-800"
                                title="Redefinir senha provisória"
                              >
                                <KeyRound className="w-3 h-3 mr-1 text-amber-600" />
                                Redefinir senha
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleAbrirEditarUsuario(u)}
                              className="text-xs h-7 px-2.5 hover:bg-amber-50 hover:text-amber-800 border-slate-300"
                            >
                              <Edit2 className="w-3 h-3 mr-1 text-amber-600" />
                              Editar
                            </Button>
                            {currentUser?.perfil === 'Administrador' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleAbrirExcluirUsuario(u)}
                                className="text-xs h-7 px-2.5 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-900"
                                title="Excluir usuário definitivamente"
                              >
                                <Trash2 className="w-3 h-3 mr-1 text-rose-600" />
                                Excluir
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {usuariosFiltrados.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400">
                        Nenhum usuário encontrado com os filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL: INCLUIR NOVO PERFIL */}
      <Dialog open={modalNovoPerfilAberto} onOpenChange={setModalNovoPerfilAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-600" />
              Incluir Novo Perfil
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Crie um novo perfil customizado. Ele será adicionado à matriz de permissões com flags
              zeradas para você configurar.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCriarPerfil} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome do Perfil *</Label>
              <Input
                placeholder="Ex: Auditor Externo, Supervisor Regional, etc."
                value={nomeNovoPerfil}
                onChange={(e) => setNomeNovoPerfil(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Descrição Operacional</Label>
              <Input
                placeholder="Breve resumo das responsabilidades deste perfil"
                value={descNovoPerfil}
                onChange={(e) => setDescNovoPerfil(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Lojas de vinculação do perfil (opcional)
              </Label>
              <div className="border border-slate-200 rounded-md max-h-32 overflow-y-auto p-2 space-y-1 bg-white">
                {lojas.length === 0 && (
                  <p className="text-[11px] text-slate-400">Nenhuma loja cadastrada.</p>
                )}
                {lojas.map((l) => {
                  const marcada = lojasNovoPerfilIds.includes(l.id)
                  return (
                    <label
                      key={l.id}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 rounded px-1 py-0.5"
                    >
                      <Checkbox
                        checked={marcada}
                        onCheckedChange={(checked) => {
                          setLojasNovoPerfilIds((prev) =>
                            checked ? [...prev, l.id] : prev.filter((id) => id !== l.id),
                          )
                        }}
                      />
                      <span>
                        {l.codigo} - {l.nome}
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="text-[10px] text-slate-400">
                {lojasNovoPerfilIds.length} loja(s) vinculada(s). Usuários deste perfil, sem loja
                marcada manualmente, herdarão estas lojas automaticamente (a primeira vira loja
                principal). Sem lojas vinculadas, cada usuário precisa ter lojas marcadas
                individualmente.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalNovoPerfilAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                Criar Perfil
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR / RENOMEAR PERFIL */}
      <Dialog open={modalEditarPerfilAberto} onOpenChange={setModalEditarPerfilAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Edit2 className="w-4 h-4 text-amber-600" />
              {perfilEmEdicao?.isBase
                ? 'Editar Perfil Base do Sistema'
                : 'Editar Perfil Personalizado'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {perfilEmEdicao?.isBase
                ? 'Edite a descrição operacional deste perfil base. As permissões de acesso são ajustadas diretamente na matriz de permissões ao lado e valem para os usuários vinculados.'
                : 'Altere o nome e a descrição operacional do perfil personalizado. Usuários vinculados terão o perfil atualizado automaticamente.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEditarPerfil} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome do Perfil *</Label>
              <Input
                value={novoNomePerfil}
                onChange={(e) => setNovoNomePerfil(e.target.value)}
                required
                disabled={Boolean(perfilEmEdicao?.isBase)}
                className="text-xs"
              />
              {perfilEmEdicao?.isBase && (
                <p className="text-[11px] text-slate-400">
                  O identificador base do sistema é preservado para compatibilidade das regras do
                  sistema.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Descrição Operacional</Label>
              <Input
                value={novaDescPerfil}
                onChange={(e) => setNovaDescPerfil(e.target.value)}
                className="text-xs"
                placeholder="Ex: Responsável financeiro e fechamento de despesas..."
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Lojas de vinculação do perfil (opcional)
              </Label>
              <div className="border border-slate-200 rounded-md max-h-32 overflow-y-auto p-2 space-y-1 bg-white">
                {lojas.length === 0 && (
                  <p className="text-[11px] text-slate-400">Nenhuma loja cadastrada.</p>
                )}
                {lojas.map((l) => {
                  const marcada = lojasPerfilEdicaoIds.includes(l.id)
                  return (
                    <label
                      key={l.id}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 rounded px-1 py-0.5"
                    >
                      <Checkbox
                        checked={marcada}
                        onCheckedChange={(checked) => {
                          setLojasPerfilEdicaoIds((prev) =>
                            checked ? [...prev, l.id] : prev.filter((id) => id !== l.id),
                          )
                        }}
                      />
                      <span>
                        {l.codigo} - {l.nome}
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="text-[10px] text-slate-400">
                {lojasPerfilEdicaoIds.length} loja(s) vinculada(s). Usuários deste perfil, sem loja
                marcada manualmente, herdarão estas lojas (a primeira vira loja principal).
              </p>
              {!perfilEmEdicao?.isBase && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aplicandoAosUsuarios || lojasPerfilEdicaoIds.length === 0}
                  onClick={() => setConfirmarAplicarAberto(true)}
                  className="text-xs h-8 w-full border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                >
                  <Users className="w-3.5 h-3.5" />
                  {aplicandoAosUsuarios ? 'Aplicando...' : 'Aplicar aos usuários vinculados'}
                </Button>
              )}
            </div>

            {/* Parte 2 — permissões dos 7 módulos do menu de loja (apenas perfis de loja/gerente) */}
            {perfilEmEdicao && ehPerfilLojaOuGerente(perfilEmEdicao.key) && (
              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-xs font-semibold text-slate-700">
                  Permissões dos itens do menu da loja
                </p>
                <p className="text-[11px] text-slate-500">
                  Desmarcar “Visualizar” esconde o item do menu para os usuários deste perfil.
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {MODULOS_MENU_LOJA.map((m) => {
                    const perm = permissoesLojaEmEdicao[m.id] || {
                      visualizar: false,
                      criar: false,
                      editar: false,
                      excluir: false,
                    }
                    const inicioSempreAtivo = m.id === 'inicio'
                    const toggle = (acao: keyof AcoesPermissao) => {
                      if (inicioSempreAtivo) return
                      setPermissoesLojaEmEdicao((prev) => ({
                        ...prev,
                        [m.id]: {
                          visualizar: false,
                          criar: false,
                          editar: false,
                          excluir: false,
                          ...prev[m.id],
                          [acao]: !perm[acao],
                        },
                      }))
                    }
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded border border-slate-100 bg-white px-2.5 py-1.5"
                      >
                        <span className="text-xs font-medium text-slate-800">
                          {m.nome}
                          {inicioSempreAtivo && (
                            <span className="ml-2 text-[10px] font-normal text-slate-400">
                              módulo sempre ativo
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-3">
                          {(
                            [
                              ['visualizar', 'Visualizar'],
                              ['criar', 'Criar'],
                              ['editar', 'Editar'],
                              ['excluir', 'Excluir'],
                            ] as [keyof AcoesPermissao, string][]
                          ).map(([acao, rotulo]) => (
                            <label
                              key={acao}
                              className={`flex items-center gap-1 text-[11px] text-slate-600 select-none ${
                                inicioSempreAtivo
                                  ? 'opacity-60 cursor-not-allowed'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <Checkbox
                                checked={inicioSempreAtivo ? true : Boolean(perm[acao])}
                                disabled={inicioSempreAtivo}
                                onCheckedChange={() => toggle(acao)}
                                className={
                                  acao === 'excluir'
                                    ? 'data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600'
                                    : 'data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600'
                                }
                              />
                              {rotulo}
                            </label>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEditarPerfilAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                Salvar Alterações
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFIRMAR EXCLUSÃO DE PERFIL */}
      <Dialog open={modalExcluirPerfilAberto} onOpenChange={setModalExcluirPerfilAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              {perfilParaExcluir?.isBase
                ? 'Excluir Perfil Base do Sistema'
                : 'Excluir Perfil Personalizado'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Tem certeza de que deseja excluir o perfil{' '}
              <strong>&quot;{perfilParaExcluir?.nome}&quot;</strong>? O perfil será removido do
              quadro e da matriz de permissões.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalExcluirPerfilAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmarExcluirPerfil}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              Confirmar Exclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVO USUÁRIO */}
      <Dialog open={modalNovoUsuarioAberto} onOpenChange={setModalNovoUsuarioAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-600" />
              Cadastrar Novo Usuário / Login
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Crie credenciais de acesso com e-mail, senha e perfil (Funcionário, Gerente, etc).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCriarNovoUsuario} className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
              <Input
                placeholder="Ex: Ana Carolina Silva"
                value={novoNomeUsuario}
                onChange={(e) => setNovoNomeUsuario(e.target.value)}
                required
                className="text-xs h-8"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">E-mail de Login *</Label>
              <Input
                type="email"
                placeholder="colaborador@grupomec.com.br"
                value={novoEmailUsuario}
                onChange={(e) => setNovoEmailUsuario(e.target.value)}
                required
                className="text-xs font-mono h-8"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Perfil *</Label>
                <Select value={novoPerfilUsuario} onValueChange={setNovoPerfilUsuario}>
                  <SelectTrigger className="text-xs h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {todosPerfis.map((p) => (
                      <SelectItem key={p.key} value={p.key} className="text-xs">
                        {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Lojas com Acesso (múltipla escolha)
                </Label>
                <div className="border border-slate-200 rounded-md max-h-32 overflow-y-auto p-2 space-y-1 bg-white">
                  {lojas.length === 0 && (
                    <p className="text-[11px] text-slate-400">Nenhuma loja cadastrada.</p>
                  )}
                  {lojas.map((l) => {
                    const marcada = novoLojasUsuarioIds.includes(l.id)
                    return (
                      <label
                        key={l.id}
                        className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 rounded px-1 py-0.5"
                      >
                        <Checkbox
                          checked={marcada}
                          onCheckedChange={(checked) => {
                            setNovoLojasUsuarioIds((prev) =>
                              checked ? [...prev, l.id] : prev.filter((id) => id !== l.id),
                            )
                          }}
                        />
                        <span>
                          {l.codigo} - {l.nome}
                        </span>
                      </label>
                    )
                  })}
                </div>
                <p className="text-[10px] text-slate-400">
                  {novoLojasUsuarioIds.length} loja(s) selecionada(s) — a primeira vira loja
                  principal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Senha Provisória *</Label>
                <Input
                  type="password"
                  placeholder="Mínimo 8 dígitos"
                  value={novaSenhaUsuario}
                  onChange={(e) => setNovaSenhaUsuario(e.target.value)}
                  required
                  className="text-xs h-8"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Confirmar Senha *</Label>
                <Input
                  type="password"
                  placeholder="Repita a senha"
                  value={novaSenhaConfirmaUsuario}
                  onChange={(e) => setNovaSenhaConfirmaUsuario(e.target.value)}
                  required
                  className="text-xs h-8"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalNovoUsuarioAberto(false)}
                className="text-xs h-8"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={criandoUsuario}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 shadow-sm"
              >
                {criandoUsuario ? 'Cadastrando...' : 'Criar Usuário'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: REDEFINIR SENHA PROVISÓRIA (ADMINISTRADOR) - Texto linear simples, sem badges */}
      <Dialog open={modalRedefinirSenhaAberto} onOpenChange={setModalRedefinirSenhaAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" />
              Redefinir Senha de Acesso
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina uma nova senha provisória para o usuário. Ele utilizará essa senha para acessar
              o sistema.
            </DialogDescription>
          </DialogHeader>

          {usuarioParaRedefinirSenha && (
            <div className="py-2 text-xs text-slate-700 space-y-1 border-b border-slate-100">
              <div>
                <span className="font-semibold text-slate-900">Usuário: </span>
                {usuarioParaRedefinirSenha.name || 'Sem nome'}
              </div>
              <div>
                <span className="font-semibold text-slate-900">E-mail de Login: </span>
                <span className="font-mono text-slate-800">{usuarioParaRedefinirSenha.email}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-900">Perfil de Acesso: </span>
                {usuarioParaRedefinirSenha.perfil || 'Não definido'}
              </div>
            </div>
          )}

          <form onSubmit={handleSalvarRedefinicaoSenha} className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nova Senha Provisória *
              </Label>
              <Input
                type="password"
                placeholder="Mínimo 8 caracteres"
                value={novaSenhaProvisoria}
                onChange={(e) => setNovaSenhaProvisoria(e.target.value)}
                required
                minLength={8}
                className="text-xs h-8"
                autoComplete="new-password"
              />
              <p className="text-[11px] text-slate-500">
                A senha deve conter no mínimo 8 caracteres.
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Confirmar Senha *</Label>
              <Input
                type="password"
                placeholder="Repita a nova senha"
                value={confirmarNovaSenha}
                onChange={(e) => setConfirmarNovaSenha(e.target.value)}
                required
                minLength={8}
                className="text-xs h-8"
                autoComplete="new-password"
              />
            </div>

            <div className="text-[11px] text-slate-500 pt-1 leading-relaxed">
              Por segurança, a redefinição é registrada no log de auditoria com data e identificação
              do administrador responsável.
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalRedefinirSenhaAberto(false)}
                className="text-xs h-8"
                disabled={redefinindoSenha}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={redefinindoSenha}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 shadow-sm flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {redefinindoSenha ? 'Gravando...' : 'Gravar Nova Senha'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFIRMAR EXCLUSÃO DE USUÁRIO */}
      <Dialog open={modalExcluirUsuarioAberto} onOpenChange={setModalExcluirUsuarioAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-900 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Excluir Usuário Definitivamente
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Atenção: esta ação remove permanentemente o login e todos os vínculos de loja deste
              usuário.
            </DialogDescription>
          </DialogHeader>

          {usuarioParaExcluir && (
            <div className="py-2 text-xs text-slate-700 space-y-2 border-y border-slate-100">
              <div className="p-2.5 bg-rose-50/70 border border-rose-200 rounded text-rose-900 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  Aviso de exclusão definitiva
                </div>
                <p className="text-[11px] leading-relaxed text-rose-800">
                  A exclusão remove a conta de forma irreversível. Se este colaborador não faz mais
                  parte da equipe, a alternativa recomendada é <strong>Desativar</strong> o usuário,
                  preservando o histórico de auditoria e relatórios.
                </p>
              </div>

              <div className="space-y-1 pt-1">
                <div>
                  <span className="font-semibold text-slate-900">Usuário: </span>
                  {usuarioParaExcluir.name || 'Sem nome'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">E-mail: </span>
                  <span className="font-mono text-slate-800">{usuarioParaExcluir.email}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Perfil: </span>
                  {usuarioParaExcluir.perfil || 'Não definido'}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalExcluirUsuarioAberto(false)}
              className="text-xs h-8"
              disabled={excluindoUsuario}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleDesativarAoInvesDeExcluir}
              className="text-xs h-8 text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200"
              disabled={excluindoUsuario}
              title="Apenas desativa o usuário preservando histórico (recomendado)"
            >
              Desativar (Recomendado)
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={excluindoUsuario}
              onClick={handleConfirmarExclusaoUsuario}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-8 shadow-sm flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {excluindoUsuario ? 'Excluindo...' : 'Excluir Definitivamente'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR USUÁRIO */}
      <Dialog open={modalEditarUsuarioAberto} onOpenChange={setModalEditarUsuarioAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Edit2 className="w-4 h-4 text-amber-600" />
              Editar Dados e Perfil do Usuário
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Atualize as informações cadastrais e atribua o perfil de acesso desejado.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarUsuario} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome do Usuário *</Label>
              <Input
                value={editNome}
                onChange={(e) => setEditNome(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">E-mail *</Label>
              <Input
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                required
                className="text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Perfil de Acesso *</Label>
              <Select value={editPerfil} onValueChange={setEditPerfil}>
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Selecione um perfil" />
                </SelectTrigger>
                <SelectContent>
                  {todosPerfis.map((p) => (
                    <SelectItem key={p.key} value={p.key} className="text-xs">
                      {p.nome} {p.isAdmin ? '(Total)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Lojas com Acesso (múltipla escolha)
              </Label>
              <div className="border border-slate-200 rounded-md max-h-32 overflow-y-auto p-2 space-y-1 bg-white">
                {lojas.length === 0 && (
                  <p className="text-[11px] text-slate-400">Nenhuma loja cadastrada.</p>
                )}
                {lojas.map((l) => {
                  const marcada = editLojasUsuarioIds.includes(l.id)
                  return (
                    <label
                      key={l.id}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 rounded px-1 py-0.5"
                    >
                      <Checkbox
                        checked={marcada}
                        onCheckedChange={(checked) => {
                          setEditLojasUsuarioIds((prev) =>
                            checked ? [...prev, l.id] : prev.filter((id) => id !== l.id),
                          )
                        }}
                      />
                      <span>
                        {l.codigo} - {l.nome}
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="text-[10px] text-slate-400">
                {editLojasUsuarioIds.length} loja(s) selecionada(s).
              </p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="ativoCheck"
                checked={editAtivo}
                onCheckedChange={(checked) => setEditAtivo(Boolean(checked))}
                disabled={currentUser?.id === usuarioEmEdicao?.id}
              />
              <Label
                htmlFor="ativoCheck"
                className={`text-xs font-medium cursor-pointer ${
                  currentUser?.id === usuarioEmEdicao?.id ? 'text-slate-400' : 'text-slate-700'
                }`}
              >
                Usuário ativo no sistema (pode efetuar login)
              </Label>
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEditarUsuarioAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoUsuario}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {salvandoUsuario ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AdminUsuarios
