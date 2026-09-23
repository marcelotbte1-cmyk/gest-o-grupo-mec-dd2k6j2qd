import { describe, it, expect } from 'vitest'
import {
  criarFolhaPonto,
  listarLancamentosFolha,
  salvarGradePonto,
  obterFolhaPonto,
} from '@/services/ponto'
import type { Loja } from '@/types'

describe('Validação Prática E2E (L6 8h e L1 6h)', () => {
  const loja6Shopping: Loja = {
    id: 'dy6oazr7q797mcx',
    codigo: 'Loja 06',
    nome: 'Shopping Taubaté',
    local_tipo: 'Loja de Shopping',
    empresa_id: 'any',
    segmento: 'Moda',
    cidade: 'Taubaté',
    gerente: 'Gerente Teste',
    created: '2026-01-01',
    updated: '2026-01-01',
  }

  const loja1Shopping: Loja = {
    id: 'cmgrvzs3knq4jfg',
    codigo: 'Loja 01',
    nome: 'Shopping Dutra',
    local_tipo: 'Loja de Shopping',
    empresa_id: 'any',
    segmento: 'Moda',
    cidade: 'Taubaté',
    gerente: 'Gerente Teste',
    created: '2026-01-01',
    updated: '2026-01-01',
  }

  it('deve criar e validar folha de 8h para colaboradora da L6 com período 26 a 25', async () => {
    // Beatriz Amanda da L6: aw0haisyyuzf1lp
    const folhaL6 = await criarFolhaPonto({
      colaboradorId: 'aw0haisyyuzf1lp',
      competenciaAno: 2026,
      competenciaMes: 10,
      tipoJornada: '8h',
    })

    expect(folhaL6.id).toBeDefined()
    expect(folhaL6.titulo).toBe('Folha de Ponto 26/09 a 25/10')
    expect(folhaL6.tipo_jornada).toBe('8h')
    expect(folhaL6.loja_atuante_id).toBe('dy6oazr7q797mcx')

    // Carregar lançamentos criados
    const lancamentos = await listarLancamentosFolha(folhaL6.id)
    expect(lancamentos.length).toBe(30) // 26/09 a 25/10 tem exatamente 30 dias
    expect(lancamentos[0].data.split('T')[0]).toBe('2026-09-26')
    expect(lancamentos[lancamentos.length - 1].data.split('T')[0]).toBe('2026-10-25')

    // Simular lançamentos normais da escala 2x1 com intervalo de 1h
    // Dia 1: 10:00 - 14:00 - 15:00 - 18:20 (7h20 trab = 440m -> saldo 0)
    lancamentos[0].eh_folga = false
    lancamentos[0].entrada = '10:00'
    lancamentos[0].intervalo1_saida = '14:00'
    lancamentos[0].intervalo1_retorno = '15:00'
    lancamentos[0].saida = '18:20'

    const salvamento = await salvarGradePonto(
      folhaL6.id,
      lancamentos,
      '8h',
      loja6Shopping,
      'Em preenchimento',
    )

    expect(salvamento.folha.total_horas_trabalhadas_minutos).toBe(440)
  })

  it('deve criar e validar folha de 6h para colaboradora da L1 com intervalo de 30m', async () => {
    // Letícia Beatriz da L1: 3trxsmyqw2zj1wf
    const folhaL1 = await criarFolhaPonto({
      colaboradorId: '3trxsmyqw2zj1wf',
      competenciaAno: 2026,
      competenciaMes: 10,
      tipoJornada: '6h',
    })

    expect(folhaL1.id).toBeDefined()
    expect(folhaL1.titulo).toBe('Folha de Ponto 26/09 a 25/10')
    expect(folhaL1.tipo_jornada).toBe('6h')
    expect(folhaL1.loja_atuante_id).toBe('cmgrvzs3knq4jfg')

    const lancamentos = await listarLancamentosFolha(folhaL1.id)
    expect(lancamentos.length).toBe(30)

    // Dia 1 de 6h: 10:00 - 13:00 - 13:30 - 16:30 (6h trab = 360m -> saldo 0)
    lancamentos[0].eh_folga = false
    lancamentos[0].entrada = '10:00'
    lancamentos[0].intervalo1_saida = '13:00'
    lancamentos[0].intervalo1_retorno = '13:30'
    lancamentos[0].saida = '16:30'

    const salvamento = await salvarGradePonto(
      folhaL1.id,
      lancamentos,
      '6h',
      loja1Shopping,
      'Conferida',
    )

    expect(salvamento.folha.status).toBe('Conferida')
    expect(salvamento.folha.total_horas_trabalhadas_minutos).toBe(360)
  })

  it('deve REJEITAR salvar quando houver BLOQUEIO de 7 dias consecutivos sem folga', async () => {
    const folhaL6 = await obterFolhaPonto(
      (await listarLancamentosFolha('any')).length ? 'any' : '',
    ).catch(() => null)

    // Criar uma folha temporária para testar o bloqueio
    const folhaBloqueio = await criarFolhaPonto({
      colaboradorId: 'aw0haisyyuzf1lp',
      competenciaAno: 2026,
      competenciaMes: 11,
      tipoJornada: '8h',
    })

    const lancamentos = await listarLancamentosFolha(folhaBloqueio.id)

    // Forçar 7 dias seguidos sem folga (dias 0 a 6)
    for (let i = 0; i < 7; i++) {
      lancamentos[i].eh_folga = false
      lancamentos[i].entrada = '10:00'
      lancamentos[i].intervalo1_saida = '14:00'
      lancamentos[i].intervalo1_retorno = '15:00'
      lancamentos[i].saida = '18:20'
    }

    // Tentar salvar deve disparar exceção e não permitir
    await expect(
      salvarGradePonto(folhaBloqueio.id, lancamentos, '8h', loja6Shopping),
    ).rejects.toThrow(/BLOQUEIO ABSOLUTO/)
  })
})
