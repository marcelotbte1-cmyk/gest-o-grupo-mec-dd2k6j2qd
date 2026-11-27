/**
 * Despesa CMV automática na DRE ao auditar — módulos Pix Fornecedor e
 * Fornecedor (L06/L11). Mesmo mecanismo do Cartão da Empresa e do Caixinha:
 * gerarDespesasDoLancamento/salvarLancamentoDespesa gravam na DRE e os ids das
 * despesas criadas ficam em despesas_geradas_ids do lançamento de origem.
 *
 * Regra do usuário: estes módulos pagam SOMENTE CMV — a despesa nasce com
 * classificacao 'CMV' e tipo 'fornecedor'. Despesas comuns continuam entrando
 * pelo Caixinha (que não é alterado).
 *
 * Idempotência: se despesas_geradas_ids já existe e não é re-auditoria, não
 * duplica. Re-auditar (regerar=true) desfaz a despesa vinculada — preservando
 * parcela Paga, como no Cartão — e regenera com o valor atual.
 *
 * Destino (CANAIS/COZINHA): quando `partes` vem preenchido, gera uma despesa por
 * loja com o valor de cada parte; sem `partes`, usa a loja única do lançamento.
 */
import pb from '@/lib/pocketbase/client'
import { extrairParteDataIso } from '@/lib/datasBr'
import { salvarLancamentoDespesa, listarDespesasFornecedores } from '@/services/despesas'
import { mesmoNomeFornecedor } from '@/services/cartaoEmpresaService'

interface ParcelaMinima {
  id: string
  status: string
  valor: number
}

/** Resolve o fornecedor da DRE pelo nome (mesma dedup por nome do Cartão). */
async function resolverFornecedorDrePorNome(nome: string): Promise<string | undefined> {
  const nomeLimpo = (nome || '').trim()
  if (!nomeLimpo) return undefined
  try {
    const fornecedores = await listarDespesasFornecedores(true)
    const achado = fornecedores.find((f) =>
      mesmoNomeFornecedor(f.nome_padronizado || '', nomeLimpo),
    )
    return achado?.id || undefined
  } catch (err) {
    console.warn('Aviso ao resolver fornecedor da DRE por nome (CMV auditoria):', err)
    return undefined
  }
}

/**
 * Desfaz a despesa vinculada a um lançamento auditado. Se houver parcela Paga,
 * preserva o lançamento da DRE (e devolve o id) — igual ao Cartão da Empresa.
 */
export async function desfazerDespesaCmv(
  despesaId: string,
  usuario?: { usuario_id?: string; usuario_nome?: string },
): Promise<string | null> {
  let lancDre: any = null
  try {
    lancDre = await pb.collection('despesas_lancamentos').getOne(despesaId)
  } catch {
    return null // já não existe — idempotente
  }

  let parcelas: ParcelaMinima[] = []
  try {
    parcelas = await pb
      .collection('despesas_parcelas')
      .getFullList<ParcelaMinima>({ filter: `lancamento_id = '${despesaId}'` })
  } catch {
    parcelas = []
  }

  if (!parcelas.some((p) => p.status === 'Paga')) {
    for (const p of parcelas) {
      try {
        await pb.collection('despesas_parcelas').delete(p.id)
      } catch {
        /* segue */
      }
    }
    try {
      await pb.collection('despesas_lancamentos').delete(despesaId)
    } catch {
      /* segue */
    }
    return null
  }

  // Parcela Paga: preserva; se o valor mudou, reequilibra as pendentes
  const pagas = parcelas.filter((p) => p.status === 'Paga')
  const pendentes = parcelas.filter((p) => p.status !== 'Paga')
  const totalPago = pagas.reduce((acc, p) => acc + (p.valor || 0), 0)
  const diferencaCentavos = Math.round(lancDre?.valor || 0) * 100 - Math.round(totalPago * 100)

  if (pendentes.length > 0 && diferencaCentavos !== 0) {
    const porParcela = diferencaCentavos > 0 ? Math.floor(diferencaCentavos / pendentes.length) : 0
    let restante = diferencaCentavos > 0 ? diferencaCentavos - porParcela * pendentes.length : 0
    for (const p of pendentes) {
      let centavos = porParcela
      if (restante > 0) {
        centavos += 1
        restante -= 1
      }
      if (centavos === 0) continue
      try {
        await pb.collection('despesas_parcelas').update(p.id, { valor: centavos / 100 })
      } catch {
        /* segue */
      }
    }
  }

  try {
    await pb.collection('despesas_lancamentos').update(despesaId, {
      atualizado_por_id: usuario?.usuario_id || null,
      atualizado_por_nome: usuario?.usuario_nome || '',
    })
  } catch {
    /* segue */
  }

  return despesaId
}

/**
 * Gera (ou regenera) a despesa CMV na DRE de um lançamento auditado
 * (Pix Fornecedor ou Fornecedor). Idempotente; re-auditar desfaz e regenera,
 * preservando parcela Paga. Competência fechada bloqueia a gravação da DRE.
 */
export async function gerarDespesaCmvDaAuditoria(params: {
  origem: 'pix_fornecedor' | 'fornecedores'
  id: string
  lojaId: string
  data: string // AAAA-MM-DD (PIX) — para fornecedor_valores usa o primeiro dia do mês
  competencia: string // AAAA-MM
  fornecedorNome: string
  valor: number
  descricao?: string
  /** Partes por loja (destino CANAIS/COZINHA). Sem partes: loja única com o valor total. */
  partes?: Array<{ lojaId: string; valor: number }>
  despesasGeradasIds?: string[]
  regerar?: boolean
  usuario_id?: string
  usuario_nome?: string
  competenciaFechada?: boolean
}): Promise<{ idsDespesas: string[]; criadas: number; preservadas: number }> {
  const idsAntigos = (params.despesasGeradasIds || []).filter(Boolean)

  // Idempotência: já geradas e sem re-auditoria — não duplica
  if (!params.regerar && idsAntigos.length > 0) {
    return { idsDespesas: idsAntigos, criadas: 0, preservadas: 0 }
  }

  // Competência fechada não recebe despesa nova (o front também bloqueia)
  if (params.competenciaFechada) {
    return { idsDespesas: idsAntigos, criadas: 0, preservadas: idsAntigos.length }
  }

  const fornecedorDreId = await resolverFornecedorDrePorNome(params.fornecedorNome)

  const observacao = `[${params.origem === 'fornecedores' ? 'Fornecedor' : 'Pix Fornecedor'}] ${
    params.descricao || params.fornecedorNome || ''
  }`.trim()

  const idsFinais: string[] = []
  const lojasVivas = new Set<string>()
  let criadas = 0
  let preservadas = 0

  // Re-auditoria: desfaz as antigas (parcela Paga sobrevive e conta como gerada)
  if (params.regerar) {
    for (const idAntigo of idsAntigos) {
      const preservado = await desfazerDespesaCmv(idAntigo, {
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
      })
      if (preservado) {
        idsFinais.push(preservado)
        preservadas++
        try {
          const rec = await pb.collection('despesas_lancamentos').getOne(preservado)
          if (rec?.loja_id) lojasVivas.add(rec.loja_id)
        } catch {
          /* segue */
        }
      }
    }
  }

  const partes =
    params.partes && params.partes.length > 0
      ? params.partes
      : [{ lojaId: params.lojaId, valor: params.valor }]
  const nPartes = partes.length
  let erroCriacao: string | null = null

  for (let i = 0; i < nPartes; i++) {
    const parte = partes[i]
    // Despesa viva (preservada) já representa esta parte — não duplica
    if (lojasVivas.has(parte.lojaId)) continue
    if (nPartes === 1 && idsFinais.length > 0) continue

    try {
      const criada = await salvarLancamentoDespesa({
        tipo: 'fornecedor',
        classificacao: 'CMV',
        loja_id: parte.lojaId,
        data: params.data,
        competencia: params.competencia,
        fornecedor_id: fornecedorDreId,
        fornecedor_nome: params.fornecedorNome,
        valor: parte.valor,
        observacao: nPartes > 1 ? `${observacao} (Rateio ${i + 1}/${nPartes} lojas)` : observacao,
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
        qtd_parcelas: 1,
      })
      if (criada && (criada as any).id) {
        idsFinais.push((criada as any).id)
        criadas++
      }
    } catch (errDesp: any) {
      const msg =
        errDesp?.response?.message || errDesp?.message || String(errDesp || 'erro desconhecido')
      console.error('Erro ao gerar despesa CMV da auditoria:', errDesp)
      erroCriacao = `Falha ao gerar despesa CMV na DRE: ${msg}`
      break
    }
  }

  // Vincula os ids no lançamento de origem (mesmo parcial, para o desfazer funcionar)
  try {
    const colecao = params.origem === 'fornecedores' ? 'fornecedor_valores' : 'pix_fornecedor'
    await pb.collection(colecao).update(params.id, { despesas_geradas_ids: idsFinais })
  } catch (errVinc) {
    console.warn('Aviso ao vincular despesas geradas ao lançamento de origem:', errVinc)
  }

  if (erroCriacao) throw new Error(erroCriacao)
  return { idsDespesas: idsFinais, criadas, preservadas }
}

/**
 * Desfaz TODAS as despesas vinculadas a um lançamento de origem
 * (Pix Fornecedor ou Fornecedor) e limpa despesas_geradas_ids no registro.
 * Despesa sem parcela Paga é excluída; com parcela Paga, o lançamento da DRE
 * permanece (imutável em valor/datas/status) e o vínculo é mantido nele.
 */
export async function desfazerDespesasCmvDoLancamento(params: {
  origem: 'pix_fornecedor' | 'fornecedores'
  id: string
  despesasGeradasIds?: string[]
  usuario_id?: string
  usuario_nome?: string
}): Promise<void> {
  const idsAntigos = (params.despesasGeradasIds || []).filter(Boolean)
  for (const idDesp of idsAntigos) {
    try {
      await desfazerDespesaCmv(idDesp, {
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
      })
    } catch (err) {
      console.warn('Aviso ao desfazer despesa CMV do lançamento:', err)
    }
  }
  try {
    const colecao = params.origem === 'fornecedores' ? 'fornecedor_valores' : 'pix_fornecedor'
    await pb.collection(colecao).update(params.id, { despesas_geradas_ids: [] })
  } catch (errVinc) {
    console.warn('Aviso ao limpar despesas geradas no lançamento de origem:', errVinc)
  }
}
