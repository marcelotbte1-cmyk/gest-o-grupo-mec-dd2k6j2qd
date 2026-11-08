import pb from '@/lib/pocketbase/client'
import type { Loja, MetaDistribuicaoDiaria } from '@/types'
import { gerarMetasLojaXlsxBytes, gerarNomeArquivoXlsxLoja } from './metasExportLojaService'
import { listarDistribuicaoDiaria } from '@/services/metas'

export interface MetaEnvioLogItem {
  id: string
  competencia: string
  loja_id: string
  loja_nome: string
  loja_codigo: string
  destinatarios: string
  status: 'enviado' | 'sem_email' | 'erro'
  mensagem: string
  disparado_por: string
  disparado_em: string
  created: string
}

export interface DisparoEnvioMetasResultado {
  competencia: string
  disparado_por: string
  total_lojas: number
  enviados: number
  sem_email: number
  erros: number
  resultados: Array<{
    loja_id: string
    loja_nome: string
    loja_codigo: string
    destinatarios: string
    status: 'enviado' | 'sem_email' | 'erro'
    mensagem: string
  }>
}

/**
 * Converte Uint8Array para string Base64 em ambiente navegador
 */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = ''
  const len = bytes.byteLength
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary)
}

/**
 * Dispara o envio de e-mail de metas para uma loja específica gerando a planilha XLSX em memória
 */
export async function dispararEnvioMetasEmailLoja(
  loja: Loja,
  competencia: string,
  distribuicaoExistente?: MetaDistribuicaoDiaria[],
): Promise<{ status: 'enviado' | 'sem_email' | 'erro'; destinatarios: string; mensagem: string }> {
  // Carrega distribuição diária se não fornecida
  let distribuicao = distribuicaoExistente
  if (!distribuicao || distribuicao.length === 0) {
    try {
      distribuicao = await listarDistribuicaoDiaria(loja.id, competencia)
    } catch {
      distribuicao = []
    }
  }

  // Gera o XLSX em memória usando o exportador existente
  const xlsxBytes = gerarMetasLojaXlsxBytes({
    loja,
    competencia,
    distribuicao,
  })

  const base64Xlsx = uint8ArrayToBase64(xlsxBytes)
  const nomeArquivo = gerarNomeArquivoXlsxLoja(loja, competencia)

  const res = await pb.send<DisparoEnvioMetasResultado>('/backend/v1/metas/enviar-emails', {
    method: 'POST',
    body: {
      competencia,
      loja_id: loja.id,
      base64_xlsx: base64Xlsx,
      nome_arquivo: nomeArquivo,
    },
  })

  const r = res.resultados?.[0]
  return (
    r || {
      status: res.enviados > 0 ? 'enviado' : res.sem_email > 0 ? 'sem_email' : 'erro',
      destinatarios: loja.email_envio_metas || '',
      mensagem: res.enviados > 0 ? 'E-mail enviado com sucesso' : 'Resultado do envio processado',
    }
  )
}

/**
 * Dispara o envio mensal de metas para todas as lojas cadastradas
 */
export async function dispararEnvioMetasLoteLojas(
  competencia: string,
): Promise<DisparoEnvioMetasResultado> {
  const res = await pb.send<DisparoEnvioMetasResultado>('/backend/v1/metas/enviar-emails', {
    method: 'POST',
    body: {
      competencia,
    },
  })
  return res
}

/**
 * Lista o histórico/acompanhamento de envios de metas por competência
 */
export async function listarLogsEnvioMetas(competencia: string): Promise<MetaEnvioLogItem[]> {
  try {
    const records = await pb.collection('metas_envios_logs').getFullList<MetaEnvioLogItem>({
      filter: `competencia = "${competencia}"`,
      sort: '-created',
    })
    return records
  } catch (err) {
    console.warn('[METAS_ENVIOS] Erro ao listar logs de envio:', err)
    return []
  }
}
