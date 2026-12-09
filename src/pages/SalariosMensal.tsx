// Página Salários Mensais — Financeiro/Admin
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatarMoeda } from '@/lib/formatters'
import pb from '@/lib/pocketbase/client'
import type { SalarioMensalItem, StatusPagamentoExibicao, RubricaSalarios } from '@/types/salarios'
import { RUBRICAS_SALARIOS, montarDespesasLinha } from '@/types/salarios'
import {
  atualizarSalarioMensal,
  chaveDe,
  criarSalarioMensal,
  excluirSalarioMensal,
  importarSalariosMensal,
  listarSalariosMensal,
  type LinhaImportacaoSalarios,
} from '@/services/salariosMensalService'
import {
  calcularPagamento,
  calcularDespesa,
  parsePlanilhaSalarios,
} from '@/services/salariosImportParser'
import { salvarLancamentoDespesa } from '@/services/despesas'
import {
  extrairHoleritesDoPdf,
  listarVinculosHolerite,
  salvarVinculoHolerite,
  type HoleriteRecebido,
} from './salariosHoleriteImport'
import { casarColaboradorPorNome } from '@/services/holeritesPdfParser'

// Resultado da extração com tolerância a falha: devolve holerites e páginas
// ilegíveis quando houver páginas puladas por erro; senão, só os holerites.
function éResultadoComIlegíveis(
  r: HoleriteRecebido[] | { holerites: HoleriteRecebido[]; paginasIlegiveis: number[] },
): r is { holerites: HoleriteRecebido[]; paginasIlegiveis: number[] } {
  return !Array.isArray(r) && !!r && Array.isArray((r as any).paginasIlegiveis)
}
import { LinhaSalario, rubricaLabel } from './salariosMensalLinha'
import {
  competênciaDe,
  últimoDiaDoMês,
  mesAtual,
  chaveLojaExibida,
  normalizarChave,
  normalizarNome,
  rótuloLoja,
  decisãoAplicaçãoHolerite,
  SEM_LOJA,
  type LojaOpcao,
} from './salariosMensalUtil'

const ID_IDEMPOTENTE = 'salarios_mensal'
export default function SalariosMensal() {
  const { toast } = useToast()

  const [mesFiltro, setMesFiltro] = useState<string>(mesAtual())
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [lojaAtuanteFiltro, setLojaAtuanteFiltro] = useState<string>('todas')
  const [lojas, setLojas] = useState<LojaOpcao[]>([])
  const [itens, setItens] = useState<SalarioMensalItem[]>([])
  const [carregando, setCarregando] = useState(true)
  const [importando, setImportando] = useState(false)
  const [lancando, setLancando] = useState(false)
  const [matrizGerando, setMatrizGerando] = useState(false)
  const arquivoRef = useRef<HTMLInputElement>(null)
  const pdfRef = useRef<HTMLInputElement>(null)
  const [holerites, setHolerites] = useState<HoleriteRecebido[]>([])
  const [vinculos, setVinculos] = useState<Map<string, string>>(new Map())
  const [colaboradores, setColaboradores] = useState<{ id: string; nome_completo: string }[]>([])
  const [processandoHolerites, setProcessandoHolerites] = useState(false)
  // Progresso da leitura do PDF: 'página N de M' no botão durante a importação.
  const [progressoHolerites, setProgressoHolerites] = useState<{
    atual: number
    total: number
  } | null>(null)
  const [nãoIdentificadosAberto, setNãoIdentificadosAberto] = useState(false)
  const [vincSel, setVincSel] = useState<Record<string, string>>({})
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set())
  // Motivo por holerite pendente (nome não casado, despesa já lançada com
  // valores, erro de gravação) — exibido no modal Não identificados.
  const [motivoPendente, setMotivoPendente] = useState<Map<string, string>>(new Map())

  const carregarLojas = useCallback(async () => {
    try {
      const recs = await pb
        .collection('lojas')
        .getFullList<{ id: string; codigo: string; nome: string }>({
          sort: 'codigo',
        })
      setLojas(recs.map((l) => ({ id: l.id, codigo: l.codigo, nome: l.nome })))
    } catch {
      toast({
        title: 'Erro ao carregar lojas',
        description: 'Não foi possível listar as lojas para os filtros.',
        variant: 'destructive',
      })
    }
  }, [toast])

  const recarregar = useCallback(
    async (mes: string) => {
      setCarregando(true)
      try {
        const lista = await listarSalariosMensal(mes)
        setItens(lista)
        const pagos = new Set(lista.filter((i) => i.status_pagamento === 'Pago').map((i) => i.id))
        setSelecionadas(pagos)
      } catch (e: any) {
        toast({
          title: 'Erro ao carregar salários',
          description: e?.message || 'Falha ao consultar a coleção salarios_mensal.',
          variant: 'destructive',
        })
        setItens([])
      } finally {
        setCarregando(false)
      }
    },
    [toast],
  )

  useEffect(() => {
    carregarLojas()
  }, [carregarLojas])

  useEffect(() => {
    recarregar(mesFiltro)
  }, [mesFiltro, recarregar])

  // Colaboradores + vínculos existentes (para casamento por nome e painel)
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const recs = await pb
          .collection('colaboradores')
          .getFullList<{ id: string; nome_completo: string }>({ sort: 'nome_completo' })
        if (vivo) setColaboradores(recs.map((r) => ({ id: r.id, nome_completo: r.nome_completo })))
      } catch {
        /* painel segue sem sugestão */
      }
      const v = await listarVinculosHolerite()
      if (vivo) setVinculos(v)
    })()
    return () => {
      vivo = false
    }
  }, [])

  // ===== matriz por colaborador: gera linha zerada para cada ATIVO no mês =====
  const gerarMatriz = useCallback(async () => {
    setMatrizGerando(true)
    try {
      const [a, m] = mesFiltro.split('-').map(Number)
      if (!a || !m) throw new Error('Mês inválido.')
      const fim = últimoDiaDoMês(mesFiltro)
      const ini = `${a}-${String(m).padStart(2, '0')}-01`
      const codigosLoja = new Map(
        lojas.map((l) => [l.id, normalizarChave(l.codigo) || normalizarChave(l.nome)]),
      )
      // Sem loja resolvível no cadastro: deixa VAZIO (nunca 'escritorio' por omissão).
      const codigoDe = (idLoja?: string): string => (idLoja ? codigosLoja.get(idLoja) || '' : '')

      // Ativos no mês: admitidos até o fim do mês, sem rescisão antes do fim.
      // data_rescisao só vale do contrato vigente; aqui basta rescisão >= fim.
      const recs = await pb.collection('colaboradores').getFullList<{
        id: string
        nome_completo: string
        situacao: string
        data_admissao?: string
        data_rescisao?: string
        loja_registro_id?: string
        loja_atuante_id?: string
      }>({
        filter: pb.filter("situacao = 'Ativo' && data_admissao <= {:fim}", { fim: fim }),
      })

      const ativos = recs.filter((c) => {
        if (c.data_admissao && c.data_admissao.slice(0, 10) > fim) return false
        if (c.data_rescisao && c.data_rescisao.slice(0, 10) < ini) return false
        return true
      })

      const existentes = await listarSalariosMensal(mesFiltro)
      const chaves = new Set(existentes.map((e) => chaveDe(e)))
      let criadas = 0
      for (const c of ativos) {
        const registro = codigoDe(c.loja_registro_id)
        const atuante = codigoDe(c.loja_atuante_id) || registro
        const payload: Omit<SalarioMensalItem, 'id' | 'created' | 'updated'> = {
          mes_pagto: mesFiltro,
          registro_loja: registro,
          loja_atuante: atuante,
          nome: c.nome_completo,
          salario_liquido: 0,
          por_fora: 0,
          comissoes: 0,
          vales: 0,
          adiantamento: 0,
          decimo_terceiro: 0,
          vale_transporte: 0,
          cred_pingo: 0,
          alimentacao: 0,
          combustivel: 0,
          pagamento: 0,
          status_pagamento: 'Pendente',
          ratear_retaguarda: false,
          despesa_lancada: false,
        }
        if (chaves.has(chaveDe(payload as SalarioMensalItem))) continue
        await criarSalarioMensal(payload)
        chaves.add(chaveDe(payload as SalarioMensalItem))
        criadas++
      }
      if (criadas > 0) {
        await recarregar(mesFiltro)
        toast({
          title: 'Matriz gerada',
          description: `${criadas} linha(s) de colaboradores ativos em ${competênciaDe(mesFiltro)}.`,
        })
      } else {
        toast({
          title: 'Matriz em dia',
          description: `Todos os colaboradores ativos já têm linha em ${competênciaDe(mesFiltro)}.`,
        })
      }
    } catch (e: any) {
      toast({
        title: 'Erro ao gerar matriz',
        description: e?.message || 'Falha ao listar colaboradores ativos.',
        variant: 'destructive',
      })
    } finally {
      setMatrizGerando(false)
    }
  }, [mesFiltro, lojas, recarregar, toast])

  // Gera a matriz automaticamente ao abrir um mês sem lançamentos.
  const geradaPara = useRef<string | null>(null)
  useEffect(() => {
    if (carregando) return
    if (itens.length > 0) {
      geradaPara.current = mesFiltro
      return
    }
    if (geradaPara.current === mesFiltro) return
    geradaPara.current = mesFiltro
    gerarMatriz()
  }, [carregando, itens.length, mesFiltro, gerarMatriz])

  // ===== filtros: loja de registro e loja atuante =====
  const opçõesLoja = useMemo(() => {
    const mapa = new Map<string, LojaOpcao>()
    itens.forEach((i) => {
      const ch = chaveLojaExibida(i.registro_loja)
      if (ch && !mapa.has(ch)) mapa.set(ch, { id: ch, codigo: i.registro_loja, nome: '' })
      const chA = chaveLojaExibida(i.loja_atuante)
      if (chA && !mapa.has(chA)) mapa.set(chA, { id: chA, codigo: i.loja_atuante, nome: '' })
    })
    lojas.forEach((l) => {
      const ch = chaveLojaExibida(l.codigo)
      if (ch && mapa.has(ch)) mapa.set(ch, { id: ch, codigo: l.codigo, nome: l.nome })
    })
    return Array.from(mapa.values()).sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'))
  }, [itens, lojas])

  const itensFiltrados = useMemo(
    () =>
      itens.filter((i) => {
        if (lojaFiltro !== 'todas' && chaveLojaExibida(i.registro_loja) !== lojaFiltro) return false
        if (lojaAtuanteFiltro !== 'todas' && chaveLojaExibida(i.loja_atuante) !== lojaAtuanteFiltro)
          return false
        return true
      }),
    [itens, lojaFiltro, lojaAtuanteFiltro],
  )

  // Grupos por loja de REGISTRO; linhas sem loja vão para o grupo 'Sem loja'
  const grupos = useMemo(() => {
    const mapa = new Map<string, SalarioMensalItem[]>()
    itensFiltrados.forEach((i) => {
      const ch = chaveLojaExibida(i.registro_loja) || SEM_LOJA
      if (!mapa.has(ch)) mapa.set(ch, [])
      mapa.get(ch)!.push(i)
    })
    return Array.from(mapa.entries()).map(([chave, lista]) => ({
      chave,
      lojaOpcao: opçõesLoja.find((o) => o.id === chave),
      lista,
    }))
  }, [itensFiltrados, opçõesLoja])

  const acumularRubricas = (acc: Record<RubricaSalarios, number>, i: SalarioMensalItem) => {
    acc['Salários'] += i.pagamento || 0
    acc['Vale Transporte'] += i.vale_transporte || 0
    acc['Alimentação'] += (i.cred_pingo || 0) + (i.alimentacao || 0)
    acc['Aux Combustível'] += i.combustivel || 0
    acc['13º Salário'] += i.decimo_terceiro || 0
  }

  const totaisPorRubrica = useMemo(() => {
    const acc: Record<RubricaSalarios, number> = {
      Salários: 0,
      'Vale Transporte': 0,
      Alimentação: 0,
      'Aux Combustível': 0,
      '13º Salário': 0,
    }
    itensFiltrados.forEach((i) => acumularRubricas(acc, i))
    Object.keys(acc).forEach((k) => {
      acc[k as RubricaSalarios] = Number(acc[k as RubricaSalarios].toFixed(2))
    })
    return acc
  }, [itensFiltrados])

  const totalDespesa = useMemo(
    () => Number(itensFiltrados.reduce((s, i) => s + calcularDespesa(i), 0).toFixed(2)),
    [itensFiltrados],
  )

  const lojasRateio = useMemo(() => {
    const lista: { cod: string; num: number }[] = []
    lojas.forEach((l) => {
      const m = /^l\s*(\d{1,2})$/.exec(normalizarChave(l.codigo))
      if (m) lista.push({ cod: l.codigo.trim(), num: Number(m[1]) })
    })
    return lista.sort((a, b) => a.num - b.num).map((x) => x.cod)
  }, [lojas])

  const pendentesLançamento = useMemo(
    () => itensFiltrados.filter((i) => !i.despesa_lancada),
    [itensFiltrados],
  )

  // ===== seleção (atestado de pagamento) =====
  const alternarSeleção = (id: string, marcado: boolean) => {
    setSelecionadas((prev) => {
      const novo = new Set(prev)
      if (marcado) novo.add(id)
      else novo.delete(id)
      return novo
    })
  }

  const selecionarTodas = (marcar: boolean) => {
    setSelecionadas((prev) => {
      const novo = new Set(prev)
      itensFiltrados.forEach((i) => {
        if (marcar) novo.add(i.id)
        else novo.delete(i.id)
      })
      return novo
    })
  }

  const todasMarcadas =
    itensFiltrados.length > 0 && itensFiltrados.every((i) => selecionadas.has(i.id))
  const algumaMarcada = itensFiltrados.some((i) => selecionadas.has(i.id))

  const linhasSelecionadas = useMemo(
    () => itensFiltrados.filter((i) => selecionadas.has(i.id)),
    [itensFiltrados, selecionadas],
  )
  const somaSelecionadas = useMemo(
    () => Number(linhasSelecionadas.reduce((s, i) => s + (i.pagamento || 0), 0).toFixed(2)),
    [linhasSelecionadas],
  )

  // ===== upload =====
  const aoEscolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportando(true)
    try {
      const buffer = await file.arrayBuffer()
      const { mes, linhas } = parsePlanilhaSalarios(buffer)
      const res = await importarSalariosMensal(linhas as LinhaImportacaoSalarios[])
      toast({
        title: 'Planilha importada',
        description: `Competência ${competênciaDe(mes)}: ${res.criados} novos, ${res.atualizados} atualizados, ${res.removidos} removidos.`,
      })
      if (mes !== mesFiltro) setMesFiltro(mes)
      else await recarregar(mes)
    } catch (err: any) {
      toast({
        title: 'Erro ao importar planilha',
        description: err?.message || 'Falha ao ler o arquivo.',
        variant: 'destructive',
      })
    } finally {
      setImportando(false)
      if (arquivoRef.current) arquivoRef.current.value = ''
    }
  }

  // ===== importar holerites em PDF =====
  // Regime de caixa: holerite da competência N é pago no início de N+1 — os
  // valores entram na grade do MÊS SELECIONADO NA TELA (mesFiltro), não na
  // competência do recibo. Procura a linha no mês da tela; se não houver,
  // tenta a competência do holerite como fallback; se não houver em nenhum
  // dos dois, CRIA a linha no mês da tela com os dados do recibo.
  const aplicarHolerite = async (
    h: HoleriteRecebido,
    colaboradorId: string | undefined,
    linhaAlvo?: SalarioMensalItem,
  ): Promise<{ resultado: 'atualizado' | 'criado' | ''; motivo?: string }> => {
    const comp = h.competencia || mesFiltro
    const v = h.valores
    const norm = normalizarNome(h.nome)
    const porVínculo = (lista: SalarioMensalItem[]) => {
      // vínculo manual: a linha é do colaborador escolhido, mesmo que o nome do recibo difira
      const colab = colaboradores.find((c) => c.id === colaboradorId)
      if (!colab) return undefined
      const normColab = normalizarNome(colab.nome_completo)
      return lista.find((i) => normalizarNome(i.nome) === normColab)
    }

    // 1) Regime de caixa: a linha do MÊS DA TELA (mês do pagamento)
    let alvo = linhaAlvo || itens.find((i) => normalizarNome(i.nome) === norm) || porVínculo(itens)

    // 2) Fallback: linha já existente na competência do holerite
    if (!alvo && comp !== mesFiltro) {
      const listaComp = await listarSalariosMensal(comp)
      alvo =
        listaComp.find((i) => normalizarNome(i.nome) === norm) || porVínculo(listaComp) || undefined
    }

    // 3) Nenhuma linha em nenhum dos dois meses: cria no mês da tela
    if (!alvo) {
      const registro = (h.registroLojaCodigo || '').trim()
      const base = {
        salario_liquido: v.salario_liquido ?? 0,
        adiantamento: v.adiantamento ?? 0,
        vale_transporte: v.vale_transporte ?? 0,
        alimentacao: v.alimentacao ?? 0,
        combustivel: v.combustivel ?? 0,
        decimo_terceiro: v.decimo_terceiro ?? 0,
        por_fora: v.por_fora ?? 0,
        comissoes: 0,
        vales: 0,
        cred_pingo: 0,
      }
      const criada = await criarSalarioMensal({
        mes_pagto: mesFiltro,
        registro_loja: registro,
        loja_atuante: registro,
        nome: h.nome,
        ...base,
        pagamento: calcularPagamento(base),
        status_pagamento: 'Pendente',
        ratear_retaguarda: false,
        despesa_lancada: false,
      })
      // A grade mostrada é a do mês da tela: entra direto no estado
      setItens((prev) => (prev.some((i) => i.id === criada.id) ? prev : [...prev, criada]))
      return { resultado: 'criado' }
    }

    // Despesa já lançada NÃO é reescrita — EXCETO quando a linha está ZERADA
    // (matriz gerada e lançada em despesas com a grade vazia): nesse caso o
    // preenchimento é permitido, a linha é DESBLOQUEADA (despesa_lancada=false)
    // e o resumo avisa que as despesas precisam ser relançadas. Linha com
    // valores reais e despesa lançada: bloqueada, com o MOTIVO no pendente
    // (nunca 'não identificado').
    const decisão = decisãoAplicaçãoHolerite(alvo)
    if (!decisão.permitir) return { resultado: '', motivo: decisão.motivo }
    const mesclado = {
      ...alvo,
      // O holerite é a FONTE DA VERDADE: campo que o PDF não trouxe é gravado 0
      // (limpa os valores sujos de imports antigos na reimportação).
      salario_liquido: v.salario_liquido ?? 0,
      adiantamento: v.adiantamento ?? 0,
      vale_transporte: v.vale_transporte ?? 0,
      alimentacao: v.alimentacao ?? 0,
      combustivel: v.combustivel ?? 0,
      decimo_terceiro: v.decimo_terceiro ?? 0,
      por_fora: v.por_fora ?? 0,
    }
    const atualizado = await atualizarSalarioMensal(alvo.id, {
      salario_liquido: mesclado.salario_liquido,
      adiantamento: mesclado.adiantamento,
      vale_transporte: mesclado.vale_transporte,
      alimentacao: mesclado.alimentacao,
      combustivel: mesclado.combustivel,
      decimo_terceiro: mesclado.decimo_terceiro,
      por_fora: mesclado.por_fora,
      pagamento: calcularPagamento(mesclado),
      // despesa_lancada=false quando a linha zerada é preenchida (relançar despesas)
      ...(decisão.desbloquear ? { despesa_lancada: false, despesa_lancada_em: '' } : {}),
      // status_pagamento NÃO vai no payload: preserva Pago/Agendado
    } as any)
    if (alvo.mes_pagto === mesFiltro) aplicarAtualização(atualizado)
    return { resultado: 'atualizado', motivo: decisão.desbloquear ? decisão.motivo : undefined }
  }

  const aoEscolherHolerites = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setProcessandoHolerites(true)
    setProgressoHolerites(null)
    try {
      const bruto = await extrairHoleritesDoPdf(file, {
        aoProgresso: (atual, total) => setProgressoHolerites({ atual, total }),
      })
      // Página que lançou erro é pulada e anotada; as demais seguem.
      const { recebidos, paginasIlegiveis, motivosIlegiveis } = éResultadoComIlegíveis(bruto)
        ? {
            recebidos: bruto.holerites,
            paginasIlegiveis: bruto.paginasIlegiveis,
            motivosIlegiveis: bruto.motivosIlegiveis || {},
          }
        : {
            recebidos: bruto as HoleriteRecebido[],
            paginasIlegiveis: [] as number[],
            motivosIlegiveis: {} as Record<number, string>,
          }
      if (!recebidos.length) {
        toast({
          title: 'Nenhum holerite reconhecido',
          description: 'Não encontrei recibos com nome e valores no PDF.',
        })
        return
      }
      const vinc = await listarVinculosHolerite()
      setVinculos(vinc)
      let ok = 0
      let criados = 0
      const pendentes: HoleriteRecebido[] = []
      const motivos = new Map<string, string>()
      let falhasHolerites = 0
      let desbloqueados = 0
      for (const h of recebidos) {
        // Tolerância por holerite: casar colaborador + gravar vínculo + aplicar
        // na grade falhando = vai para pendentes, os demais seguem. Antes,
        // uma falha aqui descartava tudo e disparava o toast vermelho.
        try {
          const norm = normalizarNome(h.nome)
          let colabId = vinc.get(norm)
          if (!colabId) {
            const casado = casarColaboradorPorNome(
              h.nome,
              colaboradores.map((c) => ({ ...c, situacao: 'Ativo' })) as any,
            )
            colabId = casado?.id
            if (colabId) {
              // grava o vínculo para valer nos meses seguintes
              salvarVinculoHolerite(h.nome, colabId).catch(() => undefined)
              setVinculos((prev) => new Map(prev).set(norm, colabId!))
            }
          }
          if (!colabId) {
            pendentes.push(h)
            motivos.set(h.chave, 'colaborador não encontrado para o nome do recibo')
            continue
          }
          const aplicado = await aplicarHolerite(h, colabId)
          if (aplicado.resultado) {
            ok++
            if (aplicado.resultado === 'criado') criados++
            if (aplicado.motivo) {
              desbloqueados++
              motivos.set(h.chave, aplicado.motivo)
            }
          } else {
            pendentes.push(h)
            motivos.set(h.chave, aplicado.motivo || 'linha da grade não encontrada')
          }
        } catch (erroHolerite: any) {
          console.warn('Holerite não aplicado:', h?.nome, erroHolerite)
          pendentes.push(h)
          motivos.set(
            h.chave,
            erroHolerite?.message ? `erro: ${erroHolerite.message}` : 'erro ao gravar na grade',
          )
          falhasHolerites++
        }
      }
      setHolerites(pendentes)
      setMotivoPendente(motivos)
      // Resumo: reconhecidos + páginas ilegíveis + falhas individuais, texto linear.
      // Motivo das ilegíveis aparece quando é falha de parse (razão social etc.).
      const resumoIlegíveis = paginasIlegiveis.length
        ? ` Páginas ilegíveis puladas: ${paginasIlegiveis.length} (${paginasIlegiveis
            .map((p) => (motivosIlegiveis?.[p] ? `${p}: ${motivosIlegiveis[p]}` : String(p)))
            .join('; ')}).`
        : ''
      const resumoFalhas = falhasHolerites
        ? ` Holerites com erro: ${falhasHolerites} (ficaram pendentes).`
        : ''
      // Regime de caixa: o resumo diz a competência de ORIGEM do recibo e o mês
      // de DESTINO (mês selecionado na tela) quando são diferentes.
      const origem = competênciaDe(recebidos[0].competencia || mesFiltro)
      const resumoRegime =
        origem !== competênciaDe(mesFiltro)
          ? ` Regime de caixa: recibos de ${origem} preenchidos em ${competênciaDe(mesFiltro)}.`
          : ''
      const resumoCriados = criados ? ` ${criados} linha(s) nova(s) criada(s) na grade.` : ''
      const resumoDesbloqueio = desbloqueados
        ? ` ${desbloqueados} linha(s) com despesa lançada sobre grade zerada foram preenchidas e desbloqueadas — relance as despesas do mês.`
        : ''
      toast({
        title: 'Holerites processados',
        description: `${recebidos.length} holerite(s) reconhecido(s); ${ok} preenchido(s) na grade; ${pendentes.length} não identificado(s).${resumoCriados}${resumoRegime}${resumoIlegíveis}${resumoFalhas}${resumoDesbloqueio}`,
        variant: pendentes.length ? undefined : undefined,
      })
      // Recarga da grade não pode abortar/ocultar o sucesso da importação.
      if (ok > 0) {
        try {
          await recarregar(mesFiltro)
        } catch (erroRecarga) {
          console.warn('Falha ao recarregar a grade após importar holerites:', erroRecarga)
        }
      }
    } catch (err: any) {
      // Origem visível: além da mensagem, as 3 primeiras linhas da stack
      // apontam o passo exato que falhou (ex.: 'Invalid array length').
      const stack = err?.stack ? String(err.stack).split('\n').slice(0, 3).join(' | ') : ''
      toast({
        title: 'Erro ao importar holerites',
        description: [err?.message || 'Falha ao ler o PDF.', stack].filter(Boolean).join(' — '),
        variant: 'destructive',
      })
    } finally {
      setProcessandoHolerites(false)
      setProgressoHolerites(null)
      if (pdfRef.current) pdfRef.current.value = ''
    }
  }

  const vincularHolerite = async (h: HoleriteRecebido, colaboradorId: string) => {
    try {
      await salvarVinculoHolerite(h.nome, colaboradorId)
      setVinculos((prev) => new Map(prev).set(normalizarNome(h.nome), colaboradorId))
      const aplicado = await aplicarHolerite(h, colaboradorId)
      setHolerites((prev) => prev.filter((x) => x.chave !== h.chave))
      toast({
        title: aplicado.resultado ? 'Holerite vinculado e preenchido' : 'Vínculo gravado',
        description: aplicado.resultado
          ? `${h.nome} vinculado à grade de ${competênciaDe(mesFiltro)}; os próximos meses já casam sozinhos.${aplicado.motivo ? ' Obs: as despesas do mês precisam ser relançadas (lançadas sobre grade zerada).' : ''}`
          : `${h.nome} vinculado, mas não foi possível criar a linha em ${competênciaDe(mesFiltro)}.${aplicado.motivo ? ` Motivo: ${aplicado.motivo}.` : ''}`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao vincular',
        description: e?.message || 'Não foi possível gravar o vínculo.',
        variant: 'destructive',
      })
    }
  }

  // ===== edição (pagamento / status / rateio) =====
  const aplicarAtualização = (atualizado: SalarioMensalItem) => {
    setItens((prev) => prev.map((i) => (i.id === atualizado.id ? atualizado : i)))
    if (atualizado.status_pagamento !== 'Pago') {
      setSelecionadas((prev) => {
        if (!prev.has(atualizado.id)) return prev
        const novo = new Set(prev)
        novo.delete(atualizado.id)
        return novo
      })
    }
  }

  const salvarPagamento = async (item: SalarioMensalItem, novoPagamento: number) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, {
        pagamento: Number(novoPagamento.toFixed(2)),
      })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar pagamento',
        description: e?.message || 'Não foi possível gravar o pagamento.',
        variant: 'destructive',
      })
    }
  }

  const recalcularPagamento = async (item: SalarioMensalItem) => {
    const calculado = calcularPagamento(item)
    await salvarPagamento(item, calculado)
    toast({
      title: 'Pagamento recalculado',
      description: `Fórmula aplicada: líquido + por fora + comissões − vales = ${formatarMoeda(calculado)}.`,
    })
  }

  const mudarStatus = async (item: SalarioMensalItem, novo: StatusPagamentoExibicao) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { status_pagamento: novo })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao mudar status',
        description: e?.message || 'Não foi possível gravar o status.',
        variant: 'destructive',
      })
    }
  }

  // Atestar pagamento por checkbox: Pendente/Agendado → Pago; desmarcar volta a Pendente
  const alternarAtestado = async (item: SalarioMensalItem, atestado: boolean) => {
    const novo: StatusPagamentoExibicao = atestado ? 'Pago' : 'Pendente'
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { status_pagamento: novo })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao atestar pagamento',
        description: e?.message || 'Não foi possível gravar o status.',
        variant: 'destructive',
      })
    }
  }

  const mudarLojaAtuante = async (item: SalarioMensalItem, código: string) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { loja_atuante: código })
      aplicarAtualização(atualizado)
      toast({ title: 'Loja atuante atualizada', description: `${item.nome} → ${código}.` })
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar loja atuante',
        description: e?.message || 'Não foi possível gravar a loja atuante.',
        variant: 'destructive',
      })
    }
  }

  const mudarRateio = async (item: SalarioMensalItem, novo: boolean) => {
    try {
      const atualizado = await atualizarSalarioMensal(item.id, { ratear_retaguarda: novo })
      aplicarAtualização(atualizado)
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar rateio',
        description: e?.message || 'Não foi possível gravar o rateio.',
        variant: 'destructive',
      })
    }
  }

  const excluir = async (item: SalarioMensalItem) => {
    try {
      await excluirSalarioMensal(item.id)
      setItens((prev) => prev.filter((i) => i.id !== item.id))
      setSelecionadas((prev) => {
        const novo = new Set(prev)
        novo.delete(item.id)
        return novo
      })
      toast({ title: 'Linha excluída', description: `${item.nome} removido do mês.` })
    } catch (e: any) {
      toast({
        title: 'Erro ao excluir',
        description: e?.message || 'Não foi possível excluir a linha.',
        variant: 'destructive',
      })
    }
  }

  // ===== lançamento manual =====
  const [manualAberto, setManualAberto] = useState(false)
  const [manualNome, setManualNome] = useState('')
  const [manualRegistro, setManualRegistro] = useState('')
  const [manualAtuante, setManualAtuante] = useState('')
  const [manualSalvando, setManualSalvando] = useState(false)
  const camposIniciais: Record<string, string> = {
    salario_liquido: '',
    por_fora: '',
    comissoes: '',
    vales: '',
    adiantamento: '',
    decimo_terceiro: '',
    vale_transporte: '',
    cred_pingo: '',
    alimentacao: '',
    combustivel: '',
  }
  const [manualCampos, setManualCampos] = useState(camposIniciais)

  const salvarManual = async () => {
    const num = (s: string) => {
      const n = parseFloat(
        String(s || '')
          .replace(/\./g, '')
          .replace(',', '.'),
      )
      return Number.isFinite(n) ? n : 0
    }
    const c = manualCampos
    const base = {
      mes_pagto: mesFiltro,
      registro_loja: manualRegistro.trim(),
      loja_atuante: manualAtuante.trim() || manualRegistro.trim(),
      nome: manualNome.trim(),
      salario_liquido: num(c.salario_liquido),
      por_fora: num(c.por_fora),
      comissoes: num(c.comissoes),
      vales: num(c.vales),
      adiantamento: num(c.adiantamento),
      decimo_terceiro: num(c.decimo_terceiro),
      vale_transporte: num(c.vale_transporte),
      cred_pingo: num(c.cred_pingo),
      alimentacao: num(c.alimentacao),
      combustivel: num(c.combustivel),
    }
    if (!base.nome) {
      toast({ title: 'Nome obrigatório', description: 'Informe o nome do colaborador.' })
      return
    }
    setManualSalvando(true)
    try {
      const criado = await criarSalarioMensal({
        ...base,
        pagamento: calcularPagamento(base),
        status_pagamento: 'Pendente',
        ratear_retaguarda: false,
        despesa_lancada: false,
      } as any)
      setItens((prev) => [...prev, criado])
      setManualAberto(false)
      toast({
        title: 'Lançamento manual gravado',
        description: `${criado.nome} em ${competênciaDe(mesFiltro)}.`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao gravar',
        description: e?.message || 'Não foi possível gravar o lançamento manual.',
        variant: 'destructive',
      })
    } finally {
      setManualSalvando(false)
    }
  }

  // ===== lançar despesas =====
  const buscarIdGrupoFuncionários = async (): Promise<string | undefined> => {
    try {
      const recs = await pb
        .collection('despesas_grupos')
        .getFullList<{ id: string; nome: string }>()
      const alvo = recs.find((g) => normalizarChave(g.nome) === 'funcionarios')
      return alvo?.id
    } catch {
      return undefined
    }
  }

  const mapaLojasPorCódigo = async (): Promise<Map<string, string>> => {
    const mapa = new Map<string, string>()
    try {
      const recs = await pb
        .collection('lojas')
        .getFullList<{ id: string; codigo: string; apelidos?: string[] }>({ sort: 'codigo' })
      const codigosEsc = ['escritorio', 'esc', 'retaguarda', 'ret', 'matriz']
      recs.forEach((l) => {
        mapa.set(normalizarChave(l.codigo), l.id)
        ;(l.apelidos || []).forEach((a) => mapa.set(normalizarChave(a), l.id))
        if (codigosEsc.includes(normalizarChave(l.codigo))) {
          codigosEsc.forEach((k) => mapa.set(k, l.id))
        }
      })
    } catch {
      /* segue sem mapa completo */
    }
    return mapa
  }

  const localizarLançamento = async (obsIdem: string): Promise<{ id: string } | null> => {
    try {
      const recs = await pb.collection('despesas_lancamentos').getList(1, 1, {
        filter: pb.filter('observacao = {:obs}', { obs: obsIdem }),
      })
      return recs.items.length > 0 ? { id: recs.items[0].id } : null
    } catch {
      return null
    }
  }

  // Núcleo do lançamento (usado pelo mês inteiro e pelas selecionadas)
  const lançarLinhas = async (alvo: SalarioMensalItem[], títuloOk: string) => {
    setLancando(true)
    let ok = 0
    let jáLançados = 0
    const erros: string[] = []
    try {
      const [idGrupo, mapaLoja] = await Promise.all([
        buscarIdGrupoFuncionários(),
        mapaLojasPorCódigo(),
      ])
      const dataLanc = últimoDiaDoMês(mesFiltro)
      const usuarioId = pb.authStore.record?.id || pb.authStore.model?.id || ''
      const usuarioNome = (pb.authStore.record as any)?.name || 'Usuário'
      const linhas = new Map<string, number>()
      alvo.forEach((it) => {
        montarDespesasLinha(it, lojasRateio).forEach((l) => {
          const k = `${l.loja}||${l.rubrica}`
          linhas.set(k, (linhas.get(k) || 0) + l.valor)
        })
      })
      for (const [chave, valor] of linhas) {
        const sep = chave.indexOf('||')
        const lojaCod = chave.slice(0, sep)
        const rubrica = chave.slice(sep + 2)
        if (!valor) continue
        const lojaId = mapaLoja.get(normalizarChave(lojaCod))
        if (!lojaId) {
          erros.push(`Loja "${lojaCod}" não encontrada no cadastro`)
          continue
        }
        const descNome = `Salários ${rubricaLabel(rubrica as RubricaSalarios)} — ${competênciaDe(mesFiltro)}`
        const obsIdem = `${ID_IDEMPOTENTE}|${mesFiltro}|${lojaCod}|${rubrica}`
        try {
          const existente = await localizarLançamento(obsIdem)
          await salvarLancamentoDespesa({
            id: existente?.id,
            tipo: 'despesa',
            classificacao: 'Despesa',
            loja_id: lojaId,
            data: dataLanc,
            competencia: competênciaDe(mesFiltro),
            grupo_id: idGrupo,
            fornecedor_id: undefined,
            fornecedor_nome: descNome,
            valor: Number(valor.toFixed(2)),
            observacao: obsIdem,
            qtd_parcelas: 1,
            usuario_id: usuarioId,
            usuario_nome: usuarioNome,
            motivo_auditoria: existente
              ? 'Reclique — atualização do lançamento de salários'
              : undefined,
          } as any)
          ok++
        } catch (e: any) {
          erros.push(`${lojaCod}/${rubrica}: ${e?.message || 'erro'}`)
        }
      }
      const agoraIso = new Date().toISOString()
      const aMarcar = alvo.filter((it) => !it.despesa_lancada)
      jáLançados = alvo.length - aMarcar.length
      await Promise.all(
        aMarcar.map((it) =>
          atualizarSalarioMensal(it.id, {
            despesa_lancada: true,
            despesa_lancada_em: agoraIso,
          } as any).catch(() => undefined),
        ),
      )
      setItens((prev) =>
        prev.map((i) =>
          aMarcar.some((a) => a.id === i.id)
            ? { ...i, despesa_lancada: true, despesa_lancada_em: agoraIso }
            : i,
        ),
      )
      toast({
        title: erros.length ? 'Lançamento com pendências' : títuloOk,
        description: `${ok} lançamento(s) gravado(s) em /despesas; ${jáLançados} já constavam como lançados (competência ${competênciaDe(mesFiltro)}).${erros.length ? ` Erros: ${erros.slice(0, 3).join('; ')}` : ''}`,
        variant: erros.length ? 'destructive' : undefined,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao lançar despesas',
        description: e?.message || 'Falha geral no lançamento.',
        variant: 'destructive',
      })
    } finally {
      setLancando(false)
    }
  }

  const lancarDespesas = () => lançarLinhas(itensFiltrados, 'Despesas do mês lançadas')
  const lancarSelecionadas = () => {
    if (linhasSelecionadas.length === 0) return
    lançarLinhas(linhasSelecionadas, 'Despesas das selecionadas lançadas')
  }

  // Filtro de mês: Select com 12 meses + navegação entre anos
  const [anoRef, setAnoRef] = useState(() => Number(mesAtual().slice(0, 4)))
  const mesesNomes = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]
  const mêsSelecionado = Number(mesFiltro.slice(5, 7))
  const anoSelecionado = Number(mesFiltro.slice(0, 4))
  const trocarMês = (m: number) => setMesFiltro(`${anoSelecionado}-${String(m).padStart(2, '0')}`)
  const trocarAno = (a: number) => setMesFiltro(`${a}-${String(mêsSelecionado).padStart(2, '0')}`)

  const opçãoAtuante = (i: SalarioMensalItem) => {
    const ch = chaveLojaExibida(i.loja_atuante)
    return ch ? opçõesLoja.find((o) => o.id === ch) : undefined
  }

  return (
    <div className="min-h-dvh bg-slate-50 p-4 md:p-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Salários Mensais</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Pagamentos por loja de registro, despesa por loja atuante e lançamento em despesas.
            </p>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl">
              Marcar o checkbox atesta o pagamento. A despesa só entra em /despesas ao clicar em
              Lançar despesas (por loja × grupo de despesa; Retaguarda diluída entre as lojas)
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-3xl">
              Pagamento = líquido + por fora + comissões − vales, serve para agendamento bancário.
              Despesa = pagamento + VT + alimentação (com Cred Pingo) + combustível + 13º, lançada
              na loja atuante.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="filtro-mes" className="text-xs text-slate-600 whitespace-nowrap">
                Mês
              </Label>
              <Select value={String(mêsSelecionado)} onValueChange={(v) => trocarMês(Number(v))}>
                <SelectTrigger id="filtro-mes" className="h-8 w-[130px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {mesesNomes.map((nome, idx) => (
                    <SelectItem key={nome} value={String(idx + 1)}>
                      {nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 text-xs"
                onClick={() => trocarAno(anoSelecionado - 1)}
                aria-label="Ano anterior"
              >
                ‹
              </Button>
              <Input
                id="filtro-ano"
                type="number"
                value={anoSelecionado}
                onChange={(e) => {
                  const a = Number(e.target.value)
                  if (a >= 2000 && a <= 2100) trocarAno(a)
                }}
                className="h-8 w-[80px] text-xs"
                aria-label="Ano"
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 text-xs"
                onClick={() => trocarAno(anoSelecionado + 1)}
                aria-label="Ano seguinte"
              >
                ›
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="filtro-loja" className="text-xs text-slate-600 whitespace-nowrap">
                Loja
              </Label>
              <Select value={lojaFiltro} onValueChange={setLojaFiltro}>
                <SelectTrigger id="filtro-loja" className="h-8 w-[170px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as lojas</SelectItem>
                  {opçõesLoja.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {rótuloLoja(o, o.codigo)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="filtro-atuante" className="text-xs text-slate-600 whitespace-nowrap">
                Loja atuante
              </Label>
              <Select value={lojaAtuanteFiltro} onValueChange={setLojaAtuanteFiltro}>
                <SelectTrigger id="filtro-atuante" className="h-8 w-[170px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as lojas</SelectItem>
                  {opçõesLoja.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {rótuloLoja(o, o.codigo)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <input
              ref={arquivoRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={aoEscolherArquivo}
              aria-label="Planilha de salários"
            />
            <input
              ref={pdfRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={aoEscolherHolerites}
              aria-label="Holerites em PDF"
            />
            <Button
              size="sm"
              onClick={() => arquivoRef.current?.click()}
              disabled={importando}
              className="h-8 text-xs"
            >
              {importando ? 'Importando…' : 'Importar planilha'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => pdfRef.current?.click()}
              disabled={processandoHolerites}
              className="h-8 text-xs"
            >
              {processandoHolerites
                ? progressoHolerites
                  ? `Lendo PDF… página ${progressoHolerites.atual} de ${progressoHolerites.total}`
                  : 'Lendo PDF…'
                : 'Importar holerites (PDF)'}
            </Button>
            {holerites.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setNãoIdentificadosAberto(true)}
                className="h-8 text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                Não identificados ({holerites.length})
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={gerarMatriz}
              disabled={matrizGerando}
              className="h-8 text-xs"
            >
              {matrizGerando ? 'Gerando matriz…' : 'Gerar matriz dos ativos'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setManualAberto(true)}
              className="h-8 text-xs"
            >
              Lançamento manual
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={lancarDespesas}
              disabled={lancando || itensFiltrados.length === 0}
              className="h-8 text-xs"
            >
              {lancando
                ? 'Lançando…'
                : pendentesLançamento.length > 0
                  ? `Lançar despesas do mês inteiro (${pendentesLançamento.length})`
                  : 'Reprocessar despesas do mês'}
            </Button>
          </div>
        </div>

        {carregando ? (
          <p className="text-sm text-slate-500 py-8 text-center">Carregando salários…</p>
        ) : itens.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-slate-500">
              Nenhum lançamento para {competênciaDe(mesFiltro)}. Importe a planilha ou faça um
              lançamento manual.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            {grupos.map((g) => {
              const éSemLoja = g.chave === SEM_LOJA
              const totaisGrupo: Record<RubricaSalarios, number> = {
                Salários: 0,
                'Vale Transporte': 0,
                Alimentação: 0,
                'Aux Combustível': 0,
                '13º Salário': 0,
              }
              let despesaGrupo = 0
              g.lista.forEach((i) => {
                acumularRubricas(totaisGrupo, i)
                despesaGrupo += calcularDespesa(i)
              })
              return (
                <Card key={g.chave}>
                  <CardContent className="p-0">
                    <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-100/70">
                      <h2
                        className={
                          éSemLoja
                            ? 'text-sm font-bold text-amber-700'
                            : 'text-sm font-bold text-slate-800'
                        }
                      >
                        {éSemLoja
                          ? `${SEM_LOJA} — corrija a loja de registro/atuante no cadastro ou abaixo`
                          : rótuloLoja(g.lojaOpcao, g.chave)}
                      </h2>
                      <p className="text-xs text-slate-600">
                        Despesa do grupo: {formatarMoeda(Number(despesaGrupo.toFixed(2)))}
                      </p>
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs w-8" aria-label="Coluna de seleção" />
                          <TableHead className="text-xs">Colaborador</TableHead>
                          <TableHead className="text-xs">Loja atuante</TableHead>
                          <TableHead className="text-xs text-right">Líquido</TableHead>
                          <TableHead className="text-xs text-right">Por fora</TableHead>
                          <TableHead className="text-xs text-right">Comissões</TableHead>
                          <TableHead className="text-xs text-right">Vales</TableHead>
                          <TableHead className="text-xs text-right">13º</TableHead>
                          <TableHead className="text-xs text-right">VT</TableHead>
                          <TableHead className="text-xs text-right">Cred Pingo</TableHead>
                          <TableHead className="text-xs text-right">Alimentação</TableHead>
                          <TableHead className="text-xs text-right">Combustível</TableHead>
                          <TableHead className="text-xs text-right">
                            Pagamento (agendamento)
                          </TableHead>
                          <TableHead className="text-xs">
                            <span className="flex items-center gap-1.5">
                              <Checkbox
                                checked={todasMarcadas}
                                onCheckedChange={(v) => selecionarTodas(v === true)}
                                aria-label="Selecionar todas as linhas visíveis"
                              />
                              Status
                            </span>
                          </TableHead>
                          <TableHead className="text-xs text-right">
                            Despesa (loja atuante)
                          </TableHead>
                          <TableHead className="text-xs">Rateio retaguarda</TableHead>
                          <TableHead className="text-xs text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {g.lista.map((item) => (
                          <LinhaSalario
                            key={item.id}
                            item={item}
                            lojasRateio={lojasRateio}
                            lojas={opçõesLoja}
                            marcado={selecionadas.has(item.id)}
                            onAlternarSeleção={alternarSeleção}
                            onAtestar={alternarAtestado}
                            onMudarLojaAtuante={mudarLojaAtuante}
                            onSalvarPagamento={salvarPagamento}
                            onRecalcular={recalcularPagamento}
                            onMudarStatus={mudarStatus}
                            onMudarRateio={mudarRateio}
                            onExcluir={excluir}
                            onAtualizado={aplicarAtualização}
                          />
                        ))}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="bg-slate-100/70">
                          <TableCell className="text-xs font-bold" colSpan={3}>
                            Total {éSemLoja ? SEM_LOJA : rótuloLoja(g.lojaOpcao, g.chave)}
                          </TableCell>
                          {RUBRICAS_SALARIOS.map((r) => (
                            <TableCell key={r} className="text-xs text-right font-bold">
                              {formatarMoeda(totaisGrupo[r])}
                            </TableCell>
                          ))}
                          <TableCell className="text-xs" />
                          <TableCell className="text-xs text-right font-bold">
                            {formatarMoeda(Number(despesaGrupo.toFixed(2)))}
                          </TableCell>
                          <TableCell className="text-xs" colSpan={2} />
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </CardContent>
                </Card>
              )
            })}

            <Card>
              <CardContent className="p-4 space-y-3">
                <h2 className="text-sm font-bold text-slate-800 mb-2">Totais gerais por rubrica</h2>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                  {RUBRICAS_SALARIOS.map((r) => (
                    <div key={r} className="border rounded p-2 bg-white">
                      <p className="text-slate-500">{rubricaLabel(r)}</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {formatarMoeda(totaisPorRubrica[r])}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-slate-700">
                  Despesa total do mês: {formatarMoeda(totalDespesa)}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2 border-t">
                  <Button
                    size="sm"
                    onClick={lancarSelecionadas}
                    disabled={lancando || linhasSelecionadas.length === 0}
                    className="h-8 text-xs"
                  >
                    {lancando
                      ? 'Lançando…'
                      : `Lançar despesas das selecionadas (${linhasSelecionadas.length})`}
                  </Button>
                  {linhasSelecionadas.length > 0 && (
                    <p className="text-xs text-slate-700">
                      {linhasSelecionadas.length} linha(s) marcada(s) · soma do Pagamento
                      (agendamento):{' '}
                      <span className="font-bold">{formatarMoeda(somaSelecionadas)}</span>
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <Dialog open={manualAberto} onOpenChange={setManualAberto}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lançamento manual</DialogTitle>
            <DialogDescription>
              Competência {competênciaDe(mesFiltro)}. Pagamento = líquido + por fora + comissões −
              vales.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label htmlFor="manual-nome">Nome</Label>
              <Input
                id="manual-nome"
                value={manualNome}
                onChange={(e) => setManualNome(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="manual-registro">Loja de registro</Label>
              <Input
                id="manual-registro"
                value={manualRegistro}
                onChange={(e) => setManualRegistro(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="manual-atuante">Loja atuante</Label>
              <Input
                id="manual-atuante"
                value={manualAtuante}
                onChange={(e) => setManualAtuante(e.target.value)}
                autoComplete="off"
                placeholder="Se vazio, usa a loja de registro"
              />
            </div>
            {(
              [
                ['salario_liquido', 'Líquido'],
                ['por_fora', 'Por fora'],
                ['comissoes', 'Comissões'],
                ['vales', 'Vales'],
                ['adiantamento', 'Adiantamento'],
                ['decimo_terceiro', '13º Salário'],
                ['vale_transporte', 'Vale Transporte'],
                ['cred_pingo', 'Cred Pingo'],
                ['alimentacao', 'Alimentação'],
                ['combustivel', 'Combustível'],
              ] as const
            ).map(([campo, rótulo]) => (
              <div key={campo} className="space-y-1">
                <Label htmlFor={`manual-${campo}`}>{rótulo}</Label>
                <Input
                  id={`manual-${campo}`}
                  inputMode="decimal"
                  value={manualCampos[campo]}
                  onChange={(e) =>
                    setManualCampos((prev) => ({ ...prev, [campo]: e.target.value }))
                  }
                  autoComplete="off"
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={salvarManual} disabled={manualSalvando}>
              {manualSalvando ? 'Gravando…' : 'Gravar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={nãoIdentificadosAberto} onOpenChange={setNãoIdentificadosAberto}>
        <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Holerites não identificados</DialogTitle>
            <DialogDescription>
              Vincule cada recibo ao colaborador correspondente. O vínculo fica gravado e vale para
              os meses seguintes.
            </DialogDescription>
          </DialogHeader>
          {holerites.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Nenhum holerite pendente de identificação.
            </p>
          ) : (
            <div className="space-y-4">
              {holerites.map((h) => (
                <div key={h.chave} className="border rounded p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{h.nome}</p>
                      <p className="text-xs text-slate-500">
                        {h.registroLojaCodigo && `${h.registroLojaCodigo} · `}
                        {h.competencia ? competênciaDe(h.competencia) : 'competência não lida'}
                        {' · '}
                        líquido {formatarMoeda(h.valores.salario_liquido || 0)}
                      </p>
                      {motivoPendente.get(h.chave) && (
                        <p className="text-xs text-slate-600 mt-1">
                          Motivo: {motivoPendente.get(h.chave)}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-0.5 text-xs text-slate-600">
                    <span>Adiantamento: {formatarMoeda(h.valores.adiantamento || 0)}</span>
                    <span>VT: {formatarMoeda(h.valores.vale_transporte || 0)}</span>
                    <span>Alimentação: {formatarMoeda(h.valores.alimentacao || 0)}</span>
                    <span>Combustível: {formatarMoeda(h.valores.combustivel || 0)}</span>
                    <span>13º: {formatarMoeda(h.valores.decimo_terceiro || 0)}</span>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <Label htmlFor={`vinc-${h.chave}`}>Colaborador</Label>
                      <Select
                        value={vincSel[h.chave] || ''}
                        onValueChange={(v) => setVincSel((prev) => ({ ...prev, [h.chave]: v }))}
                      >
                        <SelectTrigger id={`vinc-${h.chave}`} className="h-8 text-xs">
                          <SelectValue placeholder="Selecione o colaborador" />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          {colaboradores.map((c) => (
                            <SelectItem key={c.id} value={c.id} className="text-xs">
                              {c.nome_completo}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!vincSel[h.chave]}
                      onClick={() => {
                        const id = vincSel[h.chave]
                        if (id) vincularHolerite(h, id)
                      }}
                    >
                      Vincular e preencher
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNãoIdentificadosAberto(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
